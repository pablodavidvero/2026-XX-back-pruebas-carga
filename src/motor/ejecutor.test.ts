import type { Escenario } from '../escenarios/tipos';
import type { Ambiente } from '../utils/constants/config/config';
import { ejecutarEscenario } from './ejecutor';
import * as sesionUsuario from './sesionUsuario';

jest.mock('./sesionUsuario');

const ambiente: Ambiente = {
    id: 'DE',
    nombre: 'Desarrollo',
    urlOauth: 'https://sso-de.mp.gob.gt/oauth',
    oauthSystem: 'SIS',
    oauthUsuario: 'o',
    oauthClave: 'c',
    cryptoKey: 'k',
    urlsModulos: { MODULO: 'https://m-de.mp.gob.gt' },
};

const parametros = {
    escenario: 'e',
    ambiente: 'DE',
    mezcla: [{ variante: 'A', peso: 1 }],
    rampaSegundos: 0,
    pausaMinMs: 0,
    pausaMaxMs: 0,
    opciones: {},
};

const sesionFalsa = (usuario: string, variante: string) => {
    const resultado = {
        usuario,
        variante,
        cui: usuario,
        desenlace: 'FALLO' as const,
        referencia: null,
        msTotal: 0,
        msProceso: null,
        msSistema: 0,
        msPausas: 0,
        intentosFallidos: 0,
        error: null,
    };
    return {
        usuario,
        cui: usuario,
        variante,
        resultado,
        llamar: jest.fn(),
        pausa: jest.fn(),
        marcarInicioProceso: jest.fn(),
        completar: jest.fn((referencia: string | null) => {
            resultado.desenlace = 'COMPLETADO' as never;
            resultado.referencia = referencia as never;
        }),
        rechazar: jest.fn(),
    } as unknown as sesionUsuario.SesionUsuario;
};

describe('ejecutarEscenario', () => {
    beforeEach(() => {
        jest.mocked(sesionUsuario.crearSesionUsuario).mockImplementation(async (_a, usuario, variante) => sesionFalsa(usuario.usuario, variante));
    });

    it('prepara una vez, corre a todos los usuarios y avisa cada vez que uno termina', async () => {
        const escenario: Escenario<{ marca: string }> = {
            id: 'e',
            nombre: 'E',
            descripcion: '',
            modulo: { id: 'MODULO', nombre: 'M' },
            variantes: [{ id: 'A', nombre: 'A', descripcion: '', pesoPorDefecto: 1 }],
            opciones: [],
            preparar: jest.fn(async () => ({ marca: 'compartida' })),
            ejecutarUsuario: jest.fn(async (sesion, contexto) => sesion.completar(`${sesion.usuario}-${contexto.marca}`)),
        };
        const avances: number[] = [];

        const ejecucion = await ejecutarEscenario(escenario, ambiente, [{ usuario: 'u1', clave: 'c' }, { usuario: 'u2', clave: 'c' }], parametros, (_r, n) =>
            avances.push(n)
        );

        expect(escenario.preparar).toHaveBeenCalledTimes(1);
        expect(ejecucion.resultados.map((r) => r.referencia).sort()).toEqual(['u1-compartida', 'u2-compartida']);
        expect(ejecucion.resultados.every((r) => r.desenlace === 'COMPLETADO' && r.msTotal >= 0)).toBe(true);
        expect(avances).toEqual([1, 2]);
        expect(ejecucion.finUtc.getTime()).toBeGreaterThanOrEqual(ejecucion.inicioUtc.getTime());
    });

    it('un error del escenario queda como FALLO del usuario, sin detener a los demás', async () => {
        const escenario: Escenario<void> = {
            id: 'e',
            nombre: 'E',
            descripcion: '',
            modulo: { id: 'MODULO', nombre: 'M' },
            variantes: [],
            opciones: [],
            preparar: async () => undefined,
            ejecutarUsuario: async (sesion) => {
                if (sesion.usuario === 'u1') throw new Error('Sin convocatoria');
                sesion.completar('ok');
            },
        };

        const { resultados } = await ejecutarEscenario(escenario, ambiente, [{ usuario: 'u1', clave: 'c' }, { usuario: 'u2', clave: 'c' }], parametros);

        expect(resultados.find((r) => r.usuario === 'u1')).toMatchObject({ desenlace: 'FALLO', error: 'Sin convocatoria' });
        expect(resultados.find((r) => r.usuario === 'u2')).toMatchObject({ desenlace: 'COMPLETADO' });
    });

    it('si el login falla el usuario queda en FALLO con el motivo', async () => {
        jest.mocked(sesionUsuario.crearSesionUsuario).mockRejectedValue(new Error('Login rechazado'));
        const escenario: Escenario<void> = {
            id: 'e',
            nombre: 'E',
            descripcion: '',
            modulo: { id: 'MODULO', nombre: 'M' },
            variantes: [],
            opciones: [],
            preparar: async () => undefined,
            ejecutarUsuario: jest.fn(),
        };

        const { resultados } = await ejecutarEscenario(escenario, ambiente, [{ usuario: 'u1', clave: 'c' }], parametros);

        expect(resultados[0]).toMatchObject({ usuario: 'u1', variante: 'A', desenlace: 'FALLO', error: 'Login rechazado' });
        expect(escenario.ejecutarUsuario).not.toHaveBeenCalled();
    });
});
