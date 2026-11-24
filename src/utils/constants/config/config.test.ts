import { leerAmbientes } from './config';

describe('leerAmbientes', () => {
    const original = { ...process.env };
    afterEach(() => {
        process.env = { ...original };
        jest.restoreAllMocks();
    });

    it('arma cada ambiente de AMBIENTES con su bloque y las URL de sus módulos', () => {
        process.env.AMBIENTES = 'de, ST';
        process.env.DE_NOMBRE = 'Desarrollo';
        process.env.DE_URL_OAUTH = 'https://sso-de.mp.gob.gt/oauth/';
        process.env.DE_OAUTH_SYSTEM = '8urA';
        process.env.DE_OAUTH_USUARIO = 'oauth_x';
        process.env.DE_OAUTH_CLAVE = 'clave';
        process.env.DE_CRYPTO_KEY = 'frase';
        process.env.DE_URL_RETIRO_VOLUNTARIO = 'https://acciones-de.mp.gob.gt/';
        process.env.ST_URL_OAUTH = 'https://sso-st.mp.gob.gt/oauth';

        const [de, st] = leerAmbientes();

        expect(de).toEqual({
            id: 'DE',
            nombre: 'Desarrollo',
            urlOauth: 'https://sso-de.mp.gob.gt/oauth',
            oauthSystem: '8urA',
            oauthUsuario: 'oauth_x',
            oauthClave: 'clave',
            cryptoKey: 'frase',
            urlsModulos: { RETIRO_VOLUNTARIO: 'https://acciones-de.mp.gob.gt' },
        });
        expect(st).toMatchObject({ id: 'ST', nombre: 'ST', urlsModulos: {} });
    });

    it('descarta un ambiente que apunte a producción', () => {
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        process.env.AMBIENTES = 'PR';
        process.env.PR_URL_OAUTH = 'https://sso.mp.gob.gt/oauth';
        process.env.PR_URL_RETIRO_VOLUNTARIO = 'https://acciones.mp.gob.gt';

        expect(leerAmbientes()).toEqual([]);
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('PR'));
    });

    it('admite localhost', () => {
        process.env.AMBIENTES = 'LOCAL';
        process.env.LOCAL_URL_OAUTH = 'http://localhost:51999/oauth';
        process.env.LOCAL_URL_MODULO = 'http://127.0.0.1:51999';
        expect(leerAmbientes()).toHaveLength(1);
    });
});
