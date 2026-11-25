import { randomInt } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import type { Ambiente } from '../utils/constants/config/config';
import { bytesDeTexto, resumirFormData, resumirJson, resumirTexto } from './cuerpos';
import { iniciarSesion } from './sso';
import type { Medicion, ParametrosCorrida, ResultadoUsuario, UsuarioPrueba } from './tipos';

/*
 * Un usuario simulado durante la corrida: su sesión del SSO, las llamadas que
 * hace (cada una medida) y las pausas que simulan a la persona. Los escenarios
 * solo usan `llamar`, `pausa` y `resultado`; el motor arma el resto.
 */

export interface Respuesta<T> {
    status: number;
    data: T | null;
    codigo: string | null;
    mensaje: string | null;
}

export type Metodo = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface SesionUsuario {
    usuario: string;
    cui: string;
    variante: string;
    resultado: ResultadoUsuario;
    /**
     * Llamada HTTP con el Bearer del usuario y los headers del portal.
     * `esperados` son los status que prueban una regla (se anotan como falla
     * esperada, no como error). Un `FormData` va como multipart.
     */
    llamar<T>(paso: string, metodo: Metodo, url: string, cuerpo?: object | FormData, esperados?: number[]): Promise<Respuesta<T>>;
    /** Pausa de la persona, al azar entre los límites de la corrida; `factor` la acorta o alarga. */
    pausa(factor?: number): Promise<void>;
    /** Espera hasta un instante (ms desde época), p. ej. la apertura de un período; cuenta como pausa. */
    esperarHasta(instanteMs: number): Promise<void>;
    /** Marca el inicio del proceso que se quiere medir (p. ej. abrir el formulario). */
    marcarInicioProceso(): void;
    /** El usuario completó el proceso. */
    completar(referencia: string | null): void;
    /** El sistema lo rechazó por una regla de negocio; no es un error. */
    rechazar(motivo: string): void;
}

/** Nombre del paso de entrada al SSO, que el motor mide para todos los escenarios. */
export const PASO_LOGIN = 'Login SSO';

const TIMEOUT_MS = 30_000;
/** Las subidas de archivos tardan más; el portal les da 60 s. */
const TIMEOUT_MULTIPART_MS = 60_000;

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface CuerpoRespuesta<T> {
    data?: T;
    msg?: string;
    code?: string;
}

/** El cuerpo listo para `fetch`, con su tamaño y su resumen para el registro. */
const prepararEnvio = (cuerpo: object | FormData | undefined) => {
    if (cuerpo instanceof FormData) {
        const { texto, bytes } = resumirFormData(cuerpo);
        return { multipart: true, cuerpo, bytes, resumen: texto };
    }
    const json = cuerpo ? JSON.stringify(cuerpo) : undefined;
    return { multipart: false, cuerpo: json, bytes: json === undefined ? null : bytesDeTexto(json), resumen: resumirJson(cuerpo) };
};

interface Recibido<T> {
    /** 0 si no hubo respuesta (red, tiempo agotado). */
    status: number;
    /** `performance.now()` al llegar los encabezados; null si no hubo respuesta. */
    encabezados: number | null;
    texto: string | null;
    json: CuerpoRespuesta<T> | null;
}

/** Hace la petición y separa cuándo llegan los encabezados de cuándo termina de llegar el cuerpo. */
const enviar = async <T>(url: string, init: RequestInit): Promise<Recibido<T>> => {
    let respuesta: Response;
    try {
        respuesta = await fetch(url, init);
    } catch (error) {
        return { status: 0, encabezados: null, texto: null, json: { msg: error instanceof Error ? error.message : String(error) } };
    }
    const encabezados = performance.now();
    const texto = await respuesta.text().catch(() => null);
    let json: CuerpoRespuesta<T> | null = null;
    try {
        json = texto ? (JSON.parse(texto) as CuerpoRespuesta<T>) : null;
    } catch {
        // Una respuesta que no es JSON (p. ej. una página de error del proxy) se guarda solo como texto.
    }
    return { status: respuesta.status, encabezados, texto, json };
};

/** Lo que se sabe de una petición al terminar; `anotar` completa usuario, orden y tiempos derivados. */
type Anotacion = Omit<Medicion, 'usuario' | 'variante' | 'orden' | 'inicioUtc' | 'desdeInicioMs' | 'ms' | 'msRecepcion'> & {
    /** `performance.now()` al salir y al terminar de recibir. */
    salida: number;
    fin: number;
};

const resultadoInicial = (usuario: string, variante: string): ResultadoUsuario => ({
    usuario,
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
});

/**
 * Entra al SSO con el usuario y devuelve su sesión lista para el escenario. Si
 * el login falla queda anotado y se lanza el error, para que el ejecutor lo
 * registre como fallo del usuario.
 */
export const crearSesionUsuario = async (
    ambiente: Ambiente,
    usuario: UsuarioPrueba,
    variante: string,
    parametros: Pick<ParametrosCorrida, 'pausaMinMs' | 'pausaMaxMs'>,
    mediciones: Medicion[]
): Promise<SesionUsuario> => {
    const resultado = resultadoInicial(usuario.usuario, variante);
    const inicioUsuario = performance.now();
    let inicioProceso: number | null = null;
    let orden = 0;

    const anotar = ({ salida, fin, ...datos }: Anotacion) => {
        const ms = fin - salida;
        orden += 1;
        resultado.msSistema += ms;
        mediciones.push({
            usuario: usuario.usuario,
            variante,
            orden,
            inicioUtc: new Date(Date.now() - (performance.now() - salida)).toISOString(),
            desdeInicioMs: salida - inicioUsuario,
            ms,
            msRecepcion: Math.max(0, ms - datos.msEspera),
            ...datos,
        });
    };

    const loginBase = {
        paso: PASO_LOGIN,
        metodo: 'POST',
        ruta: new URL(`${ambiente.urlOauth}/user/token`).pathname,
        bytesEnviados: null,
        bytesRecibidos: null,
        esperado: false,
        codigo: null,
        enviado: resumirJson({ username: usuario.usuario, password: usuario.clave, grant_type: 'password' }),
    };
    const t0 = performance.now();
    const sesion = await iniciarSesion(ambiente, usuario).catch((error: unknown) => {
        const fin = performance.now();
        const mensaje = error instanceof Error ? error.message : String(error);
        anotar({ ...loginBase, salida: t0, fin, msEspera: fin - t0, status: 0, mensaje, obtenido: null });
        throw error;
    });
    const finLogin = performance.now();
    anotar({
        ...loginBase,
        salida: t0,
        fin: finLogin,
        msEspera: finLogin - t0,
        status: 200,
        mensaje: null,
        obtenido: resumirJson({ token: '[cifrado; la herramienta lo descifra]', rol: sesion.rol }),
    });
    resultado.cui = sesion.cui;

    const cabeceras = { Authorization: `Bearer ${sesion.accessToken}`, system: ambiente.oauthSystem, cui: sesion.cui };

    return {
        usuario: usuario.usuario,
        cui: sesion.cui,
        variante,
        resultado,

        async llamar<T>(paso: string, metodo: Metodo, url: string, cuerpo?: object | FormData, esperados: number[] = []) {
            const envio = prepararEnvio(cuerpo);
            const salida = performance.now();
            const recibido = await enviar<T>(url, {
                method: metodo,
                headers: envio.multipart ? cabeceras : { ...cabeceras, 'Content-Type': 'application/json' },
                body: envio.cuerpo,
                signal: AbortSignal.timeout(envio.multipart ? TIMEOUT_MULTIPART_MS : TIMEOUT_MS),
            });
            const fin = performance.now();
            const { status, texto, json } = recibido;
            const ok = status >= 200 && status < 300;
            anotar({
                paso,
                metodo,
                ruta: new URL(url).pathname,
                salida,
                fin,
                msEspera: (recibido.encabezados ?? fin) - salida,
                status,
                bytesEnviados: envio.bytes,
                bytesRecibidos: texto === null ? null : bytesDeTexto(texto),
                esperado: esperados.includes(status),
                codigo: json?.code ?? null,
                mensaje: ok ? null : (json?.msg ?? null),
                enviado: envio.resumen,
                obtenido: texto === null ? null : resumirTexto(texto),
            });
            return { status, data: ok ? (json?.data ?? null) : null, codigo: json?.code ?? null, mensaje: json?.msg ?? null };
        },

        async esperarHasta(instanteMs) {
            const ms = Math.max(0, instanteMs - Date.now());
            resultado.msPausas += ms;
            await esperar(ms);
        },

        async pausa(factor = 1) {
            const ms = Math.round(randomInt(parametros.pausaMinMs, parametros.pausaMaxMs + 1) * factor);
            resultado.msPausas += ms;
            await esperar(ms);
        },

        marcarInicioProceso() {
            inicioProceso = performance.now();
        },

        completar(referencia) {
            resultado.desenlace = 'COMPLETADO';
            resultado.referencia = referencia;
            if (inicioProceso !== null) resultado.msProceso = performance.now() - inicioProceso;
        },

        rechazar(motivo) {
            resultado.desenlace = 'RECHAZADO';
            resultado.error = motivo;
        },
    };
};
