import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

import { config } from '../utils/constants/config/config';
import { getSwaggerDocument } from '../utils/swagger/swagger.util';

const router = Router();

router.use(
    config.routeApiDocs,
    swaggerUi.serve,
    swaggerUi.setup(getSwaggerDocument(), { swaggerOptions: { persistAuthorization: true } })
);

export default router;
