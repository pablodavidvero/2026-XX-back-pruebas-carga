import { randomBytes } from 'node:crypto';

import { buscarEscenario } from '../escenarios';
import { mezclaPorDefecto, opcionesCompletas, type Escenario, type EstadoModulo, type OpcionesReinicio } from '../escenarios/tipos';
import { Corrida, CorridaResumida, CorridaSinPeticiones, quitarPeticiones, resumirCorrida } from '../interfaces/corrida.interface';
import { ejecutarEscenario } from '../motor/ejecutor';
import { flujoDeUsuario, reporteMarkdown, resumir } from '../motor/reporte';
import type { Medicion, ParametrosCorrida, UsuarioPrueba } from '../motor/tipos';
import { guardarCorrida, leerCorrida, leerUsuariosPrueba, listarCorridas } from '../repositories/corridas.repository';
import { Ambiente, config } from '../utils/constants/config/config';
import { codigosError, errorMessages } from '../utils/constants/messages';
import { ErrorHttp } from '../utils/functions/errorHttp';

/*
 * Ciclo de vida de una corrida: se valida lo pedido, se guarda EN_CURSO y se
 * ejecuta en segundo plano; cada usuario que termina actualiza el archivo,
 * así el frontend puede seguir el avance. Una corrida a la vez.
 */

let corridaEnCurso: string | null = null;

/** La corrida que está corriendo, si hay. */
export const idCorridaEnCurso = () => corridaEnCurso;

export const buscarAmbiente = (id: string): Ambiente => {
    const ambiente = config.ambientes.find((candidato) => candidato.id === id.toUpperCase());
    if (!ambiente) throw new ErrorHttp(404, errorMessages.AMBIENTE_NO_ENCONTRADO);
    return ambiente;
};

export const obtenerEscenario = (id: string): Escenario => {
    const escenario = buscarEscenario(id);
    if (!escenario) throw new ErrorHttp(404, errorMessages.ESCENARIO_NO_ENCONTRADO);
    return escenario;
};

const urlDelModulo = (escenario: Escenario, ambiente: Ambiente): string => {
    const url = ambiente.urlsModulos[escenario.modulo.id];
    if (!url) throw new ErrorHttp(409, errorMessages.MODULO_SIN_URL(escenario.modulo.nombre, ambiente.nombre));
    return url;
};

const validarMezcla = (escenario: Escenario, mezcla: ParametrosCorrida['mezcla']) => {
    const conocidas = new Set(escenario.variantes.map((variante) => variante.id));
    for (const { variante } of mezcla) {
        if (!conocidas.has(variante)) throw new ErrorHttp(400, errorMessages.VARIANTE_DESCONOCIDA(variante));
    }
};

const usuariosParaLaCorrida = (ambiente: Ambiente, cantidad: number | undefined): UsuarioPrueba[] => {
    const disponibles = leerUsuariosPrueba(ambiente.id);
    if (disponibles.length === 0) throw new ErrorHttp(409, errorMessages.SIN_USUARIOS_PRUEBA(ambiente.nombre));
    if (cantidad !== undefined && cantidad > disponibles.length) {
        throw new ErrorHttp(400, errorMessages.USUARIOS_INSUFICIENTES(disponibles.length));
    }
    return disponibles.slice(0, cantidad ?? disponibles.length);
};

/** Fecha de inicio legible más un sufijo, por si dos corridas arrancan en el mismo milisegundo. */
const nuevoId = (inicio: Date) => `${inicio.toISOString().replace(/[:.]/g, '-')}-${randomBytes(2).toString('hex')}`;

const correr = async (corrida: Corrida, escenario: Escenario, ambiente: Ambiente, usuarios: UsuarioPrueba[]) => {
    try {
        const ejecucion = await ejecutarEscenario(escenario, ambiente, usuarios, corrida.parametros, (resultado, terminados) => {
            corrida.resultados.push(resultado);
            corrida.avance.terminados = terminados;
            guardarCorrida(corrida);
        });
        corrida.estado = 'TERMINADA';
        corrida.finUtc = ejecucion.finUtc.toISOString();
        corrida.resultados = ejecucion.resultados;
        corrida.mediciones = ejecucion.mediciones;
        corrida.resumen = resumir(ejecucion.resultados, ejecucion.mediciones, escenario.accionesCriticas);
    } catch (error) {
        corrida.estado = 'FALLIDA';
        corrida.finUtc = new Date().toISOString();
        corrida.error = error instanceof Error ? error.message : String(error);
    } finally {
        corridaEnCurso = null;
        guardarCorrida(corrida);
    }
};

/**
 * Valida y lanza la corrida. Devuelve la corrida ya guardada EN_CURSO y la
 * promesa que termina cuando acaba (el controlador no la espera; el script
 * de línea de comandos sí).
 */
export const iniciarCorrida = (
    entrada: Omit<ParametrosCorrida, 'mezcla'> & { mezcla?: ParametrosCorrida['mezcla'] },
    cui: string
): { corrida: CorridaResumida; terminada: Promise<void> } => {
    if (corridaEnCurso) throw new ErrorHttp(409, errorMessages.CORRIDA_EN_CURSO, codigosError.CORRIDA_EN_CURSO);
    const escenario = obtenerEscenario(entrada.escenario);
    const ambiente = buscarAmbiente(entrada.ambiente);
    urlDelModulo(escenario, ambiente);

    const mezcla = entrada.mezcla?.length ? entrada.mezcla : mezclaPorDefecto(escenario);
    validarMezcla(escenario, mezcla);
    const usuarios = usuariosParaLaCorrida(ambiente, entrada.cantidadUsuarios);

    const inicio = new Date();
    const corrida: Corrida = {
        id: nuevoId(inicio),
        estado: 'EN_CURSO',
        parametros: {
            escenario: escenario.id,
            ambiente: ambiente.id,
            cantidadUsuarios: usuarios.length,
            mezcla,
            rampaSegundos: entrada.rampaSegundos,
            pausaMinMs: entrada.pausaMinMs,
            pausaMaxMs: Math.max(entrada.pausaMinMs, entrada.pausaMaxMs),
            opciones: opcionesCompletas(escenario, entrada.opciones),
        },
        nombreEscenario: escenario.nombre,
        nombreAmbiente: ambiente.nombre,
        lanzadaPor: cui,
        inicioUtc: inicio.toISOString(),
        finUtc: null,
        avance: { total: usuarios.length, terminados: 0 },
        resultados: [],
        mediciones: [],
        resumen: null,
        error: null,
    };
    corridaEnCurso = corrida.id;
    guardarCorrida(corrida);

    return { corrida: resumirCorrida(corrida), terminada: correr(corrida, escenario, ambiente, usuarios) };
};

export const listarCorridasResumidas = (): CorridaResumida[] => listarCorridas().map(resumirCorrida);

export const obtenerCorrida = (id: string): Corrida => {
    const corrida = leerCorrida(id);
    if (!corrida) throw new ErrorHttp(404, errorMessages.CORRIDA_NO_ENCONTRADA);
    return corrida;
};

/** La corrida para el detalle: sin las peticiones, que se piden por usuario (pueden ser miles). */
export const obtenerCorridaSinPeticiones = (id: string): CorridaSinPeticiones => quitarPeticiones(obtenerCorrida(id));

/** Las peticiones de un usuario de la corrida, en el orden en que salieron. */
export const peticionesDeUsuario = (id: string, usuario: string): Medicion[] => {
    const corrida = obtenerCorrida(id);
    if (!corrida.resultados.some((resultado) => resultado.usuario === usuario)) {
        throw new ErrorHttp(404, errorMessages.USUARIO_NO_EN_CORRIDA);
    }
    return flujoDeUsuario(corrida.mediciones, usuario);
};

/** Reporte en Markdown de una corrida terminada. */
export const reporteDeCorrida = (id: string): string => {
    const corrida = obtenerCorrida(id);
    if (!corrida.resumen || !corrida.finUtc) throw new ErrorHttp(409, 'La corrida todavía no terminó.');
    const escenario = buscarEscenario(corrida.parametros.escenario);
    return reporteMarkdown({
        titulo: `${corrida.nombreEscenario} — prueba de uso simultáneo`,
        ambiente: corrida.nombreAmbiente,
        inicioUtc: corrida.inicioUtc,
        finUtc: corrida.finUtc,
        parametros: corrida.parametros,
        resumen: corrida.resumen,
        resultados: corrida.resultados,
        mediciones: corrida.mediciones,
        validacion: escenario?.validacion,
    });
};

/**
 * Deja el módulo listo para otra corrida, con la API que el propio módulo
 * expone, entrando con el primer usuario de prueba del ambiente. Devuelve el
 * resumen que da el escenario.
 */
export const reiniciarEscenario = async (idEscenario: string, idAmbiente: string, opciones: OpcionesReinicio): Promise<string> => {
    const escenario = obtenerEscenario(idEscenario);
    const ambiente = buscarAmbiente(idAmbiente);
    urlDelModulo(escenario, ambiente);
    if (!escenario.reiniciar) {
        throw new ErrorHttp(501, errorMessages.REINICIO_NO_DISPONIBLE(escenario.modulo.nombre), codigosError.REINICIO_NO_DISPONIBLE);
    }
    const [usuario] = usuariosParaLaCorrida(ambiente, 1);
    return escenario.reiniciar(ambiente, usuario, opciones);
};

/** Cómo está el módulo ahora, según su propia API, con el primer usuario de prueba del ambiente. */
export const estadoEscenario = async (idEscenario: string, idAmbiente: string): Promise<EstadoModulo> => {
    const escenario = obtenerEscenario(idEscenario);
    const ambiente = buscarAmbiente(idAmbiente);
    urlDelModulo(escenario, ambiente);
    if (!escenario.consultarEstado) {
        throw new ErrorHttp(501, errorMessages.ESTADO_NO_DISPONIBLE(escenario.modulo.nombre), codigosError.ESTADO_NO_DISPONIBLE);
    }
    const [usuario] = usuariosParaLaCorrida(ambiente, 1);
    return escenario.consultarEstado(ambiente, usuario);
};
