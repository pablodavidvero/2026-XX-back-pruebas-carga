import { iniciarSesion } from '../../motor/sso';
import type { Ambiente } from '../../utils/constants/config/config';
import { CONFIRMACION_REINICIO, reiniciarRetiroVoluntario } from './reinicio';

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
const url = 'https://acciones-de.mp.gob.gt/retiro-voluntario/pruebas/reinicio-escenario';

const respuesta = (status: number, cuerpo: unknown) =>
    ({ status, json: async () => cuerpo }) as unknown as Response;
const estadoOk = respuesta(200, { valid: true, data: { habilitado: true, motivos: [] } });

const fetchMock = jest.fn<Promise<Response>, [string | URL | Request, RequestInit?]>();

beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as unknown as typeof fetch;
    jest.mocked(iniciarSesion).mockResolvedValue({ accessToken: 'tok', cui: '1111111111198', rol: 'rolX' });
});

describe('reiniciarRetiroVoluntario', () => {
    it('entra con el usuario de prueba, consulta el estado y reinicia con la confirmación exacta', async () => {
        fetchMock.mockResolvedValueOnce(estadoOk).mockResolvedValueOnce(
            respuesta(200, {
                valid: true,
                data: {
                    convocatoria: { anio: 2026, reabierta: true, conservada: false, periodo: { inicio: '2026-11-24T09:55', fin: '2026-11-24T12:00' } },
                    solicitudesAnuladas: 5,
                    personas: ['1', '2', '3', '4', '5'],
                },
            })
        );

        const resumen = await reiniciarRetiroVoluntario(ambiente, usuario);

        expect(iniciarSesion).toHaveBeenCalledWith(ambiente, usuario);
        expect(resumen).toBe('Convocatoria 2026 reabierta: 5 solicitudes anuladas de 5 personas; registro de 2026-11-24 09:55 a 2026-11-24 12:00 abierto.');
        const [urlEstado, initEstado] = fetchMock.mock.calls[0];
        expect(urlEstado).toBe(url);
        expect(initEstado?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer tok', cui: '1111111111198', system: '8urA' }));
        expect(initEstado?.headers).not.toHaveProperty('rol');
        const [, initReinicio] = fetchMock.mock.calls[1];
        expect(initReinicio?.method).toBe('POST');
        expect(JSON.parse(String(initReinicio?.body))).toEqual({
            alcance: 'TODAS',
            minutosInicio: -5,
            minutosFin: 120,
            conservarConvocatoria: false,
            confirmacion: CONFIRMACION_REINICIO,
        });
    });

    it('pide conservar la convocatoria y lo refleja en el resumen', async () => {
        fetchMock.mockResolvedValueOnce(estadoOk).mockResolvedValueOnce(
            respuesta(200, {
                valid: true,
                data: {
                    convocatoria: { anio: 2026, reabierta: false, conservada: true, periodo: { inicio: '2026-11-24T15:30', fin: '2026-11-24T16:00' } },
                    solicitudesAnuladas: 3,
                    personas: ['1', '2', '3'],
                },
            })
        );

        const resumen = await reiniciarRetiroVoluntario(ambiente, usuario, { minutosInicio: 3, minutosFin: 12, conservarConvocatoria: true });

        expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ conservarConvocatoria: true, minutosInicio: 3, minutosFin: 12 });
        expect(resumen).toBe('Convocatoria 2026 sin cambios: 3 solicitudes anuladas de 3 personas; registro de 2026-11-24 15:30 a 2026-11-24 16:00.');
    });

    it('reinicia aunque el usuario de prueba no tenga rol: el módulo no lo pide', async () => {
        jest.mocked(iniciarSesion).mockResolvedValue({ accessToken: 'tok', cui: '1111111111198', rol: null });
        fetchMock
            .mockResolvedValueOnce(respuesta(200, { valid: true, data: { habilitado: true, motivos: [] } }))
            .mockResolvedValueOnce(respuesta(500, { valid: false, msg: 'fallo' }));
        await expect(reiniciarRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({ code: 'REINICIO_RECHAZADO' });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('explica los motivos cuando el módulo no permite reiniciar en el ambiente', async () => {
        fetchMock.mockResolvedValueOnce(respuesta(200, { valid: true, data: { habilitado: false, motivos: ['NODE_ENV no es development.'] } }));
        await expect(reiniciarRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({
            status: 409,
            code: 'REINICIO_NO_HABILITADO',
            message: expect.stringContaining('NODE_ENV no es development.'),
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('informa el rechazo del módulo con su status y mensaje', async () => {
        fetchMock.mockResolvedValueOnce(respuesta(501, { valid: false, msg: 'Esta funcionalidad todavía no está disponible.' }));
        await expect(reiniciarRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({
            status: 502,
            code: 'REINICIO_RECHAZADO',
            message: expect.stringContaining('(501): Esta funcionalidad todavía no está disponible.'),
        });

        fetchMock.mockResolvedValueOnce(estadoOk).mockResolvedValueOnce(respuesta(409, { valid: false, msg: 'Más solicitudes que el tope.' }));
        await expect(reiniciarRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('(409)') });
    });

    it('tolera una respuesta sin cuerpo JSON', async () => {
        fetchMock.mockResolvedValueOnce({ status: 500, json: async () => { throw new Error('html'); } } as unknown as Response);
        await expect(reiniciarRetiroVoluntario(ambiente, usuario)).rejects.toMatchObject({ message: expect.stringContaining('sin detalle') });
    });
});
