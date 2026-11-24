import type { Ambiente } from '../utils/constants/config/config';
import { crearSesionUsuario } from './sesionUsuario';
import * as sso from './sso';
import type { Medicion } from './tipos';

jest.mock('./sso');

const ambiente: Ambiente = {
    id: 'DE',
    nombre: 'Desarrollo',
    urlOauth: 'https://sso-de.mp.gob.gt/oauth',
    oauthSystem: 'SIS',
    oauthUsuario: 'o',
    oauthClave: 'c',
    cryptoKey: 'k',
    urlsModulos: {},
};
const parametros = { pausaMinMs: 0, pausaMaxMs: 1 };

const respuestaJson = (status: number, cuerpo: unknown) => ({ status, json: async () => cuerpo }) as unknown as Response;

describe('crearSesionUsuario', () => {
    const fetchMock = jest.fn<Promise<Response>, [string | URL | Request, RequestInit?]>();
    let mediciones: Medicion[];

    beforeEach(() => {
        mediciones = [];
        global.fetch = fetchMock as unknown as typeof fetch;
        jest.mocked(sso.iniciarSesion).mockResolvedValue({ accessToken: 'tok', cui: '111', rol: null });
    });

    it('anota el login y arma las cabeceras del portal en cada llamada', async () => {
        fetchMock.mockResolvedValue(respuestaJson(200, { valid: true, data: { x: 1 } }));
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones);

        const respuesta = await sesion.llamar<{ x: number }>('Consulta', 'GET', 'https://m-de.mp.gob.gt/ruta');

        expect(respuesta).toEqual({ status: 200, data: { x: 1 }, codigo: null, mensaje: null });
        const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
        expect(headers).toMatchObject({ Authorization: 'Bearer tok', system: 'SIS', cui: '111', 'Content-Type': 'application/json' });
        expect(mediciones.map((m) => m.paso)).toEqual(['Login SSO', 'Consulta']);
        expect(sesion.resultado.cui).toBe('111');
    });

    it('un multipart va sin Content-Type propio y con tiempo de espera largo', async () => {
        fetchMock.mockResolvedValue(respuestaJson(201, { valid: true, data: { correlativo: 'R-1' } }));
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones);
        const formulario = new FormData();
        formulario.append('datos', '{}');

        await sesion.llamar('Registro', 'POST', 'https://m-de.mp.gob.gt/solicitudes', formulario);

        const init = fetchMock.mock.calls[0][1];
        expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined();
        expect(init?.body).toBe(formulario);
    });

    it('una falla esperada se anota como tal, con código y mensaje', async () => {
        fetchMock.mockResolvedValue(respuestaJson(409, { valid: false, msg: 'Duplicada', code: 'SOLICITUD_DUPLICADA' }));
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DOBLE_ENVIO', parametros, mediciones);

        const respuesta = await sesion.llamar('Registro', 'POST', 'https://m-de.mp.gob.gt/solicitudes', {}, [409]);

        expect(respuesta).toMatchObject({ status: 409, data: null, codigo: 'SOLICITUD_DUPLICADA', mensaje: 'Duplicada' });
        expect(mediciones[1]).toMatchObject({ status: 409, esperado: true, codigo: 'SOLICITUD_DUPLICADA' });
    });

    it('una llamada que no responde queda con status 0 y el motivo', async () => {
        fetchMock.mockRejectedValue(new Error('fetch failed'));
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones);

        const respuesta = await sesion.llamar('Consulta', 'GET', 'https://m-de.mp.gob.gt/ruta');

        expect(respuesta.status).toBe(0);
        expect(mediciones[1]).toMatchObject({ status: 0, esperado: false, mensaje: 'fetch failed' });
    });

    it('mide el proceso entre marcarInicioProceso y completar, y suma las pausas', async () => {
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones);
        sesion.marcarInicioProceso();
        await sesion.pausa();
        sesion.completar('R-1');

        expect(sesion.resultado).toMatchObject({ desenlace: 'COMPLETADO', referencia: 'R-1' });
        expect(sesion.resultado.msProceso).toBeGreaterThanOrEqual(0);
        expect(sesion.resultado.msPausas).toBeGreaterThanOrEqual(0);
    });

    it('rechazar deja el desenlace RECHAZADO con el motivo', async () => {
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones);
        sesion.rechazar('No cumple');
        expect(sesion.resultado).toMatchObject({ desenlace: 'RECHAZADO', error: 'No cumple' });
    });

    it('si el login falla lo anota y lanza el error', async () => {
        jest.mocked(sso.iniciarSesion).mockRejectedValue(new Error('Login rechazado'));
        await expect(crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones)).rejects.toThrow('Login rechazado');
        expect(mediciones[0]).toMatchObject({ paso: 'Login SSO', status: 0, mensaje: 'Login rechazado' });
    });
});
