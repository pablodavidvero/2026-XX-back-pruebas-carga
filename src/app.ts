import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import requestIp from 'request-ip';

// `config` va antes que la librería institucional: esta lee `process.env` al
// importarse y falla si el `.env` todavía no se cargó.
import { config } from './utils/constants/config/config';
import { loggerController } from '2020-71_mp_biblioteca-morpheus-utilidades';
import apiDocsRoutes from './routes/apiDocs.routes';
import healthRoutes from './routes/health.routes';
import routes from './routes';
import { errorHandlerMiddleware } from './middleware/errorHandler.middleware';
import { noImplementadoMiddleware } from './middleware/noImplementado.middleware';

loggerController.checkAttributeValues(config);

const esDevelopment = config.nodeEnv === 'development';
const app = express();

const corsOptions: cors.CorsOptions = {
    origin: config.allowOrigin,
    methods: config.allowMethods,
    allowedHeaders: [...new Set([
        ...config.allowHeaders.split(','),
        'Authorization', 'Content-Type', 'system', 'cui',
    ].map((header) => header.trim().toLowerCase()).filter(Boolean))],
    exposedHeaders: config.allowExpose,
    optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
// En local, HSTS y upgrade-insecure-requests mandan el navegador a https y
// Swagger queda sin respuesta: este puerto no tiene TLS.
app.use(
    helmet({
        strictTransportSecurity: !esDevelopment,
        contentSecurityPolicy: esDevelopment ? false : undefined,
    })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));
app.use(requestIp.mw());
app.use(loggerController.requestLog);

// Públicas.
app.use(config.basePath, healthRoutes);
app.use(config.basePath, apiDocsRoutes);

// Protegidas: el router aplica OAuth y contexto en la capa de rutas.
app.use(config.basePath, routes);

app.use(config.basePath, noImplementadoMiddleware);

app.use(errorHandlerMiddleware);

export default app;
