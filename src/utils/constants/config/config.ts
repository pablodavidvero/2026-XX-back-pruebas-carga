import dotenv from 'dotenv';

dotenv.config({ path: '.env.development', quiet: true });

export const verifyEnvironment = () => dotenv.config({ path: '.env.development', quiet: true });

const texto = (valor: string | undefined): string => (valor ?? '').trim();

/** Lista separada por comas, sin vacíos. */
const lista = (valor: string | undefined): string[] =>
    texto(valor)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

const sinBarraFinal = (valor: string): string => {
    let fin = valor.length;
    while (fin > 0 && valor[fin - 1] === '/') fin--;
    return valor.slice(0, fin);
};

/** Ambiente donde se corren las pruebas: el SSO de sus usuarios de prueba y los backends de cada módulo. */
export interface Ambiente {
    /** Identificador corto en mayúsculas, como en `.env`: `DE`, `ST`. */
    id: string;
    nombre: string;
    urlOauth: string;
    /** Tag del sistema con el que entran los usuarios de prueba (el del portal del ambiente). */
    oauthSystem: string;
    oauthUsuario: string;
    oauthClave: string;
    /** Frase con la que el SSO cifra el token (`VITE_CRYPTO_KEY` del portal). */
    cryptoKey: string;
    /** Origen del backend de cada módulo, por el id del módulo en mayúsculas: `RETIRO_VOLUNTARIO`. */
    urlsModulos: Record<string, string>;
}

/** Hosts en los que se permite correr las pruebas: nunca producción. */
const HOST_PERMITIDO = /(^localhost$)|(^127\.0\.0\.1$)|(-de\.)|(-st\.)/;

const hostDe = (url: string): string => {
    try {
        return new URL(url).hostname;
    } catch {
        return '';
    }
};

/** `DE_URL_RETIRO_VOLUNTARIO=https://...` → { RETIRO_VOLUNTARIO: 'https://...' }. */
const urlsModulosDe = (id: string): Record<string, string> => {
    const prefijo = `${id}_URL_`;
    const urls: Record<string, string> = {};
    for (const [nombre, valor] of Object.entries(process.env)) {
        if (nombre.startsWith(prefijo) && nombre !== `${id}_URL_OAUTH` && texto(valor)) {
            urls[nombre.slice(prefijo.length)] = sinBarraFinal(texto(valor));
        }
    }
    return urls;
};

/**
 * Ambientes de `AMBIENTES` con su bloque `<ID>_*`. Un ambiente cuyo SSO o
 * cuyos módulos apunten a un host que no es local, DE ni ST se descarta con
 * aviso: esta herramienta no corre contra producción.
 */
export const leerAmbientes = (): Ambiente[] =>
    lista(process.env.AMBIENTES)
        .map((id) => id.toUpperCase())
        .map((id) => ({
            id,
            nombre: texto(process.env[`${id}_NOMBRE`]) || id,
            urlOauth: sinBarraFinal(texto(process.env[`${id}_URL_OAUTH`])),
            oauthSystem: texto(process.env[`${id}_OAUTH_SYSTEM`]),
            oauthUsuario: texto(process.env[`${id}_OAUTH_USUARIO`]),
            oauthClave: texto(process.env[`${id}_OAUTH_CLAVE`]),
            cryptoKey: texto(process.env[`${id}_CRYPTO_KEY`]),
            urlsModulos: urlsModulosDe(id),
        }))
        .filter((ambiente) => {
            const hosts = [ambiente.urlOauth, ...Object.values(ambiente.urlsModulos)].map(hostDe);
            const permitido = hosts.every((host) => HOST_PERMITIDO.test(host));
            if (!permitido) console.warn(`Ambiente ${ambiente.id} descartado: solo se admiten hosts de local, DE o ST.`);
            return permitido;
        });

export interface Config {
    nodeEnv: string;
    projectName: string;
    backendId: string;
    host: string;
    port: number;
    showLocalPort: number;
    routeApiDocs: string;
    basePath: string;
    messageTerminal: string;
    nodeEnvironment: string;
    allowMethods: string[];
    allowHeaders: string;
    allowExpose: string[];
    allowOrigin: string;

    oauthTagSystem: string;
    oauthUrl: string;

    /** Carpeta donde se guardan las corridas y se leen los usuarios de prueba. */
    carpetaDatos: string;
    ambientes: Ambiente[];
}

verifyEnvironment();

export const config: Config = {
    nodeEnv: texto(process.env.NODE_ENV) || 'development',
    // Variables obligatorias
    projectName: texto(process.env.PROJECT_NAME),
    backendId: texto(process.env.BACKEND_ID),
    // Swagger
    host: texto(process.env.HOST),
    port: Number(process.env.PORT) || 51100,
    showLocalPort: Number(process.env.SHOW_LOCAL_PORT) || 1,
    routeApiDocs: texto(process.env.ROUTE_API_DOCS) || '/api-docs',
    basePath: texto(process.env.BASE_PATH) || '/',
    // Globales
    messageTerminal: texto(process.env.MESSAGE_TERMINAL),
    nodeEnvironment: texto(process.env.NODE_ENV),
    // CORS
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: texto(process.env.ALLOW_HEADERS),
    allowExpose: ['x-filename', 'Content-Disposition'],
    allowOrigin: texto(process.env.ALLOW_ORIGIN),

    // OAuth (lo usa oauthController.verify de la librería institucional)
    oauthTagSystem: texto(process.env.OAUTH_TAG_SYSTEM),
    oauthUrl: texto(process.env.OAUTH_URL),

    carpetaDatos: texto(process.env.CARPETA_DATOS) || 'datos',
    ambientes: leerAmbientes(),
};
