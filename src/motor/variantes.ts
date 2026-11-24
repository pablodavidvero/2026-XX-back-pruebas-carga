import type { PesoVariante } from './tipos';

/**
 * Variante de cada usuario según los pesos de la mezcla, en el orden de la
 * mezcla: con 20 usuarios y DIRECTO:40, los primeros 8 son DIRECTO, y así en
 * adelante. Lo que sobra por redondeo se asigna a la primera variante.
 */
export const repartirVariantes = (cantidad: number, mezcla: PesoVariante[]): string[] => {
    const conPeso = mezcla.filter(({ peso }) => peso > 0);
    if (conPeso.length === 0 || cantidad <= 0) return [];
    const total = conPeso.reduce((suma, { peso }) => suma + peso, 0);
    const asignadas: string[] = [];
    for (const { variante, peso } of conPeso) {
        const cuantos = Math.floor((cantidad * peso) / total);
        for (let i = 0; i < cuantos && asignadas.length < cantidad; i += 1) asignadas.push(variante);
    }
    while (asignadas.length < cantidad) asignadas.push(conPeso[0].variante);
    return asignadas;
};
