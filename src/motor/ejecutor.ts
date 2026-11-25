import { performance } from 'node:perf_hooks';

import type { Escenario } from '../escenarios/tipos';
import type { Ambiente } from '../utils/constants/config/config';
import { crearSesionUsuario } from './sesionUsuario';
import type { Medicion, ParametrosCorrida, ResultadoUsuario, UsuarioPrueba } from './tipos';
import { repartirVariantes } from './variantes';

/*
 * Corre un escenario con varios usuarios a la vez. Cada usuario entra al SSO
 * por su cuenta, recorre el escenario con su variante y deja su resultado y
 * sus mediciones. Los arranques se reparten en la rampa.
 */

export interface Ejecucion {
    inicioUtc: Date;
    finUtc: Date;
    resultados: ResultadoUsuario[];
    mediciones: Medicion[];
}

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Un usuario de principio a fin; nunca lanza: cualquier error queda en su resultado. */
const ejecutarUsuario = async <C>(
    escenario: Escenario<C>,
    contexto: C,
    ambiente: Ambiente,
    usuario: UsuarioPrueba,
    variante: string,
    parametros: ParametrosCorrida,
    mediciones: Medicion[]
): Promise<ResultadoUsuario> => {
    const inicio = performance.now();
    let resultado: ResultadoUsuario | null = null;
    try {
        const sesion = await crearSesionUsuario(ambiente, usuario, variante, parametros, mediciones);
        resultado = sesion.resultado;
        await escenario.ejecutarUsuario(sesion, contexto);
    } catch (error) {
        resultado ??= {
            usuario: usuario.usuario,
            variante,
            cui: '',
            desenlace: 'FALLO',
            referencia: null,
            msTotal: 0,
            msProceso: null,
            msSistema: 0,
            msPausas: 0,
            intentosFallidos: 0,
            error: null,
        };
        resultado.desenlace = 'FALLO';
        resultado.error = error instanceof Error ? error.message : String(error);
    }
    resultado.msTotal = performance.now() - inicio;
    return resultado;
};

export const ejecutarEscenario = async <C>(
    escenario: Escenario<C>,
    ambiente: Ambiente,
    usuarios: UsuarioPrueba[],
    parametros: ParametrosCorrida,
    alTerminarUsuario?: (resultado: ResultadoUsuario, terminados: number) => void
): Promise<Ejecucion> => {
    const contexto = await escenario.preparar(ambiente, parametros.opciones, usuarios[0]);
    const variantes = repartirVariantes(usuarios.length, parametros.mezcla);
    const mediciones: Medicion[] = [];
    let terminados = 0;

    const inicioUtc = new Date();
    const resultados = await Promise.all(
        usuarios.map(async (usuario, indice) => {
            const retraso = usuarios.length > 1 ? (parametros.rampaSegundos * 1000 * indice) / (usuarios.length - 1) : 0;
            await esperar(retraso);
            const resultado = await ejecutarUsuario(escenario, contexto, ambiente, usuario, variantes[indice], parametros, mediciones);
            terminados += 1;
            alTerminarUsuario?.(resultado, terminados);
            return resultado;
        })
    );
    return { inicioUtc, finUtc: new Date(), resultados, mediciones };
};
