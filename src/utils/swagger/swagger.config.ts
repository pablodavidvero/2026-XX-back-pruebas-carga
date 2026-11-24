import { config, verifyEnvironment } from '../constants/config/config';

import swaggerJSDoc from 'swagger-jsdoc';
import { saveJSON } from './swagger.util';

verifyEnvironment();

const name = config.projectName;

// Inicio - Configuraciones pertinentes a SwaggerJSDoc
const swaggerDefinition: swaggerJSDoc.SwaggerDefinition = {
    info: {
        // Información de API (requerida)
        title: `API - ${name}`, // Título (requerido)
        version: '1.0.0', // Versión (requerida)
        description: `Documentación de API ${name}`, // Descripción (Opcional)
    },
    host: config.showLocalPort == 1
    ? config.host +':'+ config.port
    : config.host,
    basePath: config.basePath, // Base path (Opcional)
    schemes: config.showLocalPort == 1
        ? ["http","https"]
        : ["https","http"],
};

// Opciones de Swagger
const options: swaggerJSDoc.Options = {
    // Importando swaggerDefinitions
    swaggerDefinition,
    // Path de los lugares donde serán documentadas las API (routes)
    // Tenga en cuenta que esta ruta es relativa al directorio actual desde el que se ejecuta Node.js, no la aplicación en sí.
    apis: [
        './src/routes/**/*.ts',
        './src/utils/swagger/definitions/*.definitions.yaml',
        './src/utils/swagger/parameters/*.parameters.yaml',
    ],
};

// Inicializar swagger-jsdoc -> Devuelve especificaciones de swagger validadas en formato json
const swaggerSpec = swaggerJSDoc(options);

// Fin - Configuraciones pertinentes a SwaggerJSDoc
export function init() {
    saveJSON(JSON.stringify(swaggerSpec));
}
