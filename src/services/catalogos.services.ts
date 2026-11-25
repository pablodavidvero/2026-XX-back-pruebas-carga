import { ESCENARIOS } from '../escenarios';
import { mezclaPorDefecto } from '../escenarios/tipos';
import { leerUsuariosPrueba } from '../repositories/corridas.repository';
import { config } from '../utils/constants/config/config';

/*
 * Lo que el frontend necesita para armar una corrida: los escenarios con sus
 * variantes y opciones, y los ambientes con los módulos que tienen
 * configurados. Nunca salen claves.
 */

export const listarEscenarios = () =>
    ESCENARIOS.map((escenario) => ({
        id: escenario.id,
        nombre: escenario.nombre,
        descripcion: escenario.descripcion,
        modulo: escenario.modulo,
        variantes: escenario.variantes,
        opciones: escenario.opciones,
        mezclaPorDefecto: mezclaPorDefecto(escenario),
        validacion: escenario.validacion ?? null,
        reinicioDisponible: typeof escenario.reiniciar === 'function',
        reinicioManual: escenario.reinicioManual ?? null,
        estadoDisponible: typeof escenario.consultarEstado === 'function',
        /** Ambientes donde este escenario puede correr: tienen la URL de su módulo. */
        ambientes: config.ambientes.filter((ambiente) => ambiente.urlsModulos[escenario.modulo.id]).map((ambiente) => ambiente.id),
    }));

export const listarAmbientes = () =>
    config.ambientes.map((ambiente) => ({
        id: ambiente.id,
        nombre: ambiente.nombre,
        urlOauth: ambiente.urlOauth,
        modulos: Object.entries(ambiente.urlsModulos).map(([id, url]) => ({ id, url })),
        /** Cuentas de prueba del SSO registradas para el ambiente: el máximo de usuarios de una corrida. */
        usuariosPrueba: leerUsuariosPrueba(ambiente.id).length,
    }));
