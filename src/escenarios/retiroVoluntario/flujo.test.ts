import type { Respuesta, SesionUsuario } from '../../motor/sesionUsuario';
import type { ResultadoUsuario } from '../../motor/tipos';
import { registroSolicitudRetiro } from './escenario';
import { ejecutarSolicitante, generarPdf, VARIANTE } from './flujo';

/*
 * Sesión simulada: responde como el backend de retiro voluntario y registra
 * cada llamada, para comprobar qué hace cada variante.
 */

const CONVOCATORIA = {
    idConvocatoria: 12,
    estado: 'EN_PROCESO',
    documentos: [
        { idDocumento: 31, nombre: 'DPI', obligatorio: true, orden: 1 },
        { idDocumento: 32, nombre: 'Gafete', obligatorio: true, orden: 2 },
        { idDocumento: 34, nombre: 'IGSS', obligatorio: false, orden: 4 },
        { idDocumento: 33, nombre: 'Solicitud', obligatorio: true, orden: 3 },
    ],
};

interface Llamada {
    paso: string;
    ruta: string;
    documentos: number;
    esperados: number[];
}

const ok = <T>(data: T, status = 200): Respuesta<T> => ({ status, data, codigo: null, mensaje: null });
const error = (status: number, mensaje: string): Respuesta<never> => ({ status, data: null, codigo: null, mensaje });

const crearSesion = (variante: string, opciones: { cumple?: boolean; requisitos?: Respuesta<unknown>; registros?: Respuesta<unknown>[] } = {}) => {
    const llamadas: Llamada[] = [];
    const registros = [...(opciones.registros ?? [])];
    const resultado = { intentosFallidos: 0 } as ResultadoUsuario;
    const sesion = {
        usuario: 'u1',
        cui: '1',
        variante,
        resultado,
        marcarInicioProceso: jest.fn(),
        completar: jest.fn(),
        rechazar: jest.fn(),
        pausa: jest.fn(async () => undefined),
        llamar: jest.fn(async (paso: string, _metodo: string, url: string, cuerpo?: object | FormData, esperados: number[] = []) => {
            const ruta = url.replace('https://m-de.mp.gob.gt/retiro-voluntario/solicitante', '');
            const documentos = cuerpo instanceof FormData ? [...cuerpo.keys()].filter((k) => k.startsWith('documento_')).length : 0;
            llamadas.push({ paso, ruta, documentos, esperados });
            if (ruta === '/convocatoria-vigente') return ok(CONVOCATORIA);
            if (ruta === '/requisitos') return opciones.requisitos ?? ok({ cumple: opciones.cumple ?? true });
            if (ruta === '/solicitudes' && cuerpo instanceof FormData) {
                if (registros.length) return registros.shift();
                return documentos < 3 ? error(400, 'Falta documento') : ok({ correlativo: 'RV-1' }, 201);
            }
            return ok({}, 201);
        }),
    } as unknown as SesionUsuario;
    return { sesion, llamadas, resultado };
};

const contexto = { urlBase: 'https://m-de.mp.gob.gt/retiro-voluntario/solicitante', pdf: generarPdf(2) };

describe('generarPdf', () => {
    it('empieza con la firma PDF y mide lo pedido', () => {
        const pdf = generarPdf(3);
        expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        expect(pdf.length).toBe(3 * 1024);
    });
});

describe('ejecutarSolicitante', () => {
    it('DIRECTO: adjunta los obligatorios en orden y registra a la primera', async () => {
        const { sesion, llamadas, resultado } = crearSesion(VARIANTE.DIRECTO);
        await ejecutarSolicitante(sesion, contexto);

        expect(llamadas.map((l) => l.paso)).toEqual([
            'Convocatoria vigente',
            'Requisitos',
            'Ingreso al formulario',
            'Adjuntar documento',
            'Adjuntar documento',
            'Adjuntar documento',
            'Registro',
            'Mis solicitudes',
        ]);
        expect(llamadas.find((l) => l.paso === 'Registro')?.documentos).toBe(3);
        expect(sesion.marcarInicioProceso).toHaveBeenCalledTimes(1);
        expect(sesion.completar).toHaveBeenCalledWith('RV-1');
        expect(resultado.intentosFallidos).toBe(0);
    });

    it('FALTAN_DOCUMENTOS: la pantalla lo detiene, anota el intento y luego completa', async () => {
        const { sesion, llamadas, resultado } = crearSesion(VARIANTE.FALTAN_DOCUMENTOS);
        await ejecutarSolicitante(sesion, contexto);

        const intento = llamadas.find((l) => l.paso === 'Intento: faltan documentos');
        expect(intento?.ruta).toBe('/intentos-registro');
        expect(llamadas.filter((l) => l.paso === 'Adjuntar documento')).toHaveLength(3);
        expect(resultado.intentosFallidos).toBe(1);
        expect(sesion.completar).toHaveBeenCalledWith('RV-1');
    });

    it('ARCHIVO_RECHAZADO: anota el archivo rechazado y después adjunta todo', async () => {
        const { sesion, llamadas, resultado } = crearSesion(VARIANTE.ARCHIVO_RECHAZADO);
        await ejecutarSolicitante(sesion, contexto);

        expect(llamadas.some((l) => l.paso === 'Intento: archivo rechazado')).toBe(true);
        expect(resultado.intentosFallidos).toBe(1);
        expect(sesion.completar).toHaveBeenCalled();
    });

    it('RECHAZO_SERVIDOR: envía incompleto esperando 400 y luego completa', async () => {
        const { sesion, llamadas, resultado } = crearSesion(VARIANTE.RECHAZO_SERVIDOR);
        await ejecutarSolicitante(sesion, contexto);

        const incompleto = llamadas.find((l) => l.paso === 'Registro incompleto');
        expect(incompleto).toMatchObject({ documentos: 2, esperados: [400] });
        expect(resultado.intentosFallidos).toBe(1);
        expect(sesion.completar).toHaveBeenCalledWith('RV-1');
    });

    it('RECHAZO_SERVIDOR: si el backend acepta el envío incompleto, es un fallo', async () => {
        const { sesion } = crearSesion(VARIANTE.RECHAZO_SERVIDOR, { registros: [ok({ correlativo: 'RV-X' }, 201)] });
        await expect(ejecutarSolicitante(sesion, contexto)).rejects.toThrow('se esperaba 400');
    });

    it('DOBLE_ENVIO: dos registros a la vez; basta un 201 para completar', async () => {
        const { sesion, llamadas } = crearSesion(VARIANTE.DOBLE_ENVIO, {
            registros: [ok({ correlativo: 'RV-2' }, 201), error(409, 'Duplicada')],
        });
        await ejecutarSolicitante(sesion, contexto);

        expect(llamadas.filter((l) => l.paso === 'Registro (doble envío)')).toHaveLength(2);
        expect(llamadas.filter((l) => l.paso === 'Registro (doble envío)').every((l) => l.esperados.includes(409))).toBe(true);
        expect(sesion.completar).toHaveBeenCalledWith('RV-2');
    });

    it('quien no cumple requisitos intenta una vez esperando 422 y queda rechazado', async () => {
        const { sesion, llamadas } = crearSesion(VARIANTE.DIRECTO, { cumple: false, registros: [error(422, 'No cumple')] });
        await ejecutarSolicitante(sesion, contexto);

        expect(llamadas.find((l) => l.paso === 'Registro sin requisitos')).toMatchObject({ esperados: [422] });
        expect(sesion.rechazar).toHaveBeenCalled();
        expect(sesion.completar).not.toHaveBeenCalled();
    });

    it('si RR. HH. no responde los requisitos, es un fallo y no un rechazo', async () => {
        const { sesion, llamadas } = crearSesion(VARIANTE.DIRECTO, { requisitos: error(503, 'No fue posible consultar su expediente.') });
        await expect(ejecutarSolicitante(sesion, contexto)).rejects.toThrow('Requisitos no disponibles (503)');
        expect(llamadas.some((l) => l.ruta === '/solicitudes')).toBe(false);
        expect(sesion.rechazar).not.toHaveBeenCalled();
    });

    it('si el registro completo falla, el usuario falla con el mensaje del backend', async () => {
        const { sesion } = crearSesion(VARIANTE.DIRECTO, { registros: [error(503, 'Cloud no disponible')] });
        await expect(ejecutarSolicitante(sesion, contexto)).rejects.toThrow('503: Cloud no disponible');
    });

    it('sin convocatoria En proceso no sigue', async () => {
        const { sesion } = crearSesion(VARIANTE.DIRECTO);
        jest.mocked(sesion.llamar).mockResolvedValueOnce(ok({ ...CONVOCATORIA, estado: 'FINALIZADA' }));
        await expect(ejecutarSolicitante(sesion, contexto)).rejects.toThrow('FINALIZADA');
    });
});

describe('registroSolicitudRetiro', () => {
    it('prepara la URL del solicitante y el PDF del tamaño indicado', async () => {
        const ambiente = {
            id: 'DE',
            nombre: 'Desarrollo',
            urlOauth: '',
            oauthSystem: '',
            oauthUsuario: '',
            oauthClave: '',
            cryptoKey: '',
            urlsModulos: { RETIRO_VOLUNTARIO: 'https://acciones-de.mp.gob.gt' },
        };
        const preparado = await registroSolicitudRetiro.preparar(ambiente, { tamanoPdfKb: 4 });
        expect(preparado.urlBase).toBe('https://acciones-de.mp.gob.gt/retiro-voluntario/solicitante');
        expect(preparado.pdf.length).toBe(4 * 1024);
        expect(registroSolicitudRetiro.variantes.map((v) => v.id)).toEqual(Object.values(VARIANTE));
    });
});
