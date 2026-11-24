import { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Envuelve la acción del controlador: responde con el status indicado y pasa
 * cualquier error a `errorHandlerMiddleware`. La acción valida con Joi y
 * llama al service; no tiene lógica de negocio.
 */
export const controlador =
    (accion: (req: Request) => Promise<unknown>, status = 200): RequestHandler =>
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            res.status(status).json(await accion(req));
        } catch (error) {
            next(error);
        }
    };
