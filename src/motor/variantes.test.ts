import { repartirVariantes } from './variantes';

describe('repartirVariantes', () => {
    it('reparte según los pesos y en el orden de la mezcla', () => {
        const variantes = repartirVariantes(10, [
            { variante: 'A', peso: 50 },
            { variante: 'B', peso: 30 },
            { variante: 'C', peso: 20 },
        ]);
        expect(variantes).toEqual(['A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'C', 'C']);
    });

    it('lo que sobra por redondeo va a la primera variante', () => {
        const variantes = repartirVariantes(4, [
            { variante: 'A', peso: 1 },
            { variante: 'B', peso: 1 },
            { variante: 'C', peso: 1 },
        ]);
        expect(variantes).toHaveLength(4);
        expect(variantes.filter((v) => v === 'A')).toHaveLength(2);
    });

    it('ignora las variantes con peso cero', () => {
        expect(repartirVariantes(3, [{ variante: 'A', peso: 0 }, { variante: 'B', peso: 5 }])).toEqual(['B', 'B', 'B']);
    });

    it('sin pesos o sin usuarios no asigna nada', () => {
        expect(repartirVariantes(3, [])).toEqual([]);
        expect(repartirVariantes(0, [{ variante: 'A', peso: 1 }])).toEqual([]);
    });
});
