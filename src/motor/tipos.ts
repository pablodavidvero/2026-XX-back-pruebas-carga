/*
 * Tipos comunes del motor: lo que una corrida mide, sin importar el módulo
 * que se esté probando. Cada escenario produce estas mismas estructuras.
 */

export interface UsuarioPrueba {
    usuario: string;
    clave: string;
}

/**
 * Una llamada HTTP de un usuario simulado: en qué orden y momento salió, a
 * dónde, cuánto tardó, cómo respondió y qué se envió y obtuvo (resumido y sin
 * datos sensibles, ver `cuerpos.ts`).
 */
export interface Medicion {
    usuario: string;
    variante: string;
    paso: string;
    /** Posición de la petición en el flujo del usuario, desde 1. */
    orden: number;
    /** Cuándo salió la petición. */
    inicioUtc: string;
    /** Desde que arrancó el usuario (antes del login) hasta que salió la petición. */
    desdeInicioMs: number;
    metodo: string;
    /** Ruta del servicio, sin el host ni la consulta. */
    ruta: string;
    /** 0 cuando la llamada no llegó a responder (red, tiempo agotado). */
    status: number;
    /** De que sale la petición a que termina de llegar la respuesta. */
    ms: number;
    /** Hasta que llegan los encabezados de la respuesta: lo que tardó el servidor en contestar. */
    msEspera: number;
    /** Lo que tardó en llegar el cuerpo de la respuesta después de los encabezados. */
    msRecepcion: number;
    /** Tamaño del cuerpo enviado (en multipart, campos y archivos sin los separadores); null si no aplica. */
    bytesEnviados: number | null;
    /** Tamaño del cuerpo recibido; null si no hubo respuesta. */
    bytesRecibidos: number | null;
    /** El paso debía fallar con ese status: prueba de una regla, no un error. */
    esperado: boolean;
    codigo: string | null;
    mensaje: string | null;
    /** Lo que se envió, resumido y sin datos sensibles. */
    enviado: string | null;
    /** Lo que respondió el servicio, resumido y sin datos sensibles. */
    obtenido: string | null;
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
