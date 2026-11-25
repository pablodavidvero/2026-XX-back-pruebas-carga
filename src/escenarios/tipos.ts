import type { SesionUsuario } from '../motor/sesionUsuario';
import type { PesoVariante, UsuarioPrueba } from '../motor/tipos';
import type { Ambiente } from '../utils/constants/config/config';

/*
 * Un escenario es lo que hace una persona en un módulo, con sus variantes de
 * falla. Cada módulo aporta el suyo en src/escenarios/<modulo>/ y lo registra
 * en src/escenarios/index.ts. El motor se encarga del login, las mediciones,
 * la concurrencia y el reporte.
 */

export interface VarianteEscenario {
    id: string;
    nombre: string;
    descripcion: string;
    pesoPorDefecto: number;
}

export interface OpcionEscenario {
    id: string;
    nombre: string;
    descripcion: string;
    tipo: 'numero' | 'texto' | 'booleano';
    porDefecto: string | number | boolean;
    min?: number;
    max?: number;
}

export type Opciones = Record<string, string | number | boolean>;

/** `C` es lo que el escenario prepara una vez por corrida y comparte entre usuarios (p. ej. el PDF que adjuntan). */
export interface Escenario<C = unknown> {
    id: string;
    nombre: string;
    descripcion: string;
    modulo: {
        /** Clave de la URL del módulo en el ambiente (`<ID>_URL_<modulo>` en `.env`): `RETIRO_VOLUNTARIO`. */
        id: string;
        nombre: string;
    };
    variantes: VarianteEscenario[];
    opciones: OpcionEscenario[];
    /**
     * Nombres de los pasos que se reportan aparte como acciones críticas, en el
     * orden en que se muestran (p. ej. login, registro, descarga del comprobante).
     */
    accionesCriticas?: string[];
    /** Qué revisar después de la corrida (script SQL, vista), para el reporte. */
    validacion?: string;
    /** Cómo se deja el módulo listo para repetir la prueba mientras no exponga `reiniciar`. */
    reinicioManual?: string;
    /** Una vez por corrida; `usuario` es el primero de la corrida, por si hay que consultar el módulo. */
    preparar(ambiente: Ambiente, opciones: Opciones, usuario: UsuarioPrueba): Promise<C>;
    ejecutarUsuario(sesion: SesionUsuario, contexto: C): Promise<void>;
    /**
     * Deja el módulo listo para otra corrida, a través de su propia API, entrando
     * al SSO con un usuario de prueba. Devuelve un resumen de lo que hizo.
     */
    reiniciar?(ambiente: Ambiente, usuario: UsuarioPrueba, opciones: OpcionesReinicio): Promise<string>;
    /** Cómo está el módulo ahora mismo (p. ej. si la convocatoria recibe solicitudes), con un usuario de prueba. */
    consultarEstado?(ambiente: Ambiente, usuario: UsuarioPrueba): Promise<EstadoModulo>;
}

/** Cómo reiniciar el módulo. */
export interface OpcionesReinicio {
    /** Con qué período queda, en minutos respecto de ahora (negativo = ya abrió). Se ignoran con `conservarConvocatoria`. */
    minutosInicio: number;
    minutosFin: number;
    /** No tocar la convocatoria (ni período ni estado): solo anular las solicitudes de prueba. */
    conservarConvocatoria: boolean;
}

export type TonoEstado = 'exito' | 'info' | 'alerta' | 'error' | 'neutro';

/** Estado del módulo tal como lo muestra el frontend antes de lanzar una corrida; cada escenario lo arma desde su API. */
export interface EstadoModulo {
    titulo: string;
    situacion: { codigo: string; texto: string; tono: TonoEstado };
    /** El módulo aceptaría ahora el proceso que prueba el escenario. */
    listoParaCorrida: boolean;
    /** Hora del servidor del módulo al responder, en su zona. */
    consultadoEn: string;
    detalles: { etiqueta: string; valor: string }[];
}

/** Mezcla por defecto del escenario, a partir de sus variantes. */
export const mezclaPorDefecto = (escenario: Escenario): PesoVariante[] =>
    escenario.variantes.map(({ id, pesoPorDefecto }) => ({ variante: id, peso: pesoPorDefecto }));

/** Opciones con los valores por defecto del escenario y lo que la corrida indicó encima. */
export const opcionesCompletas = (escenario: Escenario, indicadas: Opciones): Opciones => ({
    ...Object.fromEntries(escenario.opciones.map(({ id, porDefecto }) => [id, porDefecto])),
    ...indicadas,
});
