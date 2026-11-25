import Joi from 'joi';

const identificador = Joi.string().trim().max(100);

export const iniciarCorrida = Joi.object({
    escenario: identificador.required().label('escenario'),
    ambiente: identificador.required().label('ambiente'),
    cantidadUsuarios: Joi.number().integer().min(1).max(500).label('cantidad de usuarios'),
    mezcla: Joi.array()
        .items(
            Joi.object({
                variante: identificador.required().label('variante'),
                peso: Joi.number().integer().min(0).max(100).required().label('peso'),
            })
        )
        .max(20)
        .label('mezcla'),
    rampaSegundos: Joi.number().integer().min(0).max(3600).default(0).label('rampa en segundos'),
    pausaMinMs: Joi.number().integer().min(0).max(600_000).default(2000).label('pausa mínima'),
    pausaMaxMs: Joi.number().integer().min(0).max(600_000).default(8000).label('pausa máxima'),
    opciones: Joi.object().pattern(identificador, Joi.alternatives(Joi.string().max(500), Joi.number(), Joi.boolean())).default({}),
});

export const idCorrida = Joi.object({
    id: Joi.string().trim().pattern(/^[\w-]+$/).max(100).required().label('corrida'),
});

export const peticionesUsuario = idCorrida.keys({
    usuario: Joi.string().trim().max(100).required().label('usuario'),
});

/**
 * El período con que queda el módulo, en minutos respecto de ahora: por defecto abierto desde hace 5 y
 * por 2 horas. Con `conservarConvocatoria` el período se ignora y solo se anulan las solicitudes.
 */
export const reiniciarEscenario = Joi.object({
    id: identificador.required().label('escenario'),
    ambiente: identificador.required().label('ambiente'),
    minutosInicio: Joi.number().integer().min(-60).max(1440).default(-5).label('minutos para la apertura'),
    minutosFin: Joi.number().integer().min(1).max(10080).default(120).label('minutos para el cierre'),
    conservarConvocatoria: Joi.boolean().default(false).label('conservar la convocatoria'),
});

export const estadoEscenario = Joi.object({
    id: identificador.required().label('escenario'),
    ambiente: identificador.required().label('ambiente'),
});
