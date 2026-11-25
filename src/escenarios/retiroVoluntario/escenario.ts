import type { Ambiente } from '../../utils/constants/config/config';
import type { Escenario, Opciones } from '../tipos';
import { PASO_LOGIN } from '../../motor/sesionUsuario';
import { ContextoRetiro, ejecutarSolicitante, generarPdf, PASO, VARIANTES_RETIRO } from './flujo';
import type { UsuarioPrueba } from '../../motor/tipos';
import { consultarEstadoRetiroVoluntario, obtenerEstadoConvocatoria, periodoLocal } from './estado';
import { reiniciarRetiroVoluntario } from './reinicio';

/*
 * Retiro voluntario (2026-100-back-retiro-voluntario): varias personas
 * registran su solicitud a la vez en la convocatoria En proceso; algunas
 * fallan primero y luego lo hacen bien. Cada persona registra una sola vez por
 * convocatoria: para repetir la corrida hay que reiniciar el escenario.
 */

const OPCION_TAMANO_PDF = 'tamanoPdfKb';
const OPCION_ESPERA_MAXIMA = 'esperaMaximaMinutos';

export const registroSolicitudRetiro: Escenario<ContextoRetiro> = {
    id: 'retiro-voluntario-registro',
    nombre: 'Registro de solicitudes de Retiro voluntario',
    descripcion:
        'Cada usuario de prueba entra al SSO, abre la convocatoria vigente, adjunta sus documentos, registra la solicitud ' +
        'y descarga el formulario de su solicitud. Según su variante, falla primero en la pantalla o en el backend y después completa el registro.',
    modulo: { id: 'RETIRO_VOLUNTARIO', nombre: 'Retiro voluntario' },
    variantes: VARIANTES_RETIRO,
    opciones: [
        {
            id: OPCION_TAMANO_PDF,
            nombre: 'Tamaño del PDF por documento (KB)',
            descripcion: 'Se genera un PDF válido de este tamaño para cada documento. El máximo que admite el módulo es 5120.',
            tipo: 'numero',
            porDefecto: 300,
            min: 2,
            max: 5120,
        },
        {
            id: OPCION_ESPERA_MAXIMA,
            nombre: 'Espera máxima a la apertura o al cierre (minutos)',
            descripcion:
                'Las variantes "Antes de la apertura" y "Después del cierre" esperan a ese momento del período. ' +
                'Si falta más que esto, el usuario termina en fallo con el aviso de reiniciar con un período más corto.',
            tipo: 'numero',
            porDefecto: 15,
            min: 1,
            max: 180,
        },
    ],
    accionesCriticas: [PASO_LOGIN, PASO.CONVOCATORIA, PASO.REQUISITOS, PASO.REGISTRO, PASO.REGISTRO_DOBLE, PASO.FORMULARIO_PDF],
    validacion:
        'Correr `scripts/validar_prueba_carga_retiro_voluntario.sql` de 2026-100-back-retiro-voluntario con `@desde_utc` igual al inicio de la corrida: ' +
        'cuadra solicitudes, correlativos, bitácora técnica y el tiempo que midió el servidor (VW_SIA_RV_TIEMPO_REGISTRO).',
    reinicioManual:
        'Si el módulo no permite el reinicio por API en el ambiente, ejecutar ' +
        '`scripts/reiniciar_escenario_pruebas_retiro_voluntario.sql` de 2026-100-back-retiro-voluntario con ' +
        '@todas_las_personas = 1, @minutos_inicio = -5 y @confirmar = 1.',

    /** Además del PDF, pregunta al módulo cuándo abre y cierra el registro: las variantes de período esperan a ese momento. */
    async preparar(ambiente: Ambiente, opciones: Opciones, usuario: UsuarioPrueba): Promise<ContextoRetiro> {
        const urlModulo = ambiente.urlsModulos[this.modulo.id];
        const tamanoKb = Number(opciones[OPCION_TAMANO_PDF]) || 300;
        const esperaMaximaMinutos = Number(opciones[OPCION_ESPERA_MAXIMA]) || 15;
        const estado = await obtenerEstadoConvocatoria(ambiente, usuario);
        return {
            urlBase: `${urlModulo}/retiro-voluntario/solicitante`,
            pdf: generarPdf(tamanoKb),
            periodo: periodoLocal(estado),
            esperaMaximaMs: esperaMaximaMinutos * 60_000,
        };
    },

    ejecutarUsuario: ejecutarSolicitante,

    /** `POST /pruebas/reinicio-escenario` del módulo, que solo existe en local y DE. */
    reiniciar: reiniciarRetiroVoluntario,

    /** `GET /solicitante/estado-convocatoria` del módulo: si la convocatoria recibe solicitudes ahora. */
    consultarEstado: consultarEstadoRetiroVoluntario,
};
