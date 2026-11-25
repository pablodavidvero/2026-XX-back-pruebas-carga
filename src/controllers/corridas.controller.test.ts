import express from 'express';
import request from 'supertest';

import { errorHandlerMiddleware } from '../middleware/errorHandler.middleware';
import corridasRoutes from '../routes/corridas.routes';
import * as catalogos from '../services/catalogos.services';
import * as corridas from '../services/corridas.services';
import { ErrorHttp } from '../utils/functions/errorHttp';

jest.mock('2020-71_mp_biblioteca-morpheus-utilidades');
jest.mock('../services/catalogos.services');
jest.mock('../services/corridas.services');

/** La app con la identidad ya resuelta, como la deja `contextoMiddleware`. */
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
    req.contexto = { cui: '999' };
    next();
});
app.use(corridasRoutes);
app.use(errorHandlerMiddleware);

describe('corridas.controller', () => {
    beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));

    it('GET /escenarios y /ambientes devuelven los catálogos', async () => {
        jest.mocked(catalogos.listarEscenarios).mockReturnValue([{ id: 'e' }] as never);
        jest.mocked(catalogos.listarAmbientes).mockReturnValue([{ id: 'DE' }] as never);

        expect((await request(app).get('/escenarios')).body.data.escenarios).toEqual([{ id: 'e' }]);
        expect((await request(app).get('/ambientes')).body.data.ambientes).toEqual([{ id: 'DE' }]);
    });

    it('POST /corridas valida, completa los valores por defecto y responde 201', async () => {
        jest.mocked(corridas.iniciarCorrida).mockReturnValue({ corrida: { id: 'c1' }, terminada: Promise.resolve() } as never);

        const respuesta = await request(app).post('/corridas').send({ escenario: 'e', ambiente: 'DE', mezcla: [{ variante: 'A', peso: 50 }] });

        expect(respuesta.status).toBe(201);
        expect(respuesta.body.data.corrida).toEqual({ id: 'c1' });
        expect(jest.mocked(corridas.iniciarCorrida)).toHaveBeenCalledWith(
            { escenario: 'e', ambiente: 'DE', mezcla: [{ variante: 'A', peso: 50 }], rampaSegundos: 0, pausaMinMs: 2000, pausaMaxMs: 8000, opciones: {} },
            '999'
        );
    });

    it('POST /corridas sin escenario es 400', async () => {
        const respuesta = await request(app).post('/corridas').send({ ambiente: 'DE' });
        expect(respuesta.status).toBe(400);
        expect(corridas.iniciarCorrida).not.toHaveBeenCalled();
    });

    it('GET /corridas lista con la corrida en curso', async () => {
        jest.mocked(corridas.listarCorridasResumidas).mockReturnValue([{ id: 'c1' }] as never);
        jest.mocked(corridas.idCorridaEnCurso).mockReturnValue('c1');
        const respuesta = await request(app).get('/corridas');
        expect(respuesta.body.data).toEqual({ corridas: [{ id: 'c1' }], enCurso: 'c1' });
    });

    it('GET /corridas/:id devuelve la corrida sin peticiones y propaga el 404 del servicio', async () => {
        jest.mocked(corridas.obtenerCorridaSinPeticiones).mockReturnValueOnce({ id: 'c1' } as never).mockImplementationOnce(() => {
            throw new ErrorHttp(404, 'No existe');
        });
        expect((await request(app).get('/corridas/c1')).body.data.corrida).toEqual({ id: 'c1' });
        const noExiste = await request(app).get('/corridas/c2');
        expect(noExiste.status).toBe(404);
        expect(noExiste.body.msg).toBe('No existe');
    });

    it('GET /corridas/:id/usuarios/:usuario/peticiones devuelve el flujo del usuario y valida la corrida', async () => {
        jest.mocked(corridas.peticionesDeUsuario).mockReturnValue([{ paso: 'Registro' }] as never);
        const respuesta = await request(app).get('/corridas/c1/usuarios/1111111111170/peticiones');
        expect(respuesta.status).toBe(200);
        expect(respuesta.body.data).toEqual({ peticiones: [{ paso: 'Registro' }] });
        expect(corridas.peticionesDeUsuario).toHaveBeenCalledWith('c1', '1111111111170');
        expect((await request(app).get('/corridas/c%20x/usuarios/u/peticiones')).status).toBe(400);
    });

    it('GET /corridas/:id/reporte entrega Markdown', async () => {
        jest.mocked(corridas.reporteDeCorrida).mockReturnValue('# Reporte');
        const respuesta = await request(app).get('/corridas/c1/reporte');
        expect(respuesta.status).toBe(200);
        expect(respuesta.headers['content-type']).toContain('text/markdown');
        expect(respuesta.text).toBe('# Reporte');
    });

    it('GET /corridas/:id/reporte con id inválido es 400', async () => {
        const respuesta = await request(app).get('/corridas/..%2Ffuera/reporte');
        expect(respuesta.status).toBe(400);
    });

    it('POST /escenarios/:id/reinicio llama al servicio con el ambiente del cuerpo', async () => {
        jest.mocked(corridas.reiniciarEscenario).mockResolvedValue('Convocatoria 2026: 3 solicitudes anuladas.');
        const respuesta = await request(app).post('/escenarios/e/reinicio').send({ ambiente: 'DE' });
        expect(respuesta.status).toBe(200);
        expect(corridas.reiniciarEscenario).toHaveBeenCalledWith('e', 'DE', { minutosInicio: -5, minutosFin: 120, conservarConvocatoria: false });
        expect((await request(app).post('/escenarios/e/reinicio').send({ ambiente: 'DE', minutosInicio: 3, minutosFin: 10 })).status).toBe(200);
        expect(corridas.reiniciarEscenario).toHaveBeenLastCalledWith('e', 'DE', { minutosInicio: 3, minutosFin: 10, conservarConvocatoria: false });
        expect((await request(app).post('/escenarios/e/reinicio').send({ ambiente: 'DE', minutosInicio: 10, minutosFin: 10 })).status).toBe(400);
        // Al conservar la convocatoria el período no se valida porque no se usa.
        const conservando = { ambiente: 'DE', minutosInicio: 10, minutosFin: 10, conservarConvocatoria: true };
        expect((await request(app).post('/escenarios/e/reinicio').send(conservando)).status).toBe(200);
        expect(corridas.reiniciarEscenario).toHaveBeenLastCalledWith('e', 'DE', { minutosInicio: 10, minutosFin: 10, conservarConvocatoria: true });
    });

    it('GET /escenarios/:id/estado consulta el estado con el ambiente de la consulta y exige el ambiente', async () => {
        const estado = { titulo: 'T', situacion: { codigo: 'OK', texto: 'Listo', tono: 'exito' }, listoParaCorrida: true, consultadoEn: 'x', detalles: [] };
        jest.mocked(corridas.estadoEscenario).mockResolvedValue(estado as never);
        const respuesta = await request(app).get('/escenarios/e/estado?ambiente=DE');
        expect(respuesta.status).toBe(200);
        expect(respuesta.body.data).toEqual({ estado });
        expect(corridas.estadoEscenario).toHaveBeenCalledWith('e', 'DE');
        expect((await request(app).get('/escenarios/e/estado')).status).toBe(400);
    });

    it('un error inesperado responde 500 sin el detalle interno', async () => {
        jest.mocked(catalogos.listarEscenarios).mockImplementation(() => {
            throw new Error('detalle interno SQL');
        });
        const respuesta = await request(app).get('/escenarios');
        expect(respuesta.status).toBe(500);
        expect(respuesta.body.msg).not.toContain('SQL');
    });
});
