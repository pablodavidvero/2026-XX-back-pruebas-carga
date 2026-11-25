import { randomInt } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import type { Ambiente } from '../utils/constants/config/config';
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

const TIMEOUT_MS = 30_000;
/** Las subidas de archivos tardan más; el portal les da 60 s. */
const TIMEOUT_MULTIPART_MS = 60_000;

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface CuerpoRespuesta<T> {
    data?: T;
    msg?: string;
    code?: string;
}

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
    let inicioProceso: number | null = null;

    const anotar = (paso: string, status: number, ms: number, esperado: boolean, codigo: string | null, mensaje: string | null) => {
        resultado.msSistema += ms;
        mediciones.push({ usuario: usuario.usuario, variante, paso, status, ms, esperado, codigo, mensaje });
    };

    const t0 = performance.now();
    const sesion = await iniciarSesion(ambiente, usuario).catch((error: unknown) => {
        anotar('Login SSO', 0, performance.now() - t0, false, null, error instanceof Error ? error.message : String(error));
        throw error;
    });
    anotar('Login SSO', 200, performance.now() - t0, false, null, null);
    resultado.cui = sesion.cui;

    const cabeceras = { Authorization: `Bearer ${sesion.accessToken}`, system: ambiente.oauthSystem, cui: sesion.cui };

    return {
        usuario: usuario.usuario,
        cui: sesion.cui,
        variante,
        resultado,

        async llamar<T>(paso: string, metodo: Metodo, url: string, cuerpo?: object | FormData, esperados: number[] = []) {
            const esMultipart = cuerpo instanceof FormData;
            const t = performance.now();
            let status = 0;
            let json: CuerpoRespuesta<T> | null = null;
            try {
                const respuesta = await fetch(url, {
                    method: metodo,
                    headers: esMultipart ? cabeceras : { ...cabeceras, 'Content-Type': 'application/json' },
                    body: esMultipart ? cuerpo : cuerpo && JSON.stringify(cuerpo),
                    signal: AbortSignal.timeout(esMultipart ? TIMEOUT_MULTIPART_MS : TIMEOUT_MS),
                });
                status = respuesta.status;
                json = (await respuesta.json().catch(() => null)) as CuerpoRespuesta<T> | null;
            } catch (error) {
                json = { msg: error instanceof Error ? error.message : String(error) };
            }
            const ok = status >= 200 && status < 300;
            anotar(paso, status, performance.now() - t, esperados.includes(status), json?.code ?? null, ok ? null : (json?.msg ?? null));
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
