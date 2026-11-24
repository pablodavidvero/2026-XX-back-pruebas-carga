import { iniciarSesion } from '../../motor/sso';
import type { UsuarioPrueba } from '../../motor/tipos';
import type { Ambiente } from '../../utils/constants/config/config';
import { errorMessages } from '../../utils/constants/messages';
import { ErrorHttp } from '../../utils/functions/errorHttp';
import type { EstadoModulo, TonoEstado } from '../tipos';

/*
 * Estado de la convocatoria según el propio módulo
 * (`GET /solicitante/estado-convocatoria` de 2026-100-back-retiro-voluntario):
 * si recibe solicitudes, su período, la hora del servidor y los requisitos.
 * Sirve para saber, antes de lanzar la corrida, si hace falta reiniciar.
 */

const MODULO = 'Retiro voluntario';
const TIMEOUT_MS = 30_000;

interface TiempoRestante {
    texto: string;
    alcanzado: boolean;
}

interface Periodo {
    periodo: string;
    tiempoParaInicio: TiempoRestante;
    tiempoParaFin: TiempoRestante;
}

/** Lo que se usa de la respuesta del módulo. */
export interface EstadoConvocatoria {
    ahoraServidor: string;
    situacion: 'SIN_CONVOCATORIA' | 'POR_INICIAR' | 'RECIBIENDO' | 'CERRADA';
    recibeSolicitudes: boolean;
    convocatoria: (Periodo & { anio: number; nombre: string; estado: string }) | null;
    requisitos: {
        edadMinima: number;
        antiguedadMinima: number;
        renglones: string[];
        documentos: { nombre: string; obligatorio: boolean }[];
    } | null;
    proximaHabilitacion: (Periodo & { anio: number; nombre: string }) | null;
}

const SITUACIONES: Record<EstadoConvocatoria['situacion'], { texto: string; tono: TonoEstado }> = {
    SIN_CONVOCATORIA: { texto: 'Sin convocatoria', tono: 'error' },
    POR_INICIAR: { texto: 'Por iniciar', tono: 'info' },
    RECIBIENDO: { texto: 'Recibiendo solicitudes', tono: 'exito' },
    CERRADA: { texto: 'Cerrada', tono: 'alerta' },
};

const NOMBRE_ESTADO: Record<string, string> = {
    PROGRAMADA: 'Programada',
    EN_PROCESO: 'En proceso',
    FINALIZADA: 'Finalizada',
    ANULADA: 'Anulada',
};

/** Arma el estado genérico que muestra el frontend a partir de la respuesta del módulo. */
export const aEstadoModulo = (estado: EstadoConvocatoria): EstadoModulo => {
    const situacion = SITUACIONES[estado.situacion] ?? { texto: estado.situacion, tono: 'neutro' };
    const detalles: EstadoModulo['detalles'] = [];
    const { convocatoria, requisitos, proximaHabilitacion } = estado;

    if (convocatoria) {
        detalles.push(
            { etiqueta: 'Convocatoria', valor: `${convocatoria.nombre} (${NOMBRE_ESTADO[convocatoria.estado] ?? convocatoria.estado})` },
            { etiqueta: 'Período de registro', valor: convocatoria.periodo },
            {
                etiqueta: convocatoria.tiempoParaInicio.alcanzado ? 'Abrió hace' : 'Abre en',
                valor: convocatoria.tiempoParaInicio.texto.replace(/^-/, ''),
            },
            {
                etiqueta: convocatoria.tiempoParaFin.alcanzado ? 'Cerró hace' : 'Cierra en',
                valor: convocatoria.tiempoParaFin.texto.replace(/^-/, ''),
            }
        );
    }
    if (requisitos) {
        const obligatorios = requisitos.documentos.filter((documento) => documento.obligatorio).length;
        detalles.push({
            etiqueta: 'Requisitos',
            valor:
                `Edad mínima ${requisitos.edadMinima} años, antigüedad mínima ${requisitos.antiguedadMinima} años, ` +
                `renglones ${requisitos.renglones.join(', ') || 'sin restricción'}; ` +
                `${requisitos.documentos.length} documentos (${obligatorios} obligatorios).`,
        });
    }
    if (proximaHabilitacion) {
        detalles.push({ etiqueta: 'Próxima habilitación', valor: `${proximaHabilitacion.nombre}: ${proximaHabilitacion.periodo}` });
    }
    detalles.push({ etiqueta: 'Hora del servidor', valor: estado.ahoraServidor.replace('T', ' ') });

    return {
        titulo: `Convocatoria de ${MODULO}`,
        situacion: { codigo: estado.situacion, ...situacion },
        listoParaCorrida: estado.recibeSolicitudes,
        consultadoEn: estado.ahoraServidor,
        detalles,
    };
};

export const consultarEstadoRetiroVoluntario = async (ambiente: Ambiente, usuario: UsuarioPrueba): Promise<EstadoModulo> => {
    const sesion = await iniciarSesion(ambiente, usuario);
    const respuesta = await fetch(`${ambiente.urlsModulos.RETIRO_VOLUNTARIO}/retiro-voluntario/solicitante/estado-convocatoria`, {
        headers: { Authorization: `Bearer ${sesion.accessToken}`, cui: sesion.cui, system: ambiente.oauthSystem },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cuerpo = (await respuesta.json().catch(() => null)) as { valid?: boolean; msg?: string; data?: EstadoConvocatoria } | null;
    if (respuesta.status !== 200 || !cuerpo?.data) {
        throw new ErrorHttp(502, errorMessages.ESTADO_NO_OBTENIDO(MODULO, respuesta.status, cuerpo?.msg ?? 'sin detalle'));
    }
    return aEstadoModulo(cuerpo.data);
};
