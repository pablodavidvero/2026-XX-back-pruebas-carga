import type { Ambiente } from '../../utils/constants/config/config';
import type { Escenario, Opciones } from '../tipos';
import { ContextoRetiro, ejecutarSolicitante, generarPdf, VARIANTES_RETIRO } from './flujo';
import { consultarEstadoRetiroVoluntario } from './estado';
import { reiniciarRetiroVoluntario } from './reinicio';

/*
 * Retiro voluntario (2026-100-back-retiro-voluntario): varias personas
 * registran su solicitud a la vez en la convocatoria En proceso; algunas
 * fallan primero y luego lo hacen bien. Cada persona registra una sola vez por
 * convocatoria: para repetir la corrida hay que reiniciar el escenario.
 */

const OPCION_TAMANO_PDF = 'tamanoPdfKb';

export const registroSolicitudRetiro: Escenario<ContextoRetiro> = {
    id: 'retiro-voluntario-registro',
    nombre: 'Registro de solicitudes de Retiro voluntario',
    descripcion:
        'Cada usuario de prueba entra al SSO, abre la convocatoria vigente, adjunta sus documentos y registra la solicitud. ' +
        'Según su variante, falla primero en la pantalla o en el backend y después completa el registro.',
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
    ],
    validacion:
        'Correr `scripts/validar_prueba_carga_retiro_voluntario.sql` de 2026-100-back-retiro-voluntario con `@desde_utc` igual al inicio de la corrida: ' +
        'cuadra solicitudes, correlativos, bitácora técnica y el tiempo que midió el servidor (VW_SIA_RV_TIEMPO_REGISTRO).',
    reinicioManual:
        'Si el módulo no permite el reinicio por API en el ambiente, ejecutar ' +
        '`scripts/reiniciar_escenario_pruebas_retiro_voluntario.sql` de 2026-100-back-retiro-voluntario con ' +
        '@todas_las_personas = 1, @minutos_inicio = -5 y @confirmar = 1.',

    async preparar(ambiente: Ambiente, opciones: Opciones): Promise<ContextoRetiro> {
        const urlModulo = ambiente.urlsModulos[this.modulo.id];
        const tamanoKb = Number(opciones[OPCION_TAMANO_PDF]) || 300;
        return { urlBase: `${urlModulo}/retiro-voluntario/solicitante`, pdf: generarPdf(tamanoKb) };
    },

    ejecutarUsuario: ejecutarSolicitante,

    /** `POST /pruebas/reinicio-escenario` del módulo, que solo existe en local y DE. */
    reiniciar: reiniciarRetiroVoluntario,

    /** `GET /solicitante/estado-convocatoria` del módulo: si la convocatoria recibe solicitudes ahora. */
    consultarEstado: consultarEstadoRetiroVoluntario,
};
