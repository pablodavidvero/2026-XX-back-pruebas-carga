import type { Resumen } from '../motor/reporte';
import type { Medicion, ParametrosCorrida, ResultadoUsuario } from '../motor/tipos';

export type EstadoCorrida = 'EN_CURSO' | 'TERMINADA' | 'FALLIDA';

/** Una corrida guardada, con cada medición. */
export interface Corrida {
    id: string;
    estado: EstadoCorrida;
    parametros: ParametrosCorrida;
    /** Nombre del escenario y del ambiente al momento de correr, para mostrarlos sin volver a resolverlos. */
    nombreEscenario: string;
    nombreAmbiente: string;
    /** CUI de quien la lanzó. */
    lanzadaPor: string;
    inicioUtc: string;
    finUtc: string | null;
    avance: { total: number; terminados: number };
    resultados: ResultadoUsuario[];
    mediciones: Medicion[];
    resumen: Resumen | null;
    /** Por qué quedó FALLIDA (la corrida, no un usuario). */
    error: string | null;
}

/** La corrida sin sus mediciones, para la lista. */
export type CorridaResumida = Omit<Corrida, 'mediciones' | 'resultados'>;

export const resumirCorrida = ({ mediciones: _mediciones, resultados: _resultados, ...resto }: Corrida): CorridaResumida => resto;
