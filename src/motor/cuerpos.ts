/*
 * Lo que se envió y lo que se obtuvo en cada petición, para ver el flujo de un
 * usuario en el detalle de la corrida. Se guarda resumido y sin datos
 * sensibles: los usuarios de prueba se mapean a personas reales, así que nada
 * de tokens, claves, base64 ni datos personales llega al archivo de la corrida.
 */

/** Tope del texto guardado por petición. */
const LIMITE_TEXTO = 4000;
/** Tope de cada cadena dentro del cuerpo. */
const LIMITE_CADENA = 200;
/** Elementos de una lista que se conservan. */
const LIMITE_LISTA = 10;
const PROFUNDIDAD_MAXIMA = 6;

const SECRETOS = /token|password|clave|secret|authorization/i;
const PERSONALES = /nombre|apellido|dpi|cui|nip|correo|email|telefono|celular|direccion|nacimiento|foto|firma/i;
const BASE64 = /base64/i;

const tamano = (bytes: number): string => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);

/** Cuántos bytes ocupa un texto en UTF-8. */
export const bytesDeTexto = (texto: string): number => Buffer.byteLength(texto, 'utf8');

const recortarCadena = (texto: string): string =>
    texto.length > LIMITE_CADENA ? `${texto.slice(0, LIMITE_CADENA)}… (${texto.length} caracteres)` : texto;

const ocultarCampo = (clave: string, valor: unknown, profundidad: number): unknown => {
    if (SECRETOS.test(clave)) return '[oculto]';
    if (BASE64.test(clave) && typeof valor === 'string') return `[base64 · ${tamano(Math.floor((valor.length * 3) / 4))}]`;
    if (PERSONALES.test(clave) && valor !== null && typeof valor !== 'object') return '[dato personal]';
    return limpiar(valor, profundidad + 1);
};

/** Copia del valor con los campos sensibles ocultos y las cadenas y listas largas recortadas. */
export const limpiar = (valor: unknown, profundidad = 0): unknown => {
    if (profundidad > PROFUNDIDAD_MAXIMA) return '[…]';
    if (typeof valor === 'string') return recortarCadena(valor);
    if (Array.isArray(valor)) {
        const conservados = valor.slice(0, LIMITE_LISTA).map((elemento) => limpiar(elemento, profundidad + 1));
        return valor.length > LIMITE_LISTA ? [...conservados, `… ${valor.length - LIMITE_LISTA} más`] : conservados;
    }
    if (valor && typeof valor === 'object') {
        return Object.fromEntries(Object.entries(valor).map(([clave, campo]) => [clave, ocultarCampo(clave, campo, profundidad)]));
    }
    return valor;
};

const aTexto = (valor: unknown): string => {
    const texto = JSON.stringify(valor, null, 2);
    return texto.length > LIMITE_TEXTO ? `${texto.slice(0, LIMITE_TEXTO)}\n… (recortado)` : texto;
};

/** Un cuerpo JSON (objeto) resumido para el registro. */
export const resumirJson = (valor: unknown): string | null => (valor === undefined || valor === null ? null : aTexto(limpiar(valor)));

/** Lo que llegó como texto: si es JSON se resume como tal; si no, solo el inicio. */
export const resumirTexto = (texto: string): string | null => {
    if (!texto) return null;
    try {
        return resumirJson(JSON.parse(texto));
    } catch {
        return recortarCadena(texto.replaceAll(/\s+/g, ' '));
    }
};

/** Campos y archivos de un multipart: los JSON se resumen y de cada archivo solo nombre, tipo y tamaño. */
export const resumirFormData = (datos: FormData): { texto: string; bytes: number } => {
    const campos: Record<string, unknown> = {};
    let bytes = 0;
    for (const [nombre, valor] of datos.entries()) {
        if (typeof valor === 'string') {
            bytes += bytesDeTexto(valor);
            try {
                campos[nombre] = JSON.parse(valor);
            } catch {
                campos[nombre] = valor;
            }
        } else {
            bytes += valor.size;
            campos[nombre] = `[archivo ${valor.name} · ${valor.type || 'sin tipo'} · ${tamano(valor.size)}]`;
        }
    }
    return { texto: aTexto(limpiar(campos)), bytes };
};
