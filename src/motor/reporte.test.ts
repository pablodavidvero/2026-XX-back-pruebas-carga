import { medicion, resultado } from '../../pruebas/fabricas';
import { estadistica, flujoDeUsuario, reporteMarkdown, resumir } from './reporte';

describe('estadistica', () => {
    it('calcula mínimo, mediana, p90, p95, máximo y promedio', () => {
        expect(estadistica([30, 10, 20, 40])).toEqual({ cantidad: 4, min: 10, p50: 20, p90: 40, p95: 40, max: 40, promedio: 25 });
        expect(estadistica([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).p90).toBe(9);
    });

    it('sin valores devuelve ceros', () => {
        expect(estadistica([])).toEqual({ cantidad: 0, min: 0, p50: 0, p90: 0, p95: 0, max: 0, promedio: 0 });
    });
});

describe('resumir', () => {
    const resultados = [
        resultado({ usuario: 'u1' }),
        resultado({ usuario: 'u2', variante: 'DOBLE_ENVIO', msTotal: 2000, intentosFallidos: 1 }),
        resultado({ usuario: 'u3', desenlace: 'RECHAZADO', error: 'No cumple', referencia: null, msProceso: null }),
        resultado({ usuario: 'u4', desenlace: 'FALLO', error: 'Login rechazado', referencia: null, msProceso: null }),
    ];
    const mediciones = [
        medicion({ usuario: 'u1' }),
        medicion({ usuario: 'u2', paso: 'Registro (doble envío)', status: 409, esperado: true, ms: 50 }),
        medicion({ usuario: 'u2', paso: 'Registro (doble envío)', status: 201, ms: 300 }),
        medicion({ usuario: 'u4', paso: 'Login SSO', status: 0, mensaje: 'rechazado' }),
    ];

    it('cuenta desenlaces, intentos y errores inesperados', () => {
        const resumen = resumir(resultados, mediciones);
        expect(resumen).toMatchObject({ usuarios: 4, completados: 2, rechazados: 1, fallos: 1, intentosFallidos: 1 });
        expect(resumen.erroresInesperados).toHaveLength(1);
        expect(resumen.erroresInesperados[0].paso).toBe('Login SSO');
    });

    it('agrupa por paso distinguiendo fallas esperadas e inesperadas', () => {
        const porPaso = resumir(resultados, mediciones).porPaso;
        const doble = porPaso.find((p) => p.paso === 'Registro (doble envío)');
        expect(doble).toMatchObject({ cantidad: 2, exitosas: 1, fallasEsperadas: 1, fallasInesperadas: 0, porcentajeError: 0, max: 300 });
        expect(porPaso.find((p) => p.paso === 'Login SSO')).toMatchObject({ fallasInesperadas: 1, porcentajeError: 100, esperaP50: 80 });
    });

    it('separa las acciones críticas en el orden del escenario y omite las que no tuvieron llamadas', () => {
        const criticas = resumir(resultados, mediciones, ['Login SSO', 'Descarga del formulario', 'Registro']).accionesCriticas;
        expect(criticas.map((p) => p.paso)).toEqual(['Login SSO', 'Registro']);
        expect(resumir(resultados, mediciones).accionesCriticas).toEqual([]);
    });

    it('la espera de corridas anteriores, que no la medían, se toma del total', () => {
        const antigua = { ...medicion({ ms: 250 }), msEspera: undefined } as unknown as ReturnType<typeof medicion>;
        expect(resumir([resultado()], [antigua]).porPaso[0].esperaP50).toBe(250);
    });

    it('agrupa por variante solo con los que completaron', () => {
        const porVariante = resumir(resultados, mediciones).porVariante;
        expect(porVariante.find((v) => v.variante === 'DIRECTO')).toMatchObject({ usuarios: 3, completados: 1 });
        expect(porVariante.find((v) => v.variante === 'DOBLE_ENVIO')).toMatchObject({ usuarios: 1, completados: 1, total: { p50: 2000 } });
    });

    it('arma el reporte en Markdown con sus secciones', () => {
        const texto = reporteMarkdown({
            titulo: 'Prueba',
            ambiente: 'Desarrollo',
            inicioUtc: '2026-11-24T10:00:00.000Z',
            finUtc: '2026-11-24T10:01:00.000Z',
            parametros: { escenario: 'e', ambiente: 'DE', mezcla: [], rampaSegundos: 0, pausaMinMs: 1, pausaMaxMs: 2, opciones: { tamanoPdfKb: 300 } },
            resumen: resumir(resultados, mediciones, ['Login SSO', 'Registro']),
            resultados,
            mediciones,
            validacion: 'Correr el script SQL.',
        });
        expect(texto).toContain('# Prueba');
        expect(texto).toContain('## Acciones críticas');
        expect(texto).toContain('| Login SSO | 1 | 0 | 1 | 100.0 % |');
        expect(texto).toContain('## Flujo por usuario');
        expect(texto).toContain('### u2 · DOBLE_ENVIO · COMPLETADO');
        expect(texto).toContain('| 1 | 0.0 s | Registro (doble envío) | POST /modulo/registro | 409 (esperado) | 80 ms | 50 ms | 10 B | 20 B |');
        expect(texto).toContain('**Duración:** 60.0 s');
        expect(texto).toContain('tamanoPdfKb: 300');
        expect(texto).toContain('| Login SSO |');
        expect(texto).toContain('| u3 | DIRECTO | RECHAZADO |');
        expect(texto).toContain('## Validación\n\nCorrer el script SQL.');
    });

    it('sin errores inesperados lo dice', () => {
        const texto = reporteMarkdown({
            titulo: 'Prueba',
            ambiente: 'DE',
            inicioUtc: '2026-11-24T10:00:00.000Z',
            finUtc: '2026-11-24T10:00:01.000Z',
            parametros: { escenario: 'e', ambiente: 'DE', mezcla: [], rampaSegundos: 0, pausaMinMs: 1, pausaMaxMs: 2, opciones: {} },
            resumen: resumir([resultado({})], [medicion({})]),
            resultados: [resultado({})],
            mediciones: [],
        });
        expect(texto).toContain('Ninguno.');
        expect(texto).not.toContain('## Validación');
        expect(texto).not.toContain('## Acciones críticas');
        expect(texto).not.toContain('## Flujo por usuario');
    });

    it('una corrida anterior, sin acciones críticas ni ruta por petición, sigue dando su reporte', () => {
        const antigua = { usuario: 'u1', variante: 'DIRECTO', paso: 'Registro', status: 201, ms: 100, esperado: false, codigo: null, mensaje: null };
        const resumen = { ...resumir([resultado()], []), accionesCriticas: undefined } as unknown as ReturnType<typeof resumir>;
        const texto = reporteMarkdown({
            titulo: 'Antigua',
            ambiente: 'DE',
            inicioUtc: '2026-11-24T10:00:00.000Z',
            finUtc: '2026-11-24T10:00:01.000Z',
            parametros: { escenario: 'e', ambiente: 'DE', mezcla: [], rampaSegundos: 0, pausaMinMs: 1, pausaMaxMs: 2, opciones: {} },
            resumen,
            resultados: [resultado()],
            mediciones: [antigua as unknown as ReturnType<typeof medicion>],
        });
        expect(texto).not.toContain('## Acciones críticas');
        expect(texto).not.toContain('## Flujo por usuario');
    });
});

describe('flujoDeUsuario', () => {
    it('devuelve solo las peticiones del usuario, en su orden', () => {
        const mediciones = [medicion({ usuario: 'u1', orden: 2, paso: 'B' }), medicion({ usuario: 'u2', orden: 1 }), medicion({ usuario: 'u1', orden: 1, paso: 'A' })];
        expect(flujoDeUsuario(mediciones, 'u1').map((m) => m.paso)).toEqual(['A', 'B']);
    });

    it('a las corridas anteriores, sin orden, les asigna el orden en que se guardaron', () => {
        const sinOrden = [medicion({ paso: 'A' }), medicion({ paso: 'B' })].map((m) => ({ ...m, orden: undefined }) as unknown as ReturnType<typeof medicion>);
        expect(flujoDeUsuario(sinOrden, 'u1').map((m) => [m.orden, m.paso])).toEqual([
            [1, 'A'],
            [2, 'B'],
        ]);
    });
});
