import type { Contexto } from '../middleware/contexto.middleware';

declare global {
    namespace Express {
        interface Request {
            contexto: Contexto;
        }
    }
}

export {};
