/** Mensajes para la persona usuaria (lenguaje institucional: trato de usted, sin tecnicismos). */
export const errorMessages = {
    ERROR_INTERNO: 'Ocurrió un inconveniente al procesar la solicitud. Intente de nuevo más tarde.',
    NO_AUTORIZADO: 'Su sesión no es válida. Ingrese de nuevo para continuar.',
    NO_IMPLEMENTADO: 'El recurso solicitado no está disponible.',
    ESCENARIO_NO_ENCONTRADO: 'El escenario indicado no existe.',
    AMBIENTE_NO_ENCONTRADO: 'El ambiente indicado no está configurado para pruebas.',
    MODULO_SIN_URL: (modulo: string, ambiente: string) =>
        `El ambiente ${ambiente} no tiene configurada la dirección del módulo ${modulo}.`,
    CORRIDA_NO_ENCONTRADA: 'La corrida indicada no existe.',
    CORRIDA_EN_CURSO: 'Ya hay una corrida en curso. Espere a que termine para iniciar otra.',
    SIN_USUARIOS_PRUEBA: (ambiente: string) =>
        `No hay usuarios de prueba para el ambiente ${ambiente}. Registre el archivo de usuarios en la carpeta de datos.`,
    USUARIOS_INSUFICIENTES: (disponibles: number) =>
        `Solo hay ${disponibles} usuarios de prueba disponibles para esta corrida.`,
    REINICIO_NO_DISPONIBLE: (modulo: string) =>
        `El módulo ${modulo} todavía no expone el reinicio de su escenario. Ejecute el script de reinicio indicado en su documentación.`,
    REINICIO_NO_HABILITADO: (modulo: string, motivos: string[]) =>
        `El módulo ${modulo} no permite reiniciar el escenario en este ambiente: ${motivos.join(' ')}`,
    REINICIO_SIN_ROL: (usuario: string) =>
        `El usuario de prueba ${usuario} no tiene ningún rol en el sistema; el reinicio necesita uno para que el módulo lo acepte.`,
    REINICIO_RECHAZADO: (modulo: string, status: number, detalle: string) =>
        `El módulo ${modulo} no aceptó el reinicio (${status}): ${detalle}`,
    ESTADO_NO_DISPONIBLE: (modulo: string) => `El módulo ${modulo} todavía no expone la consulta de su estado.`,
    PERIODO_REINICIO_INVALIDO: 'El cierre del período debe ser posterior a la apertura.',
    ESTADO_NO_OBTENIDO: (modulo: string, status: number, detalle: string) =>
        `No fue posible consultar el estado del módulo ${modulo} (${status}): ${detalle}`,
    VARIANTE_DESCONOCIDA: (variante: string) => `La variante ${variante} no existe en este escenario.`,
} as const;

export const successMessages = {
    SERVICIO_DISPONIBLE: 'Servicio disponible.',
    OPERACION_EXITOSA: 'Operación exitosa.',
    CORRIDA_INICIADA: 'La corrida se inició. Puede seguir su avance en el detalle.',
    ESCENARIO_REINICIADO: 'El escenario se reinició.',
} as const;

export const codigosError = {
    CORRIDA_EN_CURSO: 'CORRIDA_EN_CURSO',
    REINICIO_NO_DISPONIBLE: 'REINICIO_NO_DISPONIBLE',
    REINICIO_NO_HABILITADO: 'REINICIO_NO_HABILITADO',
    REINICIO_RECHAZADO: 'REINICIO_RECHAZADO',
    ESTADO_NO_DISPONIBLE: 'ESTADO_NO_DISPONIBLE',
} as const;
