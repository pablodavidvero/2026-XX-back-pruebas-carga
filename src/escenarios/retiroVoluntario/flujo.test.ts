import type { Respuesta, SesionUsuario } from '../../motor/sesionUsuario';
import type { ResultadoUsuario } from '../../motor/tipos';
import { registroSolicitudRetiro } from './escenario';
import { ejecutarSolicitante, generarPdf, VARIANTE, type ContextoRetiro } from './flujo';
import { obtenerEstadoConvocatoria, periodoLocal } from './estado';

jest.mock('./estado', () => ({ obtenerEstadoConvocatoria: jest.fn(), periodoLocal: jest.fn() }));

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

/** Base64 de un PDF: empieza con "JVBER" (`%PDF-`). */
const PDF_BASE64 = Buffer.from('%PDF-1.4 prueba').toString('base64');

interface OpcionesSesion {
    cumple?: boolean;
    requisitos?: Respuesta<unknown>;
    registros?: Respuesta<unknown>[];
    /** Respuesta a la descarga del formulario; por defecto un PDF. */
    formulario?: Respuesta<unknown>;
}

const crearSesion = (variante: string, opciones: OpcionesSesion = {}) => {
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
        esperarHasta: jest.fn(async () => undefined),
        llamar: jest.fn(async (paso: string, _metodo: string, url: string, cuerpo?: object | FormData, esperados: number[] = []) => {
            const ruta = url.replace('https://m-de.mp.gob.gt/retiro-voluntario/solicitante', '');
            const documentos = cuerpo instanceof FormData ? [...cuerpo.keys()].filter((k) => k.startsWith('documento_')).length : 0;
            llamadas.push({ paso, ruta, documentos, esperados });
            if (ruta === '/convocatoria-vigente') return ok(CONVOCATORIA);
            if (ruta === '/requisitos') return opciones.requisitos ?? ok({ cumple: opciones.cumple ?? true });
            if (ruta === '/solicitudes' && cuerpo instanceof FormData) {
                if (registros.length) return registros.shift();
                return documentos < 3 ? error(400, 'Falta documento') : ok({ idSolicitud: 501, correlativo: 'RV-1' }, 201);
            }
            if (/^\/solicitudes\/\d+\/pdf$/.test(ruta)) return opciones.formulario ?? ok({ titulo: 'Solicitud.pdf', base64: PDF_BASE64 });
            return ok({}, 201);
        }),
    } as unknown as SesionUsuario;
    return { sesion, llamadas, resultado };
};

const contexto: ContextoRetiro = { urlBase: 'https://m-de.mp.gob.gt/retiro-voluntario/solicitante', pdf: generarPdf(2), periodo: null, esperaMaximaMs: 15 * 60_000 };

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
            'Descarga del formulario de la solicitud',
        ]);
        expect(llamadas.find((l) => l.paso === 'Registro')?.documentos).toBe(3);
        expect(llamadas.at(-1)?.ruta).toBe('/solicitudes/501/pdf');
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
            registros: [ok({ idSolicitud: 502, correlativo: 'RV-2' }, 201), error(409, 'Duplicada')],
        });
        await ejecutarSolicitante(sesion, contexto);

        expect(llamadas.filter((l) => l.paso === 'Registro (doble envío)')).toHaveLength(2);
        expect(llamadas.filter((l) => l.paso === 'Registro (doble envío)').every((l) => l.esperados.includes(409))).toBe(true);
        expect(sesion.completar).toHaveBeenCalledWith('RV-2');
        expect(llamadas.at(-1)?.ruta).toBe('/solicitudes/502/pdf');
    });

    it('si el formulario no se descarga, la solicitud queda registrada pero el usuario falla con el correlativo', async () => {
        const sinFormulario = crearSesion(VARIANTE.DIRECTO, { formulario: error(500, 'No se generó') });
        await expect(ejecutarSolicitante(sinFormulario.sesion, contexto)).rejects.toThrow(
            'La solicitud RV-1 se registró, pero la descarga del formulario respondió 500: No se generó'
        );
        expect(sinFormulario.sesion.completar).toHaveBeenCalledWith('RV-1');

        const noEsPdf = crearSesion(VARIANTE.DIRECTO, { formulario: ok({ titulo: 'x', base64: 'aG9sYQ==' }) });
        await expect(ejecutarSolicitante(noEsPdf.sesion, contexto)).rejects.toThrow('el formulario descargado no es un PDF');

        const sinId = crearSesion(VARIANTE.DIRECTO, { registros: [ok({ correlativo: 'RV-7' }, 201)] });
        await expect(ejecutarSolicitante(sinId.sesion, contexto)).rejects.toThrow('no devolvió su identificador');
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
        jest.mocked(obtenerEstadoConvocatoria).mockResolvedValue({ ahoraServidor: 'x' } as never);
        jest.mocked(periodoLocal).mockReturnValue({ inicioMs: 10, finMs: 20 });
        const preparado = await registroSolicitudRetiro.preparar(ambiente, { tamanoPdfKb: 4, esperaMaximaMinutos: 2 }, { usuario: 'u', clave: 'c' });
        expect(obtenerEstadoConvocatoria).toHaveBeenCalledWith(ambiente, { usuario: 'u', clave: 'c' });
        expect(preparado.periodo).toEqual({ inicioMs: 10, finMs: 20 });
        expect(preparado.esperaMaximaMs).toBe(2 * 60_000);
        expect(preparado.urlBase).toBe('https://acciones-de.mp.gob.gt/retiro-voluntario/solicitante');
        expect(preparado.pdf.length).toBe(4 * 1024);
        expect(registroSolicitudRetiro.variantes.map((v) => v.id)).toEqual(Object.values(VARIANTE));
    });
});

describe('variantes de período', () => {
    const AHORA = 1_000_000_000;
    const conPeriodo = (inicioMs: number, finMs: number, esperaMaximaMs = 15 * 60_000): ContextoRetiro => ({
        ...contexto,
        periodo: { inicioMs, finMs },
        esperaMaximaMs,
    });

    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(AHORA));
    afterEach(() => jest.restoreAllMocks());

    it('antes de la apertura: el envío es rechazado (409), espera la apertura y registra', async () => {
        const { sesion, llamadas, resultado } = crearSesion(VARIANTE.ANTES_DE_ABRIR, {
            registros: [error(409, 'No recibe'), ok({ idSolicitud: 509, correlativo: 'RV-9' }, 201)],
        });
        await ejecutarSolicitante(sesion, conPeriodo(AHORA + 60_000, AHORA + 600_000));
        expect(llamadas.find((l) => l.paso === 'Ingreso al formulario')?.esperados).toEqual([409]);
        expect(llamadas.find((l) => l.paso === 'Registro antes de la apertura')).toMatchObject({ ruta: '/solicitudes', documentos: 3, esperados: [409] });
        expect(sesion.esperarHasta).toHaveBeenCalledWith(AHORA + 60_000 + 3_000);
        expect(resultado.intentosFallidos).toBe(1);
        expect(sesion.completar).toHaveBeenCalledWith('RV-9');
    });

    it('antes de la apertura falla con aviso si el registro ya estaba abierto o si el módulo no rechazó', async () => {
        const abierta = crearSesion(VARIANTE.ANTES_DE_ABRIR);
        await expect(ejecutarSolicitante(abierta.sesion, conPeriodo(AHORA - 1, AHORA + 600_000))).rejects.toThrow(/ya estaba abierto/);

        const aceptado = crearSesion(VARIANTE.ANTES_DE_ABRIR, { registros: [ok({ correlativo: 'RV-1' }, 201)] });
        await expect(ejecutarSolicitante(aceptado.sesion, conPeriodo(AHORA + 60_000, AHORA + 600_000))).rejects.toThrow(/respondió 201, se esperaba 409/);
        expect(aceptado.sesion.esperarHasta).not.toHaveBeenCalled();
    });

    it('después del cierre: espera el cierre, el envío es rechazado (409) y queda como rechazo esperado', async () => {
        const { sesion, llamadas } = crearSesion(VARIANTE.DESPUES_DEL_CIERRE, { registros: [error(409, 'No recibe')] });
        await ejecutarSolicitante(sesion, conPeriodo(AHORA - 60_000, AHORA + 120_000));
        expect(llamadas.filter((l) => l.paso === 'Adjuntar documento')).toHaveLength(3);
        expect(sesion.esperarHasta).toHaveBeenCalledWith(AHORA + 120_000 + 3_000);
        expect(llamadas.find((l) => l.paso === 'Registro después del cierre')).toMatchObject({ documentos: 3, esperados: [409] });
        expect(sesion.rechazar).toHaveBeenCalledWith(expect.stringContaining('como se esperaba'));
        expect(sesion.completar).not.toHaveBeenCalled();
    });

    it('no espera más que la espera máxima: avisa que se reinicie con un período más corto', async () => {
        const { sesion } = crearSesion(VARIANTE.DESPUES_DEL_CIERRE);
        await expect(ejecutarSolicitante(sesion, conPeriodo(AHORA - 60_000, AHORA + 7_200_000, 15 * 60_000))).rejects.toThrow(
            /Faltan 121 minutos .* espera máxima es de 15/
        );
        expect(sesion.esperarHasta).not.toHaveBeenCalled();
    });

    it('sin período informado por el módulo las variantes de período no pueden probarse', async () => {
        for (const variante of [VARIANTE.ANTES_DE_ABRIR, VARIANTE.DESPUES_DEL_CIERRE]) {
            const { sesion } = crearSesion(variante);
            await expect(ejecutarSolicitante(sesion, contexto)).rejects.toThrow(/no informó el período/);
        }
    });
});
