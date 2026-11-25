import type { Medicion, ResultadoUsuario } from '../src/motor/tipos';

/*
 * Datos de prueba compartidos entre las suites: una medición y un resultado
 * completos, a los que cada prueba les cambia solo lo que le importa.
 */

export const medicion = (parcial: Partial<Medicion> = {}): Medicion => ({
    usuario: 'u1',
    variante: 'DIRECTO',
    paso: 'Registro',
    orden: 1,
    inicioUtc: '2026-11-25T16:00:00.000Z',
    desdeInicioMs: 0,
    metodo: 'POST',
    ruta: '/modulo/registro',
    status: 201,
    ms: 100,
    msEspera: 80,
    msRecepcion: 20,
    bytesEnviados: 10,
    bytesRecibidos: 20,
    esperado: false,
    codigo: null,
    mensaje: null,
    enviado: null,
    obtenido: null,
    ...parcial,
});

export const resultado = (parcial: Partial<ResultadoUsuario> = {}): ResultadoUsuario => ({
    usuario: 'u1',
    variante: 'DIRECTO',
    cui: '1',
    desenlace: 'COMPLETADO',
    referencia: 'REF-1',
    msTotal: 1000,
    msProceso: 600,
    msSistema: 400,
    msPausas: 600,
    intentosFallidos: 0,
    error: null,
    ...parcial,
});
