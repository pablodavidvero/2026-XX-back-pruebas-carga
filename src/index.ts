import app from './app';
import { config } from './utils/constants/config/config';

app.listen(config.port, () => {
    console.log(`Server running on port ${config.port}`);
    const apiDocs = `${config.basePath}${config.routeApiDocs}`.replace(/\/{2,}/g, '/');
    console.log(`API Documentation: http://localhost:${config.port}${apiDocs}`);
    if (config.ambientes.length === 0) {
        console.warn('Sin ambientes configurados (AMBIENTES en .env.development): no se podrán iniciar corridas.');
    }
});
