import request from 'supertest';

import app from './app';
import { config } from './utils/constants/config/config';

jest.mock('2020-71_mp_biblioteca-morpheus-utilidades');
jest.mock('./utils/swagger/swagger.util', () => ({ getSwaggerDocument: () => ({ swagger: '2.0', paths: {} }) }));

describe('app', () => {
    it('la raíz y /health responden sin token', async () => {
        const respuesta = await request(app).get(`${config.basePath}/health`);
        expect(respuesta.status).toBe(200);
        expect(respuesta.body.valid).toBe(true);
    });

    it('una ruta protegida sin identidad del OAuth responde 401', async () => {
        const respuesta = await request(app).get(`${config.basePath}/escenarios`);
        expect(respuesta.status).toBe(401);
        expect(respuesta.body.valid).toBe(false);
    });

    it('una ruta desconocida bajo el módulo responde 501', async () => {
        const respuesta = await request(app).get(`${config.basePath}/no-existe`);
        expect(respuesta.status).toBe(501);
    });

    it('un JSON mal formado responde 400 con mensaje', async () => {
        const respuesta = await request(app).post(`${config.basePath}/corridas`).set('Content-Type', 'application/json').send('{');
        expect(respuesta.status).toBe(400);
        expect(respuesta.body.valid).toBe(false);
    });
});
