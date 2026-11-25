import type { Medicion, ParametrosCorrida, ResultadoUsuario } from './tipos';

/*
 * Resumen de una corrida: estadísticas por paso y por variante, errores
 * inesperados y el reporte en Markdown para compartir.
 */

export interface Estadistica {
    cantidad: number;
    min: number;
    p50: number;
    p90: number;
    p95: number;
    max: number;
    promedio: number;
}

export interface EstadisticaPaso extends Estadistica {
    paso: string;
    exitosas: number;
    fallasEsperadas: number;
    fallasInesperadas: number;
    /** Fallas inesperadas sobre el total de llamadas, en porcentaje. */
    porcentajeError: number;
    /** Mediana de lo que tardó el servidor en contestar (hasta los encabezados). */
    esperaP50: number;
}

export interface EstadisticaVariante {
    variante: string;
    usuarios: number;
    completados: number;
    total: Estadistica;
    proceso: Estadistica;
    sistema: Estadistica;
}

export interface Resumen {
    usuarios: number;
    completados: number;
    rechazados: number;
    fallos: number;
    intentosFallidos: number;
    erroresInesperados: Medicion[];
    total: Estadistica;
    proceso: Estadistica;
    sistema: Estadistica;
    porPaso: EstadisticaPaso[];
    /** Los pasos que el escenario marca como críticos, en su orden; solo los que tuvieron llamadas. */
    accionesCriticas: EstadisticaPaso[];
    porVariante: EstadisticaVariante[];
}

const percentil = (ordenados: number[], p: number) =>
    ordenados[Math.min(ordenados.length - 1, Math.ceil((p / 100) * ordenados.length) - 1)];

export const estadistica = (valores: number[]): Estadistica => {
    const ordenados = [...valores].sort((a, b) => a - b);
    if (ordenados.length === 0) return { cantidad: 0, min: 0, p50: 0, p90: 0, p95: 0, max: 0, promedio: 0 };
    return {
        cantidad: ordenados.length,
        min: ordenados[0],
        p50: percentil(ordenados, 50),
        p90: percentil(ordenados, 90),
        p95: percentil(ordenados, 95),
        max: ordenados.at(-1) ?? 0,
        promedio: ordenados.reduce((suma, valor) => suma + valor, 0) / ordenados.length,
    };
};

const agrupar = <T>(lista: T[], clave: (item: T) => string): Map<string, T[]> => {
    const grupos = new Map<string, T[]>();
    for (const item of lista) {
        const grupo = grupos.get(clave(item));
        if (grupo) grupo.push(item);
        else grupos.set(clave(item), [item]);
    }
    return grupos;
};

const esError = (medicion: Medicion) => medicion.status < 200 || medicion.status >= 300;

const estadisticaPaso = (paso: string, lista: Medicion[]): EstadisticaPaso => {
    const fallasInesperadas = lista.filter((m) => esError(m) && !m.esperado).length;
    return {
        paso,
        ...estadistica(lista.map((m) => m.ms)),
        exitosas: lista.filter((m) => !esError(m)).length,
        fallasEsperadas: lista.filter((m) => esError(m) && m.esperado).length,
        fallasInesperadas,
        porcentajeError: (fallasInesperadas / lista.length) * 100,
        // Las corridas anteriores no medían la espera por separado: se toma el total.
        esperaP50: estadistica(lista.map((m) => m.msEspera ?? m.ms)).p50,
    };
};

/**
 * Resumen de la corrida. `accionesCriticas` son los nombres de los pasos que
 * el escenario quiere ver aparte (login, registro, descarga…), en su orden.
 */
export const resumir = (resultados: ResultadoUsuario[], mediciones: Medicion[], accionesCriticas: string[] = []): Resumen => {
    const completados = resultados.filter((r) => r.desenlace === 'COMPLETADO');

    const porPaso = [...agrupar(mediciones, (m) => m.paso)].map(([paso, lista]) => estadisticaPaso(paso, lista));
    const pasoPorNombre = new Map(porPaso.map((paso) => [paso.paso, paso]));
    const criticas = accionesCriticas.flatMap((nombre) => pasoPorNombre.get(nombre) ?? []);

    const porVariante = [...agrupar(resultados, (r) => r.variante)].map(([variante, lista]) => {
        const logrados = lista.filter((r) => r.desenlace === 'COMPLETADO');
        return {
            variante,
            usuarios: lista.length,
            completados: logrados.length,
            total: estadistica(logrados.map((r) => r.msTotal)),
            proceso: estadistica(logrados.map((r) => r.msProceso ?? 0)),
            sistema: estadistica(logrados.map((r) => r.msSistema)),
        };
    });

    return {
        usuarios: resultados.length,
        completados: completados.length,
        rechazados: resultados.filter((r) => r.desenlace === 'RECHAZADO').length,
        fallos: resultados.filter((r) => r.desenlace === 'FALLO').length,
        intentosFallidos: resultados.reduce((suma, r) => suma + r.intentosFallidos, 0),
        erroresInesperados: mediciones.filter((m) => esError(m) && !m.esperado),
        total: estadistica(completados.map((r) => r.msTotal)),
        proceso: estadistica(completados.map((r) => r.msProceso ?? 0)),
        sistema: estadistica(completados.map((r) => r.msSistema)),
        porPaso,
        accionesCriticas: criticas,
        porVariante,
    };
};

const segundos = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const milisegundos = (ms: number) => `${Math.round(ms)} ms`;
const porcentajeTexto = (valor: number) => `${valor.toFixed(1)} %`;
const tamanoTexto = (bytes: number | null | undefined) => {
    if (bytes === null || bytes === undefined) return '';
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
};

const tabla = (encabezados: string[], filas: (string | number)[][]) =>
    [
        `| ${encabezados.join(' | ')} |`,
        `|${encabezados.map(() => '---').join('|')}|`,
        ...filas.map((fila) => `| ${fila.join(' | ')} |`),
    ].join('\n');

const filaEstadistica = (nombre: string, e: Estadistica) => [
    nombre,
    segundos(e.min),
    segundos(e.p50),
    segundos(e.p95),
    segundos(e.max),
    segundos(e.promedio),
];

export interface DatosReporte {
    titulo: string;
    ambiente: string;
    inicioUtc: string;
    finUtc: string;
    parametros: ParametrosCorrida;
    resumen: Resumen;
    resultados: ResultadoUsuario[];
    /** Cada petición de la corrida, para el flujo por usuario. */
    mediciones: Medicion[];
    /** Lo que el escenario pide revisar después (p. ej. el script SQL de validación). */
    validacion?: string;
}

const seccionCriticas = (criticas: EstadisticaPaso[] | undefined): string => {
    if (!criticas?.length) return '';
    return `
## Acciones críticas

Tiempo de respuesta de los pasos que el escenario considera críticos. "Servidor" es la mediana hasta que llegan los encabezados de la respuesta.

${tabla(
    ['Acción', 'Llamadas', 'Exitosas', 'Errores', '% error', 'Mín.', 'Mediana', 'p90', 'p95', 'Máx.', 'Promedio', 'Servidor (mediana)'],
    criticas.map((p) => [
        p.paso,
        p.cantidad,
        p.exitosas,
        p.fallasInesperadas,
        porcentajeTexto(p.porcentajeError ?? 0),
        milisegundos(p.min),
        milisegundos(p.p50),
        milisegundos(p.p90 ?? p.p95),
        milisegundos(p.p95),
        milisegundos(p.max),
        milisegundos(p.promedio),
        milisegundos(p.esperaP50 ?? p.p50),
    ])
)}
`;
};

/** Las peticiones de cada usuario en orden; las corridas anteriores no traen el orden y quedan como se guardaron. */
export const flujoDeUsuario = (mediciones: Medicion[], usuario: string): Medicion[] =>
    mediciones
        .filter((m) => m.usuario === usuario)
        .map((m, indice) => ({ ...m, orden: m.orden ?? indice + 1 }))
        .sort((a, b) => a.orden - b.orden);

const seccionFlujo = (resultados: ResultadoUsuario[], mediciones: Medicion[]): string => {
    // Las corridas anteriores al flujo por petición no guardaban la ruta.
    if (mediciones.length === 0 || !('ruta' in mediciones[0])) return '';
    const bloques = resultados.map((r) => {
        const filas = flujoDeUsuario(mediciones, r.usuario).map((m) => [
            m.orden,
            segundos(m.desdeInicioMs),
            m.paso,
            `${m.metodo} ${m.ruta}`,
            m.esperado ? `${m.status} (esperado)` : m.status,
            milisegundos(m.msEspera),
            milisegundos(m.ms),
            tamanoTexto(m.bytesEnviados),
            tamanoTexto(m.bytesRecibidos),
        ]);
        return `### ${r.usuario} · ${r.variante} · ${r.desenlace}

${tabla(['#', 'Salió a los', 'Paso', 'Petición', 'Status', 'Servidor', 'Total', 'Enviado', 'Recibido'], filas)}`;
    });
    return `
## Flujo por usuario

Cada petición en el orden en que salió, contada desde que arrancó el usuario. "Servidor" es hasta que llegan los encabezados de la respuesta; "Total", hasta terminar de recibirla. El contenido enviado y obtenido de cada petición se consulta en el detalle de la corrida.

${bloques.join('\n\n')}
`;
};

export const reporteMarkdown = (datos: DatosReporte): string => {
    const { resumen, parametros } = datos;
    const duracionMs = new Date(datos.finUtc).getTime() - new Date(datos.inicioUtc).getTime();
    const opciones = Object.entries(parametros.opciones)
        .map(([clave, valor]) => `${clave}: ${valor}`)
        .join(' · ');
    const validacion = datos.validacion ? `\n## Validación\n\n${datos.validacion}\n` : '';

    return `# ${datos.titulo}

- **Ambiente:** ${datos.ambiente}
- **Inicio (UTC):** ${datos.inicioUtc} · **Fin (UTC):** ${datos.finUtc} · **Duración:** ${segundos(duracionMs)}
- **Usuarios simultáneos:** ${resumen.usuarios} (arranque repartido en ${parametros.rampaSegundos} s)
- **Pausas de persona entre pasos:** ${parametros.pausaMinMs}–${parametros.pausaMaxMs} ms${opciones ? ` · ${opciones}` : ''}

## Resultado

${tabla(
    ['Completados', 'Rechazados por regla', 'Fallaron', 'Intentos fallidos provocados', 'Errores inesperados'],
    [[resumen.completados, resumen.rechazados, resumen.fallos, resumen.intentosFallidos, resumen.erroresInesperados.length]]
)}

## Tiempo del proceso completo (usuarios que completaron)

- **Total:** del login al final, con las pausas de la persona.
- **Proceso:** desde que el escenario marca el inicio del proceso hasta completarlo.
- **Sistema:** solo la suma de lo que tardaron en responder los servicios.

${tabla(
    ['Medida', 'Mín.', 'Mediana', 'p95', 'Máx.', 'Promedio'],
    [filaEstadistica('Total', resumen.total), filaEstadistica('Proceso', resumen.proceso), filaEstadistica('Sistema', resumen.sistema)]
)}

## Por variante

${tabla(
    ['Variante', 'Usuarios', 'Completados', 'Total (mediana)', 'Proceso (mediana)', 'Sistema (mediana)', 'Sistema (máx.)'],
    resumen.porVariante.map((v) => [
        v.variante,
        v.usuarios,
        v.completados,
        segundos(v.total.p50),
        segundos(v.proceso.p50),
        segundos(v.sistema.p50),
        segundos(v.sistema.max),
    ])
)}

${seccionCriticas(resumen.accionesCriticas)}
## Tiempo de respuesta por paso

${tabla(
    ['Paso', 'Llamadas', 'Exitosas', 'Fallas esperadas', 'Fallas inesperadas', 'Mediana', 'p95', 'Máx.'],
    resumen.porPaso.map((p) => [
        p.paso,
        p.cantidad,
        p.exitosas,
        p.fallasEsperadas,
        p.fallasInesperadas,
        milisegundos(p.p50),
        milisegundos(p.p95),
        milisegundos(p.max),
    ])
)}

## Errores inesperados

${
    resumen.erroresInesperados.length === 0
        ? 'Ninguno.'
        : tabla(
              ['Usuario', 'Variante', 'Paso', 'Status', 'Código', 'Mensaje'],
              resumen.erroresInesperados.map((m) => [m.usuario, m.variante, m.paso, m.status, m.codigo ?? '', m.mensaje ?? ''])
          )
}

## Por usuario

${tabla(
    ['Usuario', 'Variante', 'Desenlace', 'Referencia', 'Total', 'Proceso', 'Sistema', 'Detalle'],
    datos.resultados.map((r) => [
        r.usuario,
        r.variante,
        r.desenlace,
        r.referencia ?? '',
        segundos(r.msTotal),
        r.msProceso === null ? '' : segundos(r.msProceso),
        segundos(r.msSistema),
        r.error ?? '',
    ])
)}
${seccionFlujo(datos.resultados, datos.mediciones)}${validacion}`;
};
