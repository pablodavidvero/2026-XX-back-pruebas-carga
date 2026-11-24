import { Router } from 'express';
import { oauthController } from '2020-71_mp_biblioteca-morpheus-utilidades';

import { contextoMiddleware } from '../middleware/contexto.middleware';
import corridasRoutes from './corridas.routes';

/** Rutas protegidas: OAuth y contexto en la capa de rutas. */
const router = Router();

// Por prefijo, para que una ruta desconocida llegue al 501 y no a un 401.
router.use(['/escenarios', '/ambientes', '/corridas'], oauthController.verify, contextoMiddleware);
router.use(corridasRoutes);

export default router;
