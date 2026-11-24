import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Corrida } from '../interfaces/corrida.interface';
import { config } from '../utils/constants/config/config';
import { guardarCorrida, leerCorrida, leerCsvUsuarios, leerUsuariosPrueba, listarCorridas } from './corridas.repository';

const corrida = (id: string, inicioUtc: string): Corrida => ({
    id,
    estado: 'TERMINADA',
    parametros: { escenario: 'e', ambiente: 'DE', mezcla: [], rampaSegundos: 0, pausaMinMs: 0, pausaMaxMs: 0, opciones: {} },
    nombreEscenario: 'E',
    nombreAmbiente: 'DE',
    lanzadaPor: '1',
    inicioUtc,
    finUtc: inicioUtc,
    avance: { total: 0, terminados: 0 },
    resultados: [],
    mediciones: [],
    resumen: null,
    error: null,
});

describe('corridas.repository', () => {
    let carpeta: string;
    beforeEach(() => {
        carpeta = mkdtempSync(path.join(os.tmpdir(), 'repo-'));
        config.carpetaDatos = carpeta;
    });
    afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

    it('guarda, lee y lista las corridas de la más reciente a la más antigua', () => {
        expect(listarCorridas()).toEqual([]);
        guardarCorrida(corrida('a', '2026-11-24T10:00:00.000Z'));
        guardarCorrida(corrida('b', '2026-11-24T11:00:00.000Z'));

        expect(leerCorrida('a')?.id).toBe('a');
        expect(listarCorridas().map((c) => c.id)).toEqual(['b', 'a']);
    });

    it('no lee ids que no sean un nombre de archivo seguro ni corridas inexistentes', () => {
        expect(leerCorrida('../otro')).toBeNull();
        expect(leerCorrida('no-existe')).toBeNull();
    });

    it('lee el CSV de usuarios ignorando encabezado, comentarios y líneas vacías', () => {
        expect(leerCsvUsuarios('usuario,clave\n# nota\n111,cla,ve\n\n112,\n113,c3\n')).toEqual([
            { usuario: '111', clave: 'cla,ve' },
            { usuario: '113', clave: 'c3' },
        ]);
    });

    it('prefiere el archivo del ambiente y cae al general', () => {
        expect(leerUsuariosPrueba('DE')).toEqual([]);
        writeFileSync(path.join(carpeta, 'usuarios.csv'), 'usuario,clave\n1,general');
        expect(leerUsuariosPrueba('DE')).toEqual([{ usuario: '1', clave: 'general' }]);
        writeFileSync(path.join(carpeta, 'usuarios.de.csv'), 'usuario,clave\n2,de');
        expect(leerUsuariosPrueba('DE')).toEqual([{ usuario: '2', clave: 'de' }]);
    });
});
