import { bytesDeTexto, limpiar, resumirFormData, resumirJson, resumirTexto } from './cuerpos';

describe('limpiar', () => {
    it('oculta secretos, base64 y datos personales, en cualquier nivel', () => {
        const limpio = limpiar({
            accessToken: 'tok',
            password: 'x',
            datos: { base64: 'A'.repeat(4000), nombre: 'Persona Real', nipSolicitante: '123', correlativo: 'R-1' },
            personas: [{ dpi: '2558496560207', edad: 55 }],
        });
        expect(limpio).toEqual({
            accessToken: '[oculto]',
            password: '[oculto]',
            datos: { base64: '[base64 · 2.9 KB]', nombre: '[dato personal]', nipSolicitante: '[dato personal]', correlativo: 'R-1' },
            personas: [{ dpi: '[dato personal]', edad: 55 }],
        });
    });

    it('recorta cadenas largas, listas largas y anidamientos profundos', () => {
        expect(limpiar('x'.repeat(250))).toBe(`${'x'.repeat(200)}… (250 caracteres)`);
        expect(limpiar(Array.from({ length: 12 }, (_, i) => i))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, '… 2 más']);
        expect(limpiar({ a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } })).toEqual({ a: { b: { c: { d: { e: { f: { g: '[…]' } } } } } } });
    });

    it('un objeto personal (no un valor suelto) se revisa por dentro', () => {
        expect(limpiar({ nombreConvocatoria: { anio: 2026 } })).toEqual({ nombreConvocatoria: { anio: 2026 } });
    });
});

describe('resumirJson y resumirTexto', () => {
    it('sin cuerpo no hay resumen', () => {
        expect(resumirJson(undefined)).toBeNull();
        expect(resumirJson(null)).toBeNull();
        expect(resumirTexto('')).toBeNull();
    });

    it('un JSON sale con sangría y un texto que no lo es, en una línea recortada', () => {
        expect(resumirJson({ a: 1 })).toBe('{\n  "a": 1\n}');
        expect(resumirTexto('{"token":"x"}')).toBe('{\n  "token": "[oculto]"\n}');
        expect(resumirTexto('<html>\n  error\n</html>')).toBe('<html> error </html>');
    });

    it('recorta un resumen demasiado largo', () => {
        const largo = resumirJson(Array.from({ length: 10 }, () => ({ texto: 'y'.repeat(200), otro: 'z'.repeat(200) })));
        expect(largo?.endsWith('… (recortado)')).toBe(true);
        expect(largo?.length).toBeLessThan(4100);
    });
});

describe('resumirFormData', () => {
    it('resume campos y archivos, y suma su tamaño', () => {
        const datos = new FormData();
        datos.append('datos', JSON.stringify({ idConvocatoria: 7, aceptaDescargo: true }));
        datos.append('documento_1', new Blob([new Uint8Array(2048)], { type: 'application/pdf' }), 'prueba-1.pdf');
        datos.append('nota', 'texto libre');

        const { texto, bytes } = resumirFormData(datos);

        expect(bytes).toBe(bytesDeTexto(JSON.stringify({ idConvocatoria: 7, aceptaDescargo: true })) + 2048 + bytesDeTexto('texto libre'));
        expect(JSON.parse(texto)).toEqual({
            datos: { idConvocatoria: 7, aceptaDescargo: true },
            documento_1: '[archivo prueba-1.pdf · application/pdf · 2.0 KB]',
            nota: 'texto libre',
        });
    });

    it('un archivo sin tipo y pequeño también se describe', () => {
        const datos = new FormData();
        datos.append('archivo', new Blob([new Uint8Array(10)]), 'a.bin');
        expect(JSON.parse(resumirFormData(datos).texto)).toEqual({ archivo: '[archivo a.bin · sin tipo · 10 B]' });
    });
});
