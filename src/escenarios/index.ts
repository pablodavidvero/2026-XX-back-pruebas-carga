import { registroSolicitudRetiro } from './retiroVoluntario/escenario';
import type { Escenario } from './tipos';

/** Escenarios disponibles. Para agregar un módulo: su carpeta y una línea aquí. */
export const ESCENARIOS: Escenario[] = [registroSolicitudRetiro];

export const buscarEscenario = (id: string): Escenario | undefined => ESCENARIOS.find((escenario) => escenario.id === id);
