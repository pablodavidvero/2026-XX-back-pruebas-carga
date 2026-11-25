import { Request, Response } from 'express';
import Joi from 'joi';

import { listarAmbientes, listarEscenarios } from '../services/catalogos.services';
import {
    estadoEscenario,
    idCorridaEnCurso,
    iniciarCorrida,
    listarCorridasResumidas,
    obtenerCorridaSinPeticiones,
    peticionesDeUsuario,
    reiniciarEscenario,
    reporteDeCorrida,
} from '../services/corridas.services';
import { errorMessages, successMessages } from '../utils/constants/messages';
import { ErrorHttp } from '../utils/functions/errorHttp';
import { getJoiErrorMessage, responsesServicesSuccess } from '../utils/functions/http.utils';
import * as validaciones from '../validations/corridas.validation';
import { controlador } from './controlador';

/** Valida con Joi y devuelve el valor limpio; un dato inválido es 400. */
const validar = <T>(esquema: Joi.ObjectSchema<T>, datos: unknown): T => {
    const { error, value } = esquema.validate(datos, { abortEarly: false, stripUnknown: true });
    if (error) throw new ErrorHttp(400, getJoiErrorMessage(error));
    return value;
};

export const escenariosController = controlador(async () => responsesServicesSuccess({ escenarios: listarEscenarios() }));

export const ambientesController = controlador(async () => responsesServicesSuccess({ ambientes: listarAmbientes() }));

export const listarCorridasController = controlador(async () =>
    responsesServicesSuccess({ corridas: listarCorridasResumidas(), enCurso: idCorridaEnCurso() })
);

export const iniciarCorridaController = controlador(async (req: Request) => {
    const entrada = validar(validaciones.iniciarCorrida, req.body);
    const { corrida } = iniciarCorrida(entrada, req.contexto.cui);
    return responsesServicesSuccess({ corrida }, successMessages.CORRIDA_INICIADA);
}, 201);

export const obtenerCorridaController = controlador(async (req: Request) => {
    const { id } = validar(validaciones.idCorrida, req.params);
    return responsesServicesSuccess({ corrida: obtenerCorridaSinPeticiones(id) });
});

export const peticionesUsuarioController = controlador(async (req: Request) => {
    const { id, usuario } = validar(validaciones.peticionesUsuario, req.params);
    return responsesServicesSuccess({ peticiones: peticionesDeUsuario(id, usuario) });
});

/** El reporte sale como texto Markdown, no en el sobre JSON. */
export const reporteCorridaController = async (req: Request, res: Response, next: (error: unknown) => void) => {
    try {
        const { id } = validar(validaciones.idCorrida, req.params);
        res.type('text/markdown; charset=utf-8').send(reporteDeCorrida(id));
    } catch (error) {
        next(error);
    }
};

export const reiniciarEscenarioController = controlador(async (req: Request) => {
    const { id, ambiente, ...opciones } = validar(validaciones.reiniciarEscenario, { ...req.params, ...req.body });
    if (!opciones.conservarConvocatoria && opciones.minutosFin <= opciones.minutosInicio) {
        throw new ErrorHttp(400, errorMessages.PERIODO_REINICIO_INVALIDO);
    }
    const resumen = await reiniciarEscenario(id, ambiente, opciones);
    return responsesServicesSuccess({ resumen }, `${successMessages.ESCENARIO_REINICIADO} ${resumen}`);
});

export const estadoEscenarioController = controlador(async (req: Request) => {
    const { id, ambiente } = validar(validaciones.estadoEscenario, { ...req.params, ...req.query });
    return responsesServicesSuccess({ estado: await estadoEscenario(id, ambiente) });
});
