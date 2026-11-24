import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Corrida } from '../interfaces/corrida.interface';
import type { UsuarioPrueba } from '../motor/tipos';
import { config } from '../utils/constants/config/config';

/*
 * Las corridas se guardan como un archivo JSON cada una en
 * <carpetaDatos>/corridas/, y los usuarios de prueba se leen de
 * <carpetaDatos>/usuarios.<ambiente>.csv (o usuarios.csv). Sin base de datos:
 * la herramienta corre en local o en un pod de DE y lo que guarda es poco.
 */

const carpetaCorridas = () => path.join(config.carpetaDatos, 'corridas');

const rutaDe = (id: string) => path.join(carpetaCorridas(), `${id}.json`);

/** Solo letras, dígitos, guiones y guion bajo: el id va en el nombre del archivo. */
const ID_VALIDO = /^[\w-]+$/;

export const guardarCorrida = (corrida: Corrida): void => {
    mkdirSync(carpetaCorridas(), { recursive: true });
    writeFileSync(rutaDe(corrida.id), JSON.stringify(corrida, null, 2));
};

export const leerCorrida = (id: string): Corrida | null => {
    if (!ID_VALIDO.test(id) || !existsSync(rutaDe(id))) return null;
    return JSON.parse(readFileSync(rutaDe(id), 'utf8')) as Corrida;
};

/** Todas las corridas, la más reciente primero. */
export const listarCorridas = (): Corrida[] => {
    if (!existsSync(carpetaCorridas())) return [];
    return readdirSync(carpetaCorridas())
        .filter((archivo) => archivo.endsWith('.json'))
        .map((archivo) => JSON.parse(readFileSync(path.join(carpetaCorridas(), archivo), 'utf8')) as Corrida)
        .sort((a, b) => b.inicioUtc.localeCompare(a.inicioUtc));
};

/** `usuario,clave` por línea; la primera línea es el encabezado y `#` comenta. */
export const leerCsvUsuarios = (contenido: string): UsuarioPrueba[] =>
    contenido
        .split(/\r?\n/)
        .slice(1)
        .map((linea) => linea.trim())
        .filter((linea) => linea && !linea.startsWith('#'))
        .map((linea) => {
            const separador = linea.indexOf(',');
            return { usuario: linea.slice(0, separador).trim(), clave: linea.slice(separador + 1).trim() };
        })
        .filter(({ usuario, clave }) => usuario && clave);

/** Usuarios de prueba del ambiente: `usuarios.<id>.csv` o, si no existe, `usuarios.csv`. */
export const leerUsuariosPrueba = (idAmbiente: string): UsuarioPrueba[] => {
    const candidatos = [`usuarios.${idAmbiente.toLowerCase()}.csv`, 'usuarios.csv'].map((nombre) =>
        path.join(config.carpetaDatos, nombre)
    );
    const archivo = candidatos.find((ruta) => existsSync(ruta));
    return archivo ? leerCsvUsuarios(readFileSync(archivo, 'utf8')) : [];
};
