import { Router } from 'express';

import { config } from '../utils/constants/config/config';
import { successMessages } from '../utils/constants/messages';
import { responsesServicesSuccess } from '../utils/functions/http.utils';

/** Rutas públicas: sin token. */
const router = Router();

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Estado del servicio
 *     description: La raíz del módulo (BASE_PATH) devuelve la misma respuesta.
 *     tags: [HEALTH]
 *     responses:
 *       200:
 *         description: Servicio disponible
 */
router.get(['/', '/health'], (_req, res) => {
    res.status(200).json(responsesServicesSuccess({ proyecto: config.projectName }, successMessages.SERVICIO_DISPONIBLE));
});

export default router;
