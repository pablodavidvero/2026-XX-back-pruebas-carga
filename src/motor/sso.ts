import { createDecipheriv, createHash } from 'node:crypto';

import type { Ambiente } from '../utils/constants/config/config';
import type { UsuarioPrueba } from './tipos';

/*
 * Login de un usuario de prueba en el SSO, igual que el portal
 * (src/features/auth/services/oauth.services.ts de 2026-3-frontend-servicios-mp):
 * POST {OAUTH}/user/token con grant_type=password; la respuesta trae el token
 * cifrado con CryptoJS.AES y la frase VITE_CRYPTO_KEY del portal.
 */

export interface Sesion {
    accessToken: string;
    cui: string;
    /** Tag del primer rol que el token trae para el sistema emisor; null si no tiene ninguno. */
    rol: string | null;
}

const TIMEOUT_MS = 30_000;

/**
 * Descifra un texto de `CryptoJS.AES.encrypt(texto, frase)`: formato OpenSSL
 * ("Salted__" + sal de 8 bytes + datos), llave e IV derivados con
 * EVP_BytesToKey (MD5) y AES-256-CBC.
 */
export const descifrarCryptoJs = (cifrado: string, frase: string): string => {
    const datos = Buffer.from(cifrado, 'base64');
    if (datos.subarray(0, 8).toString('latin1') !== 'Salted__') throw new Error('El token no tiene el formato esperado.');
    const sal = datos.subarray(8, 16);

    let derivado: Buffer = Buffer.alloc(0);
    let bloque: Buffer = Buffer.alloc(0);
    while (derivado.length < 48) {
        // MD5 no protege nada aquí: es la derivación que CryptoJS fija para leer el token que el SSO ya emitió.
        // eslint-disable-next-line sonarjs/hashing
        bloque = createHash('md5').update(Buffer.concat([bloque, Buffer.from(frase, 'utf8'), sal])).digest();
        derivado = Buffer.concat([derivado, bloque]);
    }
    const descifrador = createDecipheriv('aes-256-cbc', derivado.subarray(0, 32), derivado.subarray(32, 48));
    return Buffer.concat([descifrador.update(datos.subarray(16)), descifrador.final()]).toString('utf8');
};

export const iniciarSesion = async (ambiente: Ambiente, usuario: UsuarioPrueba): Promise<Sesion> => {
    const credencialesOauth = Buffer.from(`${ambiente.oauthUsuario}:${ambiente.oauthClave}`).toString('base64');
    const respuesta = await fetch(`${ambiente.urlOauth}/user/token`, {
        method: 'POST',
        headers: {
            Authorization: `Basic ${credencialesOauth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            system: ambiente.oauthSystem,
        },
        body: new URLSearchParams({ username: usuario.usuario, password: usuario.clave, grant_type: 'password' }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cuerpo = (await respuesta.json().catch(() => null)) as { valid?: boolean; msg?: string; token?: string } | null;
    if (!respuesta.ok || !cuerpo?.valid || !cuerpo.token) {
        throw new Error(`Login de ${usuario.usuario} rechazado (${respuesta.status}): ${cuerpo?.msg ?? 'sin mensaje'}`);
    }

    const token = JSON.parse(descifrarCryptoJs(cuerpo.token, ambiente.cryptoKey)) as {
        accessToken?: string;
        user?: { id?: string; info?: { cui?: string; system?: { rol?: { tagRol?: string }[] } } };
    };
    if (!token.accessToken) throw new Error(`El token de ${usuario.usuario} no trae accessToken.`);
    // El header `cui` lleva el del propietario del token (`user.id`), que es el que el SSO coteja al validar;
    // los backends mapean por su cuenta los usuarios de prueba a la persona real.
    const rol = token.user?.info?.system?.rol?.find((candidato) => candidato?.tagRol)?.tagRol ?? null;
    return { accessToken: token.accessToken, cui: String(token.user?.id ?? token.user?.info?.cui ?? ''), rol };
};
