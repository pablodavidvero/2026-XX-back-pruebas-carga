import type { SesionUsuario } from '../../motor/sesionUsuario';
import type { VarianteEscenario } from '../tipos';

/*
 * Lo que hace una persona en la pantalla de registro del portal
 * (src/main/personal/retiro-voluntario de 2026-3-frontend-servicios-mp), con
 * las mismas llamadas y headers.
 */

export const VARIANTE = {
    DIRECTO: 'DIRECTO',
    FALTAN_DOCUMENTOS: 'FALTAN_DOCUMENTOS',
    ARCHIVO_RECHAZADO: 'ARCHIVO_RECHAZADO',
    RECHAZO_SERVIDOR: 'RECHAZO_SERVIDOR',
    DOBLE_ENVIO: 'DOBLE_ENVIO',
} as const;

export const VARIANTES_RETIRO: VarianteEscenario[] = [
    { id: VARIANTE.DIRECTO, nombre: 'Directo', descripcion: 'Adjunta todo y registra a la primera.', pesoPorDefecto: 40 },
    {
        id: VARIANTE.FALTAN_DOCUMENTOS,
        nombre: 'Faltan documentos',
        descripcion: 'Intenta enviar sin un documento obligatorio; la pantalla lo detiene. Luego completa.',
        pesoPorDefecto: 20,
    },
    {
        id: VARIANTE.ARCHIVO_RECHAZADO,
        nombre: 'Archivo rechazado',
        descripcion: 'Adjunta una imagen en lugar de un PDF; la pantalla la rechaza. Luego adjunta el correcto.',
        pesoPorDefecto: 15,
    },
    {
        id: VARIANTE.RECHAZO_SERVIDOR,
        nombre: 'Rechazo del servidor',
        descripcion: 'Envía al backend sin un documento obligatorio (400). Luego completa.',
        pesoPorDefecto: 15,
    },
    {
        id: VARIANTE.DOBLE_ENVIO,
        nombre: 'Doble envío',
        descripcion: 'Doble clic: envía el registro completo dos veces a la vez (un 201 y un 409).',
        pesoPorDefecto: 10,
    },
];

export interface ContextoRetiro {
    /** `.../retiro-voluntario/solicitante` del ambiente. */
    urlBase: string;
    pdf: Buffer;
}

interface Documento {
    idDocumento: number;
    nombre: string;
    obligatorio: boolean;
    orden: number;
}

interface Convocatoria {
    idConvocatoria: number;
    estado: string;
    documentos: Documento[];
}

/** PDF mínimo válido (empieza con %PDF-) relleno hasta el tamaño pedido. */
export const generarPdf = (kb: number): Buffer => {
    const inicio = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n';
    const fin = '\n%%EOF\n';
    const relleno = Math.max(0, kb * 1024 - inicio.length - fin.length);
    const lineas = '%' + 'x'.repeat(78) + '\n';
    return Buffer.from(inicio + lineas.repeat(Math.ceil(relleno / lineas.length)).slice(0, relleno) + fin, 'latin1');
};

const formularioRegistro = (idConvocatoria: number, documentos: Documento[], pdf: Buffer): FormData => {
    const datos = new FormData();
    datos.append('datos', JSON.stringify({ idConvocatoria, aceptaDescargo: true }));
    for (const documento of documentos) {
        datos.append(
            `documento_${documento.idDocumento}`,
            new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }),
            `prueba-carga-${documento.idDocumento}.pdf`
        );
    }
    return datos;
};

/** Lo que una persona tiene a mano en el formulario de registro. */
interface Formulario {
    sesion: SesionUsuario;
    url: (ruta: string) => string;
    idConvocatoria: number;
    obligatorios: Documento[];
    pdf: Buffer;
}

const adjuntar = async ({ sesion, url, pdf }: Formulario, documentos: Documento[]) => {
    for (const documento of documentos) {
        await sesion.pausa(0.5);
        await sesion.llamar('Adjuntar documento', 'POST', url('/movimientos-documento'), {
            movimiento: 'ADJUNTAR',
            documento: documento.idDocumento,
            tipoArchivo: 'application/pdf',
            tamanoBytes: pdf.length,
        });
    }
};

/**
 * La falla de la variante y su corrección: al terminar, la persona tiene
 * adjuntos los documentos obligatorios. Sin un documento obligatorio al que
 * faltarle no hay cómo fallar, y se adjunta directo.
 */
const provocarFalla = async (formulario: Formulario, variante: string) => {
    const { sesion, url, idConvocatoria, obligatorios, pdf } = formulario;
    const faltante = obligatorios.at(-1);
    const sinFaltante = obligatorios.slice(0, -1);
    if (!faltante) return;

    if (variante === VARIANTE.FALTAN_DOCUMENTOS) {
        await adjuntar(formulario, sinFaltante);
        await sesion.pausa();
        await sesion.llamar('Intento: faltan documentos', 'POST', url('/intentos-registro'), {
            motivo: 'DOCUMENTOS_FALTANTES',
            documentos: [faltante.idDocumento],
            detalle: 'Adjunte los documentos obligatorios para continuar.',
        });
        sesion.resultado.intentosFallidos += 1;
        await sesion.pausa();
        await adjuntar(formulario, [faltante]);
    } else if (variante === VARIANTE.ARCHIVO_RECHAZADO) {
        await sesion.pausa(0.5);
        await sesion.llamar('Intento: archivo rechazado', 'POST', url('/intentos-registro'), {
            motivo: 'ARCHIVO_RECHAZADO',
            documentos: [faltante.idDocumento],
            detalle: 'El archivo debe ser PDF.',
            tipoArchivo: 'image/jpeg',
            tamanoKb: 850,
        });
        sesion.resultado.intentosFallidos += 1;
        await sesion.pausa();
        await adjuntar(formulario, obligatorios);
    } else if (variante === VARIANTE.RECHAZO_SERVIDOR) {
        await adjuntar(formulario, sinFaltante);
        await sesion.pausa();
        const rechazo = await sesion.llamar('Registro incompleto', 'POST', url('/solicitudes'), formularioRegistro(idConvocatoria, sinFaltante, pdf), [400]);
        if (rechazo.status !== 400) throw new Error(`El registro incompleto respondió ${rechazo.status}, se esperaba 400.`);
        sesion.resultado.intentosFallidos += 1;
        await sesion.pausa();
        await adjuntar(formulario, [faltante]);
    } else {
        await adjuntar(formulario, obligatorios);
    }
};

export const ejecutarSolicitante = async (sesion: SesionUsuario, contexto: ContextoRetiro): Promise<void> => {
    const { urlBase, pdf } = contexto;
    const url = (ruta: string) => `${urlBase}${ruta}`;

    // 1. Abre la pantalla: convocatoria y requisitos.
    const convocatoria = await sesion.llamar<Convocatoria>('Convocatoria vigente', 'GET', url('/convocatoria-vigente'));
    if (!convocatoria.data) throw new Error(`Sin convocatoria vigente: ${convocatoria.mensaje ?? convocatoria.status}`);
    if (convocatoria.data.estado !== 'EN_PROCESO') throw new Error(`La convocatoria está ${convocatoria.data.estado}.`);
    const { idConvocatoria } = convocatoria.data;
    const obligatorios = [...convocatoria.data.documentos]
        .filter((documento) => documento.obligatorio)
        .sort((a, b) => a.orden - b.orden);

    const requisitos = await sesion.llamar<{ cumple: boolean }>('Requisitos', 'GET', url('/requisitos'));
    // Sin requisitos no hay cómo seguir (p. ej. RR. HH. caído, 503): es un fallo, no un rechazo.
    if (!requisitos.data) throw new Error(`Requisitos no disponibles (${requisitos.status}): ${requisitos.mensaje ?? 'sin mensaje'}`);
    await sesion.pausa();

    // 2. Abre el formulario de registro: aquí empieza el tiempo que mide VW_SIA_RV_TIEMPO_REGISTRO.
    await sesion.llamar('Ingreso al formulario', 'POST', url('/ingresos-registro'), {});
    sesion.marcarInicioProceso();

    if (!requisitos.data.cumple) {
        // El portal no deja seguir; se envía igual para probar que el backend lo rechaza y lo anota.
        await sesion.llamar('Registro sin requisitos', 'POST', url('/solicitudes'), formularioRegistro(idConvocatoria, obligatorios, pdf), [422]);
        sesion.rechazar('No cumple los requisitos de la convocatoria.');
        return;
    }

    // 3. La falla de la variante, y su corrección.
    const formulario: Formulario = { sesion, url, idConvocatoria, obligatorios, pdf };
    await provocarFalla(formulario, sesion.variante);

    // 4. Revisa, acepta el descargo y envía.
    await sesion.pausa();
    const registro = () => formularioRegistro(idConvocatoria, obligatorios, pdf);
    const envios =
        sesion.variante === VARIANTE.DOBLE_ENVIO
            ? await Promise.all([
                  sesion.llamar<{ correlativo: string }>('Registro (doble envío)', 'POST', url('/solicitudes'), registro(), [409]),
                  sesion.llamar<{ correlativo: string }>('Registro (doble envío)', 'POST', url('/solicitudes'), registro(), [409]),
              ])
            : [await sesion.llamar<{ correlativo: string }>('Registro', 'POST', url('/solicitudes'), registro())];

    const registrada = envios.find((envio) => envio.status === 201);
    if (!registrada) {
        const primero = envios[0];
        throw new Error(`El registro respondió ${primero.status}: ${primero.mensaje ?? 'sin mensaje'}`);
    }
    sesion.completar(registrada.data?.correlativo ?? null);

    // 5. El portal vuelve a la bandeja de sus solicitudes.
    await sesion.llamar('Mis solicitudes', 'GET', url('/solicitudes'));
};
