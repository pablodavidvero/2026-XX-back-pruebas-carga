import { estadistica, reporteMarkdown, resumir } from './reporte';
import type { Medicion, ResultadoUsuario } from './tipos';

const resultado = (parcial: Partial<ResultadoUsuario>): ResultadoUsuario => ({
    usuario: 'u1',
    variante: 'DIRECTO',
    cui: '1',
    desenlace: 'COMPLETADO',
    referencia: 'REF-1',
    msTotal: 1000,
    msProceso: 600,
    msSistema: 400,
    msPausas: 600,
    intentosFallidos: 0,
    error: null,
    ...parcial,
});

const medicion = (parcial: Partial<Medicion>): Medicion => ({
    usuario: 'u1',
    variante: 'DIRECTO',
    paso: 'Registro',
    status: 201,
    ms: 100,
    esperado: false,
    codigo: null,
    mensaje: null,
    ...parcial,
});

describe('estadistica', () => {
    it('calcula mínimo, mediana, p95, máximo y promedio', () => {
        expect(estadistica([30, 10, 20, 40])).toEqual({ cantidad: 4, min: 10, p50: 20, p95: 40, max: 40, promedio: 25 });
    });

    it('sin valores devuelve ceros', () => {
        expect(estadistica([])).toEqual({ cantidad: 0, min: 0, p50: 0, p95: 0, max: 0, promedio: 0 });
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
        expect(doble).toMatchObject({ cantidad: 2, exitosas: 1, fallasEsperadas: 1, fallasInesperadas: 0, max: 300 });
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
            resumen: resumir(resultados, mediciones),
            resultados,
            validacion: 'Correr el script SQL.',
        });
        expect(texto).toContain('# Prueba');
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
        });
        expect(texto).toContain('Ninguno.');
        expect(texto).not.toContain('## Validación');
    });
});
