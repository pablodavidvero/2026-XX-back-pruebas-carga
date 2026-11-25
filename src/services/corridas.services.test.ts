import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Escenario } from '../escenarios/tipos';
import * as ejecutor from '../motor/ejecutor';
import { config } from '../utils/constants/config/config';
import { ErrorHttp } from '../utils/functions/errorHttp';
import { medicion } from '../../pruebas/fabricas';
import { listarAmbientes, listarEscenarios } from './catalogos.services';
import {
    estadoEscenario,
    iniciarCorrida,
    listarCorridasResumidas,
    obtenerCorrida,
    obtenerCorridaSinPeticiones,
    peticionesDeUsuario,
    reiniciarEscenario,
    reporteDeCorrida,
} from './corridas.services';

jest.mock('../motor/ejecutor');

const escenarioPrueba: Escenario<void> = {
    id: 'prueba',
    nombre: 'Escenario de prueba',
    descripcion: 'd',
    modulo: { id: 'MODULO', nombre: 'Módulo' },
    variantes: [
        { id: 'A', nombre: 'A', descripcion: '', pesoPorDefecto: 70 },
        { id: 'B', nombre: 'B', descripcion: '', pesoPorDefecto: 30 },
    ],
    opciones: [{ id: 'tamano', nombre: 'Tamaño', descripcion: '', tipo: 'numero', porDefecto: 300 }],
    validacion: 'Revisar la vista.',
    reinicioManual: 'Correr el script.',
    preparar: async () => undefined,
    ejecutarUsuario: async () => undefined,
};

// El mock se evalúa al importar los servicios, antes de que exista `escenarioPrueba`: por eso se lee tarde.
jest.mock('../escenarios', () => ({
    get ESCENARIOS() {
        return [escenarioPrueba];
    },
    buscarEscenario: (id: string) => (id === 'prueba' ? escenarioPrueba : undefined),
}));

const ejecucionExitosa = {
    inicioUtc: new Date('2026-11-24T10:00:00Z'),
    finUtc: new Date('2026-11-24T10:01:00Z'),
    resultados: [
        {
            usuario: '111',
            variante: 'A',
            cui: '111',
            desenlace: 'COMPLETADO' as const,
            referencia: 'R-1',
            msTotal: 1000,
            msProceso: 500,
            msSistema: 300,
            msPausas: 500,
            intentosFallidos: 0,
            error: null,
        },
    ],
    mediciones: [medicion({ usuario: '111', variante: 'A' })],
};

const entrada = { escenario: 'prueba', ambiente: 'DE', rampaSegundos: 0, pausaMinMs: 10, pausaMaxMs: 5, opciones: {} };

describe('corridas', () => {
    let carpeta: string;

    beforeEach(() => {
        carpeta = mkdtempSync(path.join(os.tmpdir(), 'corridas-'));
        config.carpetaDatos = carpeta;
        config.ambientes = [
            {
                id: 'DE',
                nombre: 'Desarrollo',
                urlOauth: 'https://sso-de.mp.gob.gt/oauth',
                oauthSystem: 'S',
                oauthUsuario: 'u',
                oauthClave: 'c',
                cryptoKey: 'k',
                urlsModulos: { MODULO: 'https://m-de.mp.gob.gt' },
            },
            { id: 'ST', nombre: 'Staging', urlOauth: 'https://sso-st.mp.gob.gt/oauth', oauthSystem: 'S', oauthUsuario: 'u', oauthClave: 'c', cryptoKey: 'k', urlsModulos: {} },
        ];
        writeFileSync(path.join(carpeta, 'usuarios.de.csv'), 'usuario,clave\n# comentario\n111,c1\n112,c2\n\n');
        // Como la ejecución real, los usuarios terminan después de que `iniciarCorrida` ya respondió.
        jest.mocked(ejecutor.ejecutarEscenario).mockImplementation(async (_e, _a, _u, _p, alTerminar) => {
            await new Promise((resolve) => setTimeout(resolve, 0));
            alTerminar?.(ejecucionExitosa.resultados[0], 1);
            return ejecucionExitosa;
        });
    });

    afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

    it('lista los escenarios con su mezcla por defecto y los ambientes donde corren', () => {
        const [escenario] = listarEscenarios();
        expect(escenario).toMatchObject({
            id: 'prueba',
            mezclaPorDefecto: [{ variante: 'A', peso: 70 }, { variante: 'B', peso: 30 }],
            reinicioDisponible: false,
            estadoDisponible: false,
            reinicioManual: 'Correr el script.',
            ambientes: ['DE'],
        });
    });

    it('lista los ambientes sin claves', () => {
        const ambientes = listarAmbientes();
        expect(ambientes[0]).toEqual({
            id: 'DE',
            nombre: 'Desarrollo',
            urlOauth: 'https://sso-de.mp.gob.gt/oauth',
            modulos: [{ id: 'MODULO', url: 'https://m-de.mp.gob.gt' }],
            usuariosPrueba: expect.any(Number),
        });
        expect(JSON.stringify(ambientes)).not.toContain('"c"');
    });

    it('inicia la corrida con los valores por defecto, la guarda y al terminar deja el resumen', async () => {
        const { corrida, terminada } = iniciarCorrida(entrada, '999');

        expect(corrida).toMatchObject({
            estado: 'EN_CURSO',
            lanzadaPor: '999',
            nombreEscenario: 'Escenario de prueba',
            avance: { total: 2, terminados: 0 },
            parametros: { cantidadUsuarios: 2, mezcla: [{ variante: 'A', peso: 70 }, { variante: 'B', peso: 30 }], pausaMaxMs: 10, opciones: { tamano: 300 } },
        });
        expect(listarCorridasResumidas()).toHaveLength(1);

        await terminada;
        const final = obtenerCorrida(corrida.id);
        expect(final.estado).toBe('TERMINADA');
        expect(final.resumen?.completados).toBe(1);
        expect(final.mediciones).toHaveLength(1);
        expect(jest.mocked(ejecutor.ejecutarEscenario).mock.calls[0][2]).toEqual([{ usuario: '111', clave: 'c1' }, { usuario: '112', clave: 'c2' }]);
    });

    it('respeta la cantidad de usuarios, la mezcla y las opciones indicadas', async () => {
        const { corrida, terminada } = iniciarCorrida(
            { ...entrada, cantidadUsuarios: 1, mezcla: [{ variante: 'B', peso: 1 }], opciones: { tamano: 50 } },
            '999'
        );
        await terminada;
        expect(corrida.parametros).toMatchObject({ cantidadUsuarios: 1, mezcla: [{ variante: 'B', peso: 1 }], opciones: { tamano: 50 } });
        expect(jest.mocked(ejecutor.ejecutarEscenario).mock.calls[0][2]).toHaveLength(1);
    });

    it('no admite dos corridas a la vez', async () => {
        const { terminada } = iniciarCorrida(entrada, '999');
        expect(() => iniciarCorrida(entrada, '999')).toThrow(ErrorHttp);
        await terminada;
        const siguiente = iniciarCorrida(entrada, '999');
        expect(siguiente.corrida.estado).toBe('EN_CURSO');
        await siguiente.terminada;
    });

    it('rechaza escenario, ambiente, módulo sin URL, variante desconocida y usuarios insuficientes', () => {
        expect(() => iniciarCorrida({ ...entrada, escenario: 'otro' }, '1')).toThrow(expect.objectContaining({ status: 404 }));
        expect(() => iniciarCorrida({ ...entrada, ambiente: 'CA' }, '1')).toThrow(expect.objectContaining({ status: 404 }));
        expect(() => iniciarCorrida({ ...entrada, ambiente: 'ST' }, '1')).toThrow(expect.objectContaining({ status: 409 }));
        expect(() => iniciarCorrida({ ...entrada, mezcla: [{ variante: 'Z', peso: 1 }] }, '1')).toThrow(expect.objectContaining({ status: 400 }));
        expect(() => iniciarCorrida({ ...entrada, cantidadUsuarios: 5 }, '1')).toThrow(expect.objectContaining({ status: 400 }));
    });

    it('sin archivo de usuarios del ambiente avisa', () => {
        rmSync(path.join(carpeta, 'usuarios.de.csv'));
        expect(() => iniciarCorrida(entrada, '1')).toThrow(expect.objectContaining({ status: 409 }));
    });

    it('si la ejecución falla, la corrida queda FALLIDA con el motivo', async () => {
        jest.mocked(ejecutor.ejecutarEscenario).mockRejectedValue(new Error('Sin red'));
        const { corrida, terminada } = iniciarCorrida(entrada, '1');
        await terminada;
        expect(obtenerCorrida(corrida.id)).toMatchObject({ estado: 'FALLIDA', error: 'Sin red' });
    });

    it('el reporte en Markdown sale solo cuando terminó', async () => {
        const { corrida, terminada } = iniciarCorrida(entrada, '1');
        expect(() => reporteDeCorrida(corrida.id)).toThrow(expect.objectContaining({ status: 409 }));
        await terminada;
        const reporte = reporteDeCorrida(corrida.id);
        expect(reporte).toContain('# Escenario de prueba');
        expect(reporte).toContain('Revisar la vista.');
    });

    it('el detalle va sin peticiones y las peticiones se piden por usuario de la corrida', async () => {
        const { corrida, terminada } = iniciarCorrida(entrada, '1');
        await terminada;
        const detalle = obtenerCorridaSinPeticiones(corrida.id);
        expect(detalle).not.toHaveProperty('mediciones');
        expect(detalle.resultados).toHaveLength(1);
        expect(peticionesDeUsuario(corrida.id, '111')).toEqual([expect.objectContaining({ usuario: '111', paso: 'Registro', orden: 1 })]);
        expect(() => peticionesDeUsuario(corrida.id, '999')).toThrow(expect.objectContaining({ status: 404 }));
    });

    it('una corrida inexistente o con id inválido es 404', () => {
        expect(() => obtenerCorrida('no-existe')).toThrow(expect.objectContaining({ status: 404 }));
        expect(() => obtenerCorrida('../fuera')).toThrow(expect.objectContaining({ status: 404 }));
    });

    it('el reinicio responde 501 mientras el módulo no lo exponga, y lo llama cuando sí', async () => {
        const opciones = { minutosInicio: 2, minutosFin: 10, conservarConvocatoria: false };
        await expect(reiniciarEscenario('prueba', 'DE', opciones)).rejects.toThrow(expect.objectContaining({ status: 501 }));
        escenarioPrueba.reiniciar = jest.fn(async () => 'Convocatoria 2026: 3 solicitudes anuladas.');
        await expect(reiniciarEscenario('prueba', 'DE', opciones)).resolves.toBe('Convocatoria 2026: 3 solicitudes anuladas.');
        // Entra con el primer usuario de prueba del ambiente.
        expect(escenarioPrueba.reiniciar).toHaveBeenCalledWith(expect.objectContaining({ id: 'DE' }), { usuario: '111', clave: 'c1' }, opciones);
        delete escenarioPrueba.reiniciar;
    });

    it('el estado responde 501 mientras el módulo no lo exponga, y lo consulta con el primer usuario cuando sí', async () => {
        await expect(estadoEscenario('prueba', 'DE')).rejects.toThrow(expect.objectContaining({ status: 501 }));
        const estado = { titulo: 'T', situacion: { codigo: 'OK', texto: 'Listo', tono: 'exito' as const }, listoParaCorrida: true, consultadoEn: 'x', detalles: [] };
        escenarioPrueba.consultarEstado = jest.fn(async () => estado);
        await expect(estadoEscenario('prueba', 'DE')).resolves.toEqual(estado);
        expect(escenarioPrueba.consultarEstado).toHaveBeenCalledWith(expect.objectContaining({ id: 'DE' }), { usuario: '111', clave: 'c1' });
        delete escenarioPrueba.consultarEstado;
    });
});
