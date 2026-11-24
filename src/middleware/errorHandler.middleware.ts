import { Request, Response, NextFunction } from 'express';

import { errorMessages } from '../utils/constants/messages';
import { ErrorHttp } from '../utils/functions/errorHttp';
import { responsesServicesError } from '../utils/functions/http.utils';

/**
 * Un `ErrorHttp` responde su status. De los demás errores solo se respeta el
 * 4xx que traen Express y body-parser (un JSON mal formado llega con
 * `status: 400`); el resto es 500.
 */
const obtenerStatus = (err: unknown): number => {
    if (err instanceof ErrorHttp) return err.status;
    const status = typeof err === 'object' && err !== null && 'status' in err ? err.status : undefined;
    return typeof status === 'number' && status >= 400 && status < 500 ? status : 500;
};

/** El texto de un 500 puede traer detalles internos; solo se devuelve el de un `ErrorHttp` o de un 4xx. */
const mensajeParaElCliente = (err: unknown, status: number): string => {
    if (!(err instanceof Error)) return errorMessages.ERROR_INTERNO;
    if (err instanceof ErrorHttp || status < 500) return err.message;
    return errorMessages.ERROR_INTERNO;
};

export const errorHandlerMiddleware = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status = obtenerStatus(err);
    // Verbo y ruta sin query; nunca headers ni cuerpo (logs sin PII ni tokens).
    const ruta = `${req.method ?? ''} ${(req.originalUrl ?? '').split('?')[0]}`.trim();
    console.error(`[Petición] ${ruta} respondió ${status}:`, err instanceof Error ? err.message : err);
    if (status >= 500 && err instanceof Error && err.stack) console.error(err.stack);

    const cuerpo = responsesServicesError(mensajeParaElCliente(err, status));
    res.status(status).json(err instanceof ErrorHttp && err.code ? { ...cuerpo, code: err.code } : cuerpo);
};
