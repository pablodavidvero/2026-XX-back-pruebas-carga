import { Router } from 'express';

import {
    ambientesController,
    escenariosController,
    estadoEscenarioController,
    iniciarCorridaController,
    listarCorridasController,
    obtenerCorridaController,
    peticionesUsuarioController,
    reiniciarEscenarioController,
    reporteCorridaController,
} from '../controllers/corridas.controller';

const router = Router();

/**
 * @swagger
 * /escenarios:
 *   get:
 *     summary: Escenarios disponibles
 *     description: Cada escenario con sus variantes, opciones, mezcla por defecto y los ambientes donde puede correr.
 *     tags: [CATALOGOS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *     responses:
 *       200: { description: Escenarios }
 *       401: { description: Token inválido }
 */
router.get('/escenarios', escenariosController);

/**
 * @swagger
 * /escenarios/{id}/reinicio:
 *   post:
 *     summary: Reinicia el escenario en un ambiente
 *     description: >
 *       Deja el módulo listo para otra corrida a través de la API que el propio módulo expone.
 *       El período con que queda va en minutos respecto de ahora (negativo = ya abrió); con
 *       `conservarConvocatoria` no se toca la convocatoria y solo se anulan las solicitudes de prueba.
 *       Mientras el módulo no la exponga responde 501 con el procedimiento manual.
 *     tags: [ESCENARIOS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *       - in: body
 *         name: body
 *         required: true
 *         schema:
 *           type: object
 *           required: [ambiente]
 *           properties:
 *             ambiente: { type: string, example: DE }
 *             minutosInicio: { type: integer, default: -5 }
 *             minutosFin: { type: integer, default: 120 }
 *             conservarConvocatoria: { type: boolean, default: false }
 *     responses:
 *       200: { description: Escenario reiniciado }
 *       400: { description: Cierre anterior a la apertura }
 *       404: { description: Escenario o ambiente no encontrado }
 *       501: { description: El módulo no expone el reinicio }
 */
router.post('/escenarios/:id/reinicio', reiniciarEscenarioController);

/**
 * @swagger
 * /escenarios/{id}/estado:
 *   get:
 *     summary: Estado actual del módulo del escenario en un ambiente
 *     description: >
 *       Lo que el propio módulo informa de su estado (p. ej. si la convocatoria recibe solicitudes, su
 *       período y la hora de su servidor), consultado con el primer usuario de prueba del ambiente.
 *       Sirve para saber si hace falta reiniciar antes de lanzar la corrida.
 *     tags: [ESCENARIOS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *       - in: query
 *         name: ambiente
 *         required: true
 *         type: string
 *     responses:
 *       200: { description: "{ estado: { titulo, situacion, listoParaCorrida, consultadoEn, detalles } }" }
 *       404: { description: Escenario o ambiente no encontrado }
 *       501: { description: El módulo no expone la consulta de su estado }
 *       502: { description: El módulo no respondió el estado }
 */
router.get('/escenarios/:id/estado', estadoEscenarioController);

/**
 * @swagger
 * /ambientes:
 *   get:
 *     summary: Ambientes configurados para pruebas
 *     description: Solo local, DE y ST; nunca producción. No incluye claves.
 *     tags: [CATALOGOS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *     responses:
 *       200: { description: Ambientes }
 */
router.get('/ambientes', ambientesController);

/**
 * @swagger
 * /corridas:
 *   get:
 *     summary: Corridas guardadas
 *     description: La más reciente primero, sin sus mediciones. `enCurso` trae el id de la que está corriendo.
 *     tags: [CORRIDAS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *     responses:
 *       200: { description: Corridas }
 *   post:
 *     summary: Inicia una corrida
 *     description: >
 *       Valida el escenario, el ambiente y los usuarios de prueba, guarda la corrida EN_CURSO y
 *       la ejecuta en segundo plano. Una corrida a la vez.
 *     tags: [CORRIDAS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *       - in: body
 *         name: body
 *         required: true
 *         schema:
 *           type: object
 *           required: [escenario, ambiente]
 *           properties:
 *             escenario: { type: string, example: retiro-voluntario-registro }
 *             ambiente: { type: string, example: DE }
 *             cantidadUsuarios: { type: integer, description: Por defecto todos los usuarios de prueba del ambiente }
 *             mezcla:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   variante: { type: string }
 *                   peso: { type: integer }
 *             rampaSegundos: { type: integer, default: 0 }
 *             pausaMinMs: { type: integer, default: 2000 }
 *             pausaMaxMs: { type: integer, default: 8000 }
 *             opciones: { type: object, description: Opciones propias del escenario }
 *     responses:
 *       201: { description: Corrida iniciada }
 *       400: { description: Datos inválidos }
 *       409: { description: Ya hay una corrida en curso o faltan usuarios de prueba }
 */
router.get('/corridas', listarCorridasController);
router.post('/corridas', iniciarCorridaController);

/**
 * @swagger
 * /corridas/{id}:
 *   get:
 *     summary: Detalle de una corrida
 *     description: Con su avance, resultados por usuario, mediciones y resumen cuando terminó.
 *     tags: [CORRIDAS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *     responses:
 *       200: { description: "Corrida con sus resultados y su resumen, sin las peticiones (se piden por usuario)" }
 *       404: { description: Corrida no encontrada }
 */
router.get('/corridas/:id', obtenerCorridaController);

/**
 * @swagger
 * /corridas/{id}/usuarios/{usuario}/peticiones:
 *   get:
 *     summary: Flujo de peticiones de un usuario de la corrida
 *     description: >
 *       Cada petición del usuario en el orden en que salió, con su momento, verbo HTTP y ruta, status,
 *       lo que tardó el servidor en contestar y en entregar la respuesta, los bytes enviados y
 *       recibidos, y lo enviado y obtenido resumido y sin datos sensibles.
 *     tags: [CORRIDAS]
 *     security: [{ Bearer: [] }]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *       - in: path
 *         name: usuario
 *         required: true
 *         type: string
 *     responses:
 *       200: { description: "{ peticiones }" }
 *       404: { description: La corrida no existe o el usuario no participó en ella }
 */
router.get('/corridas/:id/usuarios/:usuario/peticiones', peticionesUsuarioController);

/**
 * @swagger
 * /corridas/{id}/reporte:
 *   get:
 *     summary: Reporte de la corrida en Markdown
 *     tags: [CORRIDAS]
 *     security: [{ Bearer: [] }]
 *     produces: [text/markdown]
 *     parameters:
 *       - $ref: '#/parameters/authorizationHeader'
 *       - in: path
 *         name: id
 *         required: true
 *         type: string
 *     responses:
 *       200: { description: Reporte }
 *       409: { description: La corrida todavía no terminó }
 */
router.get('/corridas/:id/reporte', reporteCorridaController);

export default router;
