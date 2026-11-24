/**
 * Contrato corporativo de respuesta `{ valid, msg, data }`. `T` es el tipo de
 * `data` (objeto o arreglo).
 */
export interface IApiAstreaResponse<T extends Record<string, any>> {
    valid: true;
    data: T;
    msg: string;
}

export interface IApiAstreaErrorResponse {
    valid: false;
    msg: string;
    /** Distingue casos con el mismo status (p. ej. ROL_NO_ASIGNADO). */
    code?: string;
}

export type IApiAstreaGenericResponse<T extends Record<string, any>> =
    | IApiAstreaResponse<T>
    | IApiAstreaErrorResponse;
