/**
 * Error con status HTTP y, opcionalmente, un código que el frontend usa para
 * distinguir casos con el mismo status (p. ej. `ROL_REQUERIDO` y
 * `ROL_NO_ASIGNADO`, ambos 403). `errorHandlerMiddleware` lo traduce a
 * `{ valid: false, msg, code }`.
 *
 * `causa` es el error original (axios, Sequelize, …) cuando este lo reemplaza:
 * no llega al cliente, pero `errorParaLog` lo registra para saber qué falló.
 */
export class ErrorHttp extends Error {
    constructor(
        public readonly status: number,
        message: string,
        public readonly code?: string,
        public readonly causa?: unknown
    ) {
        super(message);
        this.name = 'ErrorHttp';
    }
}
