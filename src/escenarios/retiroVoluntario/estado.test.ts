import { iniciarSesion } from '../../motor/sso';
import type { Ambiente } from '../../utils/constants/config/config';
import { aEstadoModulo, consultarEstadoRetiroVoluntario, periodoLocal, type EstadoConvocatoria } from './estado';

jest.mock('../../motor/sso', () => ({ iniciarSesion: jest.fn() }));

const ambiente: Ambiente = {
    id: 'DE',
    nombre: 'Desarrollo',
    urlOauth: 'https://sso-de.mp.gob.gt/oauth',
    oauthSystem: '8urA',
    oauthUsuario: 'oauth_x',
    oauthClave: 'clave_x',
    cryptoKey: 'frase',
    urlsModulos: { RETIRO_VOLUNTARIO: 'https://acciones-de.mp.gob.gt' },
};
const usuario = { usuario: '1111111111198', clave: 'c' };

const periodo = (inicioTexto: string, finTexto: string, abierta: boolean) => ({
    inicioRegistro: '2026-11-24T09:55',
    finRegistro: '2026-11-24T12:00',
    periodo: 'Del martes 24 de noviembre de 2026 a las 09:55 al martes 24 de noviembre de 2026 a las 12:00',
    tiempoParaInicio: { texto: inicioTexto, alcanzado: abierta },
    tiempoParaFin: { texto: finTexto, alcanzado: false },
});

const estadoRecibiendo = (): EstadoConvocatoria => ({
    ahoraServidor: '2026-11-24T10:00:00',
    situacion: 'RECIBIENDO',
    recibeSolicitudes: true,
    convocatoria: { anio: 2026, nombre: 'Convocatoria 2026', estado: 'EN_PROCESO', ...periodo('-5 minutos', '2 horas', true) },
    requisitos: {
        edadMinima: 50,
        antiguedadMinima: 15,
        renglones: ['011', '022'],
        documentos: [{ nombre: 'DPI', obligatorio: true }, { nombre: 'Constancia', obligatorio: false }],
    },
    proximaHabilitacion: null,
});

const fetchMock = jest.fn<Promise<Response>, [string | URL | Request, RequestInit?]>();
const respuesta = (status: number, cuerpo: unknown) => ({ status, json: async () => cuerpo }) as unknown as Response;

beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as unknown as typeof fetch;
    jest.mocked(iniciarSesion).mockResolvedValue({ accessToken: 'tok', cui: '1111111111198', rol: null });
});

describe('aEstadoModulo', () => {
    it('arma la situación, el período, los tiempos, los requisitos y la hora del servidor', () => {
        const estado = aEstadoModulo(estadoRecibiendo());
        expect(estado.situacion).toEqual({ codigo: 'RECIBIENDO', texto: 'Recibiendo solicitudes', tono: 'exito' });
        expect(estado.listoParaCorrida).toBe(true);
        expect(estado.consultadoEn).toBe('2026-11-24T10:00:00');
        expect(estado.detalles).toEqual([
            { etiqueta: 'Convocatoria', valor: 'Convocatoria 2026 (En proceso)' },
            { etiqueta: 'Período de registro', valor: expect.stringContaining('Del martes 24') },
            { etiqueta: 'Abrió hace', valor: '5 minutos' },
            { etiqueta: 'Cierra en', valor: '2 horas' },
            {
                etiqueta: 'Requisitos',
                valor: 'Edad mínima 50 años, antigüedad mínima 15 años, renglones 011, 022; 2 documentos (1 obligatorios).',
            },
            { etiqueta: 'Hora del servidor', valor: '2026-11-24 10:00:00' },
        ]);
    });

    it('sin convocatoria solo informa la hora, y con una por iniciar muestra cuánto falta y la próxima habilitación', () => {
        const sin = aEstadoModulo({ ...estadoRecibiendo(), situacion: 'SIN_CONVOCATORIA', recibeSolicitudes: false, convocatoria: null, requisitos: null });
        expect(sin.situacion.tono).toBe('error');
        expect(sin.listoParaCorrida).toBe(false);
        expect(sin.detalles).toEqual([{ etiqueta: 'Hora del servidor', valor: '2026-11-24 10:00:00' }]);

        const porIniciar = aEstadoModulo({
            ...estadoRecibiendo(),
            situacion: 'POR_INICIAR',
            recibeSolicitudes: false,
            convocatoria: { anio: 2026, nombre: 'Convocatoria 2026', estado: 'EN_PROCESO', ...periodo('10 minutos', '2 horas', false) },
            requisitos: { edadMinima: 50, antiguedadMinima: 15, renglones: [], documentos: [] },
            proximaHabilitacion: { anio: 2027, nombre: 'Convocatoria 2027', ...periodo('30 días', '40 días', false) },
        });
        expect(porIniciar.situacion.tono).toBe('info');
        expect(porIniciar.detalles.map((detalle) => detalle.etiqueta)).toEqual([
            'Convocatoria', 'Período de registro', 'Abre en', 'Cierra en', 'Requisitos', 'Próxima habilitación', 'Hora del servidor',
        ]);
        expect(porIniciar.detalles[4].valor).toContain('renglones sin restricción; 0 documentos (0 obligatorios)');
        expect(porIniciar.detalles[5].valor).toContain('Convocatoria 2027: Del martes 24');
    });

    it('una situación desconocida se muestra tal cual con tono neutro', () => {
        const estado = aEstadoModulo({ ...estadoRecibiendo(), situacion: 'OTRA' as EstadoConvocatoria['situacion'] });
        expect(estado.situacion).toEqual({ codigo: 'OTRA', texto: 'OTRA', tono: 'neutro' });
    });
});

describe('consultarEstadoRetiroVoluntario', () => {
    it('entra con el usuario de prueba y consulta el estado al módulo con las cabeceras del token', async () => {
        fetchMock.mockResolvedValueOnce(respuesta(200, { valid: true, data: estadoRecibiendo() }));
        const estado = await consultarEstadoRetiroVoluntario(ambiente, usuario);
        expect(iniciarSesion).toHaveBeenCalledWith(ambiente, usuario);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://acciones-de.mp.gob.gt/retiro-voluntario/solicitante/estado-convocatoria');
        expect(init?.headers).toEqual({ Authorization: 'Bearer tok', cui: '1111111111198', system: '8urA' });
        expect(estado.situacion.codigo).toBe('RECIBIENDO');
    });

    it('informa cuando el módulo no responde el estado', async () => {
        fetchMock.mockResolvedValueOnce(respuesta(503, { valid: false, msg: 'Base de datos no disponible.' }));
        await expect(consultarEstadoRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({
            status: 502,
            message: expect.stringContaining('(503): Base de datos no disponible.'),
        });
        fetchMock.mockResolvedValueOnce({ status: 500, json: async () => { throw new Error('html'); } } as unknown as Response);
        await expect(consultarEstadoRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({ message: expect.stringContaining('sin detalle') });
    });
});

describe('periodoLocal', () => {
    it('traslada la apertura y el cierre al reloj local con el desfase contra la hora del servidor', () => {
        // El servidor dice 10:00:00; el reloj local va 90 s adelantado.
        const ahoraLocalMs = Date.parse('2026-11-24T10:01:30.000Z');
        expect(periodoLocal(estadoRecibiendo(), ahoraLocalMs)).toEqual({
            inicioMs: Date.parse('2026-11-24T09:56:30.000Z'),
            finMs: Date.parse('2026-11-24T12:01:30.000Z'),
        });
    });

    it('sin convocatoria no hay período', () => {
        expect(periodoLocal({ ...estadoRecibiendo(), convocatoria: null })).toBeNull();
    });
});
