import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { iniciarCorrida, obtenerCorrida, reporteDeCorrida } from '../src/services/corridas.services';
import { config } from '../src/utils/constants/config/config';

/*
 * Corre un escenario desde la línea de comandos, sin levantar el servidor ni
 * el frontend. Usa la misma configuración (.env.development y datos/).
 *
 *   yarn corrida --escenario retiro-voluntario-registro --ambiente DE [--usuarios 10] [--rampa 5]
 *       [--pausa-min 2000] [--pausa-max 8000] [--opcion tamanoPdfKb=300] [--mezcla DIRECTO:60,DOBLE_ENVIO:40]
 */

const argumentos = new Map<string, string[]>();
for (let i = 2; i < process.argv.length; i += 2) {
    const nombre = process.argv[i].replace(/^--/, '');
    argumentos.set(nombre, [...(argumentos.get(nombre) ?? []), process.argv[i + 1] ?? '']);
}
const valor = (nombre: string) => argumentos.get(nombre)?.at(-1);
const entero = (nombre: string, porDefecto: number) => Number(valor(nombre) ?? porDefecto);

const mezcla = valor('mezcla')
    ?.split(',')
    .map((parte) => parte.split(':'))
    .map(([variante, peso]) => ({ variante: variante.trim(), peso: Number(peso) || 0 }));

const opciones = Object.fromEntries(
    (argumentos.get('opcion') ?? []).map((texto) => {
        const [clave, dato] = texto.split('=');
        return [clave.trim(), Number.isNaN(Number(dato)) ? dato.trim() : Number(dato)];
    })
);

const principal = async () => {
    const escenario = valor('escenario');
    const ambiente = valor('ambiente');
    if (!escenario || !ambiente) throw new Error('Indique --escenario y --ambiente.');

    const { corrida, terminada } = iniciarCorrida(
        {
            escenario,
            ambiente,
            cantidadUsuarios: valor('usuarios') ? entero('usuarios', 0) : undefined,
            mezcla,
            rampaSegundos: entero('rampa', 0),
            pausaMinMs: entero('pausa-min', 2000),
            pausaMaxMs: entero('pausa-max', 8000),
            opciones,
        },
        'linea-de-comandos'
    );
    console.log(`Corrida ${corrida.id}: ${corrida.nombreEscenario} en ${corrida.nombreAmbiente}, ${corrida.avance.total} usuarios.`);

    const avance = setInterval(() => {
        const actual = obtenerCorrida(corrida.id);
        console.log(`  ${actual.avance.terminados}/${actual.avance.total} usuarios terminados`);
    }, 5000);
    await terminada;
    clearInterval(avance);

    const final = obtenerCorrida(corrida.id);
    if (final.estado === 'FALLIDA') throw new Error(`La corrida falló: ${final.error}`);

    const carpeta = path.join(config.carpetaDatos, 'corridas');
    mkdirSync(carpeta, { recursive: true });
    const archivo = path.join(carpeta, `${corrida.id}.md`);
    writeFileSync(archivo, reporteDeCorrida(corrida.id));

    const { resumen } = final;
    if (resumen) {
        console.log(
            `\nCompletados ${resumen.completados}/${resumen.usuarios} · rechazados ${resumen.rechazados} · fallaron ${resumen.fallos} · errores inesperados ${resumen.erroresInesperados.length}`
        );
        console.log(`Tiempo total (mediana / máx.): ${(resumen.total.p50 / 1000).toFixed(1)} s / ${(resumen.total.max / 1000).toFixed(1)} s`);
        console.table(
            resumen.porPaso.map((p) => ({
                paso: p.paso,
                llamadas: p.cantidad,
                inesperadas: p.fallasInesperadas,
                mediana: `${Math.round(p.p50)} ms`,
                p95: `${Math.round(p.p95)} ms`,
                max: `${Math.round(p.max)} ms`,
            }))
        );
    }
    console.log(`\nReporte: ${path.resolve(archivo)}`);
};

principal().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
