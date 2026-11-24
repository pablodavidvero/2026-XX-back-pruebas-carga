/*
 * Tipos comunes del motor: lo que una corrida mide, sin importar el módulo
 * que se esté probando. Cada escenario produce estas mismas estructuras.
 */

export interface UsuarioPrueba {
    usuario: string;
    clave: string;
}

/** Una llamada HTTP de un usuario simulado, con lo que tardó y cómo respondió. */
export interface Medicion {
    usuario: string;
    variante: string;
    paso: string;
    /** 0 cuando la llamada no llegó a responder (red, tiempo agotado). */
    status: number;
    ms: number;
    /** El paso debía fallar con ese status: prueba de una regla, no un error. */
    esperado: boolean;
    codigo: string | null;
    mensaje: string | null;
}

/**
 * Cómo terminó un usuario: completó el proceso, el sistema lo rechazó por una
 * regla de negocio (p. ej. no cumple requisitos) o algo falló.
 */
export type Desenlace = 'COMPLETADO' | 'RECHAZADO' | 'FALLO';

export interface ResultadoUsuario {
    usuario: string;
    variante: string;
    cui: string;
    desenlace: Desenlace;
    /** Lo que el módulo entregó al completar: un correlativo, un número de solicitud. */
    referencia: string | null;
    /** Del login al final, con las pausas de la persona. */
    msTotal: number;
    /** Del inicio del proceso (lo marca el escenario) a completarlo; null si no se completó. */
    msProceso: number | null;
    /** Suma de lo que tardó el sistema en responder. */
    msSistema: number;
    /** Suma de las pausas de la persona. */
    msPausas: number;
    /** Intentos que no dejaron completar antes de lograrlo. */
    intentosFallidos: number;
    error: string | null;
}

/** Proporción de cada variante dentro de la corrida. */
export interface PesoVariante {
    variante: string;
    peso: number;
}

/** Lo que se decide al lanzar una corrida. */
export interface ParametrosCorrida {
    escenario: string;
    ambiente: string;
    /** Cuántos usuarios de prueba usar; por defecto todos los disponibles. */
    cantidadUsuarios?: number;
    mezcla: PesoVariante[];
    /** Segundos en que se reparten los arranques; 0 = todos a la vez. */
    rampaSegundos: number;
    /** Pausa de "persona" entre pasos, en milisegundos. */
    pausaMinMs: number;
    pausaMaxMs: number;
    /** Opciones propias del escenario (p. ej. tamaño del PDF). */
    opciones: Record<string, string | number | boolean>;
}
