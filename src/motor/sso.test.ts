import { createCipheriv, createHash, randomBytes } from 'node:crypto';

import type { Ambiente } from '../utils/constants/config/config';
import { descifrarCryptoJs, iniciarSesion } from './sso';

/** Cifra como `CryptoJS.AES.encrypt(texto, frase)`: formato OpenSSL con EVP_BytesToKey (MD5). */
const cifrarComoCryptoJs = (texto: string, frase: string): string => {
    const sal = randomBytes(8);
    let derivado: Buffer = Buffer.alloc(0);
    let bloque: Buffer = Buffer.alloc(0);
    while (derivado.length < 48) {
        bloque = createHash('md5').update(Buffer.concat([bloque, Buffer.from(frase, 'utf8'), sal])).digest();
        derivado = Buffer.concat([derivado, bloque]);
    }
    const cifrador = createCipheriv('aes-256-cbc', derivado.subarray(0, 32), derivado.subarray(32, 48));
    const datos = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
    return Buffer.concat([Buffer.from('Salted__', 'latin1'), sal, datos]).toString('base64');
};

const ambiente: Ambiente = {
    id: 'DE',
    nombre: 'Desarrollo',
    urlOauth: 'https://sso-de.mp.gob.gt/oauth',
    oauthSystem: 'SIS',
    oauthUsuario: 'oauth_x',
    oauthClave: 'clave_x',
    cryptoKey: 'frase-de-prueba',
    urlsModulos: {},
};

const respuestaJson = (status: number, cuerpo: unknown) =>
    ({ ok: status < 300, status, json: async () => cuerpo }) as unknown as Response;

describe('descifrarCryptoJs', () => {
    it('recupera el texto cifrado con la misma frase', () => {
        const cifrado = cifrarComoCryptoJs('{"accessToken":"abc"}', 'frase-de-prueba');
        expect(descifrarCryptoJs(cifrado, 'frase-de-prueba')).toBe('{"accessToken":"abc"}');
    });

    it('rechaza un texto que no viene en el formato del SSO', () => {
        expect(() => descifrarCryptoJs(Buffer.from('cualquier cosa').toString('base64'), 'x')).toThrow('formato esperado');
    });
});

describe('iniciarSesion', () => {
    const fetchMock = jest.fn<Promise<Response>, [string | URL | Request, RequestInit?]>();
    beforeEach(() => {
        global.fetch = fetchMock as unknown as typeof fetch;
    });

    it('entra con usuario y clave y devuelve el token descifrado', async () => {
        const token = cifrarComoCryptoJs(JSON.stringify({ accessToken: 'tok-1', user: { id: '111', info: { cui: '111' } } }), ambiente.cryptoKey);
        fetchMock.mockResolvedValue(respuestaJson(200, { valid: true, msg: 'ok', token }));

        const sesion = await iniciarSesion(ambiente, { usuario: '111', clave: 'c' });

        expect(sesion).toEqual({ accessToken: 'tok-1', cui: '111', rol: null });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://sso-de.mp.gob.gt/oauth/user/token');
        const headers = init?.headers as Record<string, string>;
        expect(headers.system).toBe('SIS');
        expect(headers.Authorization).toBe(`Basic ${Buffer.from('oauth_x:clave_x').toString('base64')}`);
        expect(String(init?.body)).toContain('grant_type=password');
    });

    it('informa el rechazo del SSO con su mensaje', async () => {
        fetchMock.mockResolvedValue(respuestaJson(401, { valid: false, msg: 'Credenciales inválidas' }));
        await expect(iniciarSesion(ambiente, { usuario: '111', clave: 'mala' })).rejects.toThrow('Credenciales inválidas');
    });

    it('falla si el token no trae accessToken', async () => {
        const token = cifrarComoCryptoJs(JSON.stringify({ user: { id: '111' } }), ambiente.cryptoKey);
        fetchMock.mockResolvedValue(respuestaJson(200, { valid: true, token }));
        await expect(iniciarSesion(ambiente, { usuario: '111', clave: 'c' })).rejects.toThrow('accessToken');
    });
});
