import { Request, Response } from 'express';

import { errorMessages } from '../utils/constants/messages';
import { responsesServicesError } from '../utils/functions/http.utils';

/** Respuesta de cualquier ruta del módulo que no existe o todavía no está disponible. */
export const noImplementadoMiddleware = (_req: Request, res: Response) => {
    res.status(501).json(responsesServicesError(errorMessages.NO_IMPLEMENTADO));
};
