import { iniciarSesion } from '../../motor/sso';
import type { UsuarioPrueba } from '../../motor/tipos';
import type { Ambiente } from '../../utils/constants/config/config';
import { codigosError, errorMessages } from '../../utils/constants/messages';
import { ErrorHttp } from '../../utils/functions/errorHttp';
import type { PeriodoReinicio } from '../tipos';

/*
 * Reinicio del escenario por la API del módulo (`/pruebas/reinicio-escenario`
 * de 2026-100-back-retiro-voluntario), que solo existe en local y DE. Se entra
 * al SSO con un usuario de prueba y se manda su rol: el módulo exige uno. Antes
 * de reiniciar se consulta si el ambiente lo permite, para explicar el motivo
 * en lugar de un rechazo seco.
 */

const MODULO = 'Retiro voluntario';
const TIMEOUT_MS = 60_000;

/** Texto exacto que el módulo exige para reiniciar; está en su documentación, no es un secreto. */
export const CONFIRMACION_REINICIO = 'REINICIAR ESCENARIO DE PRUEBAS';

/** Período si no se indica otro: abierta desde hace 5 minutos y por 2 horas. */
export const PERIODO_REINICIO: PeriodoReinicio = { minutosInicio: -5, minutosFin: 120 };

interface RespuestaModulo<T> {
    valid?: boolean;
    msg?: string;
    code?: string;
    data?: T;
}

interface EstadoReinicio {
    habilitado: boolean;
    motivos: string[];
}

interface ResultadoReinicio {
    convocatoria: { anio: number; reabierta: boolean; periodo: { inicio: string; fin: string } };
    solicitudesAnuladas: number;
    personas: string[];
}

const llamar = async <T>(url: string, init: RequestInit): Promise<{ status: number; cuerpo: RespuestaModulo<T> | null }> => {
    const respuesta = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const cuerpo = (await respuesta.json().catch(() => null)) as RespuestaModulo<T> | null;
    return { status: respuesta.status, cuerpo };
};

const rechazo = (status: number, cuerpo: RespuestaModulo<unknown> | null) =>
    new ErrorHttp(502, errorMessages.REINICIO_RECHAZADO(MODULO, status, cuerpo?.msg ?? 'sin detalle'), codigosError.REINICIO_RECHAZADO);

export const reiniciarRetiroVoluntario = async (
    ambiente: Ambiente,
    usuario: UsuarioPrueba,
    periodo: PeriodoReinicio = PERIODO_REINICIO
): Promise<string> => {
    const sesion = await iniciarSesion(ambiente, usuario);
    if (!sesion.rol) throw new ErrorHttp(409, errorMessages.REINICIO_SIN_ROL(usuario.usuario));

    const url = `${ambiente.urlsModulos.RETIRO_VOLUNTARIO}/retiro-voluntario/pruebas/reinicio-escenario`;
    const headers = {
        Authorization: `Bearer ${sesion.accessToken}`,
        cui: sesion.cui,
        system: ambiente.oauthSystem,
        rol: sesion.rol,
        'Content-Type': 'application/json',
    };

    const estado = await llamar<EstadoReinicio>(url, { headers });
    if (estado.status !== 200 || !estado.cuerpo?.data) throw rechazo(estado.status, estado.cuerpo);
    if (!estado.cuerpo.data.habilitado) {
        throw new ErrorHttp(409, errorMessages.REINICIO_NO_HABILITADO(MODULO, estado.cuerpo.data.motivos), codigosError.REINICIO_NO_HABILITADO);
    }

    const reinicio = await llamar<ResultadoReinicio>(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            alcance: 'TODAS',
            minutosInicio: periodo.minutosInicio,
            minutosFin: periodo.minutosFin,
            confirmacion: CONFIRMACION_REINICIO,
        }),
    });
    if (reinicio.status !== 200 || !reinicio.cuerpo?.data) throw rechazo(reinicio.status, reinicio.cuerpo);

    const { convocatoria, solicitudesAnuladas, personas } = reinicio.cuerpo.data;
    return (
        `Convocatoria ${convocatoria.anio}${convocatoria.reabierta ? ' reabierta' : ''}: ` +
        `${solicitudesAnuladas} solicitudes anuladas de ${personas.length} personas; ` +
        `registro abierto de ${convocatoria.periodo.inicio.replace('T', ' ')} a ${convocatoria.periodo.fin.replace('T', ' ')}.`
    );
};
