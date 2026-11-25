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

const respuestaJson = (status: number, cuerpo: unknown) => ({ status, text: async () => JSON.stringify(cuerpo) }) as unknown as Response;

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

    it('anota el flujo de cada petición: orden, ruta, tiempos, bytes y lo enviado y obtenido sin datos sensibles', async () => {
        fetchMock.mockResolvedValue(respuestaJson(200, { valid: true, data: { nombre: 'Persona Real', cumple: true, base64: 'JVBERi0xLjQ=' } }));
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'secreta' }, 'DIRECTO', parametros, mediciones);

        await sesion.llamar('Requisitos', 'POST', 'https://m-de.mp.gob.gt/modulo/requisitos?x=1', { nip: '123', motivo: 'A' });

        const [login, requisitos] = mediciones;
        expect(login).toMatchObject({ orden: 1, metodo: 'POST', ruta: '/oauth/user/token', bytesEnviados: null });
        expect(login.enviado).toContain('"password": "[oculto]"');
        expect(login.enviado).not.toContain('secreta');
        expect(requisitos).toMatchObject({ orden: 2, metodo: 'POST', ruta: '/modulo/requisitos', status: 200, bytesEnviados: 26 });
        expect(requisitos.bytesRecibidos).toBeGreaterThan(0);
        expect(requisitos.msEspera).toBeLessThanOrEqual(requisitos.ms);
        expect(requisitos.msRecepcion).toBeCloseTo(requisitos.ms - requisitos.msEspera);
        expect(requisitos.desdeInicioMs).toBeGreaterThanOrEqual(login.desdeInicioMs);
        expect(Date.parse(requisitos.inicioUtc)).not.toBeNaN();
        expect(requisitos.enviado).toContain('"nip": "[dato personal]"');
        expect(requisitos.obtenido).toContain('"nombre": "[dato personal]"');
        expect(requisitos.obtenido).toContain('"base64": "[base64');
        expect(requisitos.obtenido).not.toContain('Persona Real');
    });

    it('una respuesta que no es JSON se anota como texto, sin datos', async () => {
        fetchMock.mockResolvedValue({ status: 502, text: async () => '<html>Bad gateway</html>' } as unknown as Response);
        const sesion = await crearSesionUsuario(ambiente, { usuario: '111', clave: 'c' }, 'DIRECTO', parametros, mediciones);

        const respuesta = await sesion.llamar('Consulta', 'GET', 'https://m-de.mp.gob.gt/ruta');

        expect(respuesta).toEqual({ status: 502, data: null, codigo: null, mensaje: null });
        expect(mediciones[1]).toMatchObject({ status: 502, obtenido: '<html>Bad gateway</html>', enviado: null, bytesEnviados: null });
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
        expect(mediciones[1]).toMatchObject({ bytesEnviados: 2, enviado: '{\n  "datos": {}\n}' });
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
        expect(mediciones[1]).toMatchObject({ status: 0, esperado: false, mensaje: 'fetch failed', bytesRecibidos: null, obtenido: null });
        expect(mediciones[1].msEspera).toBe(mediciones[1].ms);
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
