import { NextFunction, Request, Response } from 'express';

import { errorMessages } from '../utils/constants/messages';
import { ErrorHttp } from '../utils/functions/errorHttp';

/** Respuesta de `/user/validate` que `oauthController.verify` deja en `res.locals.token`. */
interface RespuestaOauthValidate {
    id?: string;
    rol?: string;
    rol_name?: string;
}

/** Quién usa la herramienta, para dejar constancia de quién lanzó cada corrida. */
export interface Contexto {
    cui: string;
}

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '');

/**
 * Arma `req.contexto` después de `oauthController.verify`. El CUI es el `id`
 * que devuelve el OAuth, nunca el header `cui`.
 */
export const contextoMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const validacion = res.locals.token as RespuestaOauthValidate | undefined;
    const cui = texto(validacion?.id);
    if (!cui) {
        next(new ErrorHttp(401, errorMessages.NO_AUTORIZADO));
        return;
    }
    req.contexto = { cui };
    next();
};
