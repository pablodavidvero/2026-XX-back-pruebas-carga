import type { SesionUsuario } from '../../motor/sesionUsuario';
import type { VarianteEscenario } from '../tipos';
import type { PeriodoLocal } from './estado';

/*
 * Lo que hace una persona en la pantalla de registro del portal
 * (src/main/personal/retiro-voluntario de 2026-3-frontend-servicios-mp), con
 * las mismas llamadas y headers.
 */

/** Nombres de los pasos: así aparecen en el reporte y así los marca el escenario como críticos. */
export const PASO = {
    CONVOCATORIA: 'Convocatoria vigente',
    REQUISITOS: 'Requisitos',
    INGRESO: 'Ingreso al formulario',
    REGISTRO: 'Registro',
    REGISTRO_DOBLE: 'Registro (doble envío)',
    MIS_SOLICITUDES: 'Mis solicitudes',
    FORMULARIO_PDF: 'Descarga del formulario de la solicitud',
} as const;

/** El base64 de un PDF empieza con "JVBER" (`%PDF-`). */
const INICIO_BASE64_PDF = 'JVBER';

export const VARIANTE = {
    DIRECTO: 'DIRECTO',
    FALTAN_DOCUMENTOS: 'FALTAN_DOCUMENTOS',
    ARCHIVO_RECHAZADO: 'ARCHIVO_RECHAZADO',
    RECHAZO_SERVIDOR: 'RECHAZO_SERVIDOR',
    DOBLE_ENVIO: 'DOBLE_ENVIO',
    ANTES_DE_ABRIR: 'ANTES_DE_ABRIR',
    DESPUES_DEL_CIERRE: 'DESPUES_DEL_CIERRE',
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
    {
        id: VARIANTE.ANTES_DE_ABRIR,
        nombre: 'Antes de la apertura',
        descripcion:
            'Entra con el registro todavía cerrado e intenta enviar: el módulo lo rechaza (409). Espera la apertura y registra. ' +
            'Requiere reiniciar con una apertura futura (minutos para la apertura > 0).',
        pesoPorDefecto: 0,
    },
    {
        id: VARIANTE.DESPUES_DEL_CIERRE,
        nombre: 'Después del cierre',
        descripcion:
            'Llena el formulario, espera a que cierre el registro y envía: el módulo lo rechaza (409). ' +
            'Conviene reiniciar con un cierre cercano (pocos minutos para el cierre).',
        pesoPorDefecto: 0,
    },
];

export interface ContextoRetiro {
    /** `.../retiro-voluntario/solicitante` del ambiente. */
    urlBase: string;
    pdf: Buffer;
    /** Apertura y cierre del registro en el reloj local; null si el módulo no tiene convocatoria. */
    periodo: PeriodoLocal | null;
    /** Cuánto se espera, como máximo, a que abra o cierre el registro. */
    esperaMaximaMs: number;
}

/** El servidor decide al segundo; se deja un margen para no llegar un instante antes. */
const MARGEN_PERIODO_MS = 3_000;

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

interface SolicitudRegistrada {
    idSolicitud: number;
    correlativo: string;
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
 * Espera a un momento del período (apertura o cierre). Si falta más que la
 * espera máxima de la corrida no tiene sentido quedarse colgado: se avisa
 * para reiniciar con un período más corto.
 */
const esperarMomento = async (sesion: SesionUsuario, instanteMs: number, esperaMaximaMs: number, que: string) => {
    const faltaMs = instanteMs - Date.now();
    if (faltaMs > esperaMaximaMs) {
        throw new Error(
            `Faltan ${Math.ceil(faltaMs / 60_000)} minutos para ${que} y la espera máxima es de ${Math.round(esperaMaximaMs / 60_000)}; ` +
                'reinicie el escenario con un período más corto o suba la opción de espera máxima.'
        );
    }
    await sesion.esperarHasta(instanteMs);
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

/**
 * Antes de la apertura: con los documentos adjuntos intenta enviar y el módulo lo rechaza
 * (409, CONVOCATORIA_NO_RECIBE). Luego espera a que abra y sigue como
 * cualquier registro. Si al entrar ya estaba abierto, la variante no prueba
 * nada y se dice.
 */
const intentarAntesDeAbrir = async (formulario: Formulario, contexto: ContextoRetiro) => {
    const { sesion, url, idConvocatoria, obligatorios, pdf } = formulario;
    if (!contexto.periodo) throw new Error('El módulo no informó el período de registro; no se puede probar la apertura.');
    if (Date.now() >= contexto.periodo.inicioMs) {
        throw new Error('El registro ya estaba abierto al entrar; reinicie el escenario con minutos para la apertura mayores que cero.');
    }
    await adjuntar(formulario, obligatorios);
    await sesion.pausa();
    const rechazo = await sesion.llamar('Registro antes de la apertura', 'POST', url('/solicitudes'), formularioRegistro(idConvocatoria, obligatorios, pdf), [409]);
    if (rechazo.status !== 409) throw new Error(`El registro antes de la apertura respondió ${rechazo.status}, se esperaba 409.`);
    sesion.resultado.intentosFallidos += 1;
    await esperarMomento(sesion, contexto.periodo.inicioMs + MARGEN_PERIODO_MS, contexto.esperaMaximaMs, 'la apertura del registro');
};

/**
 * Después del cierre: con los documentos adjuntos espera a que cierre el registro y
 * envía; el módulo lo rechaza (409). Ese rechazo es el resultado esperado de
 * la variante, no un error.
 */
const enviarDespuesDelCierre = async (formulario: Formulario, contexto: ContextoRetiro) => {
    const { sesion, url, idConvocatoria, obligatorios, pdf } = formulario;
    if (!contexto.periodo) throw new Error('El módulo no informó el período de registro; no se puede probar el cierre.');
    await adjuntar(formulario, obligatorios);
    await esperarMomento(sesion, contexto.periodo.finMs + MARGEN_PERIODO_MS, contexto.esperaMaximaMs, 'el cierre del registro');
    const rechazo = await sesion.llamar('Registro después del cierre', 'POST', url('/solicitudes'), formularioRegistro(idConvocatoria, obligatorios, pdf), [409]);
    if (rechazo.status !== 409) throw new Error(`El registro después del cierre respondió ${rechazo.status}, se esperaba 409.`);
    sesion.rechazar('El registro cerró y el módulo rechazó el envío, como se esperaba.');
};

export const ejecutarSolicitante = async (sesion: SesionUsuario, contexto: ContextoRetiro): Promise<void> => {
    const { urlBase, pdf } = contexto;
    const url = (ruta: string) => `${urlBase}${ruta}`;
    const antesDeAbrir = sesion.variante === VARIANTE.ANTES_DE_ABRIR;

    // 1. Abre la pantalla: convocatoria y requisitos.
    const convocatoria = await sesion.llamar<Convocatoria>(PASO.CONVOCATORIA, 'GET', url('/convocatoria-vigente'));
    if (!convocatoria.data) throw new Error(`Sin convocatoria vigente: ${convocatoria.mensaje ?? convocatoria.status}`);
    if (convocatoria.data.estado !== 'EN_PROCESO') throw new Error(`La convocatoria está ${convocatoria.data.estado}.`);
    const { idConvocatoria } = convocatoria.data;
    const obligatorios = [...convocatoria.data.documentos]
        .filter((documento) => documento.obligatorio)
        .sort((a, b) => a.orden - b.orden);

    const requisitos = await sesion.llamar<{ cumple: boolean }>(PASO.REQUISITOS, 'GET', url('/requisitos'));
    // Sin requisitos no hay cómo seguir (p. ej. RR. HH. caído, 503): es un fallo, no un rechazo.
    if (!requisitos.data) throw new Error(`Requisitos no disponibles (${requisitos.status}): ${requisitos.mensaje ?? 'sin mensaje'}`);
    await sesion.pausa();

    // 2. Abre el formulario de registro: aquí empieza el tiempo que mide VW_SIA_RV_TIEMPO_REGISTRO.
    //    Con el registro cerrado el módulo puede no anotar el ingreso (409); no es un error de la prueba.
    await sesion.llamar(PASO.INGRESO, 'POST', url('/ingresos-registro'), {}, antesDeAbrir ? [409] : []);
    sesion.marcarInicioProceso();

    if (!requisitos.data.cumple) {
        // El portal no deja seguir; se envía igual para probar que el backend lo rechaza y lo anota.
        await sesion.llamar('Registro sin requisitos', 'POST', url('/solicitudes'), formularioRegistro(idConvocatoria, obligatorios, pdf), [422]);
        sesion.rechazar('No cumple los requisitos de la convocatoria.');
        return;
    }

    // 3. La falla de la variante, y su corrección. Las variantes de período esperan a su momento.
    const formulario: Formulario = { sesion, url, idConvocatoria, obligatorios, pdf };
    if (sesion.variante === VARIANTE.DESPUES_DEL_CIERRE) {
        await enviarDespuesDelCierre(formulario, contexto);
        return;
    }
    if (antesDeAbrir) {
        await intentarAntesDeAbrir(formulario, contexto);
    } else {
        await provocarFalla(formulario, sesion.variante);
    }

    // 4. Revisa, acepta el descargo y envía.
    await sesion.pausa();
    const registro = () => formularioRegistro(idConvocatoria, obligatorios, pdf);
    const envios =
        sesion.variante === VARIANTE.DOBLE_ENVIO
            ? await Promise.all([
                  sesion.llamar<SolicitudRegistrada>(PASO.REGISTRO_DOBLE, 'POST', url('/solicitudes'), registro(), [409]),
                  sesion.llamar<SolicitudRegistrada>(PASO.REGISTRO_DOBLE, 'POST', url('/solicitudes'), registro(), [409]),
              ])
            : [await sesion.llamar<SolicitudRegistrada>(PASO.REGISTRO, 'POST', url('/solicitudes'), registro())];

    const registrada = envios.find((envio) => envio.status === 201);
    if (!registrada) {
        const primero = envios[0];
        throw new Error(`El registro respondió ${primero.status}: ${primero.mensaje ?? 'sin mensaje'}`);
    }
    sesion.completar(registrada.data?.correlativo ?? null);

    // 5. El portal vuelve a la bandeja de sus solicitudes.
    await sesion.llamar(PASO.MIS_SOLICITUDES, 'GET', url('/solicitudes'));

    // 6. La persona descarga el formulario de su solicitud.
    await descargarFormulario(sesion, url, registrada.data);
};

/**
 * El formulario PDF de la solicitud recién registrada. Si no llega, la
 * solicitud quedó registrada pero la persona no puede descargarlo: el usuario
 * termina en fallo con el correlativo, para que se vea qué falló.
 */
const descargarFormulario = async (sesion: SesionUsuario, url: (ruta: string) => string, solicitud: SolicitudRegistrada | null) => {
    const correlativo = solicitud?.correlativo ?? 'sin correlativo';
    if (!solicitud?.idSolicitud) {
        throw new Error(`La solicitud ${correlativo} se registró, pero el módulo no devolvió su identificador para descargar el formulario.`);
    }
    await sesion.pausa();
    const pdf = await sesion.llamar<{ titulo: string; base64: string }>(
        PASO.FORMULARIO_PDF,
        'GET',
        url(`/solicitudes/${solicitud.idSolicitud}/pdf`)
    );
    if (!pdf.data) {
        throw new Error(
            `La solicitud ${correlativo} se registró, pero la descarga del formulario respondió ${pdf.status}: ${pdf.mensaje ?? 'sin mensaje'}`
        );
    }
    if (!pdf.data.base64?.startsWith(INICIO_BASE64_PDF)) {
        throw new Error(`La solicitud ${correlativo} se registró, pero el formulario descargado no es un PDF.`);
    }
};
