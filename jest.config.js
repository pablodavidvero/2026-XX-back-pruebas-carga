const { createDefaultPreset } = require('ts-jest');

const tsJestTransformCfg = createDefaultPreset().transform;

/** @type {import("jest").Config} **/
module.exports = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    transform: {
        ...tsJestTransformCfg,
    },
    testMatch: ['**/*.test.ts', '**/*.test.js'],
    moduleFileExtensions: ['ts', 'js', 'json'],
    clearMocks: true,
    verbose: true,

    collectCoverage: true, // genera cobertura siempre
    coverageDirectory: 'coverage',
    // LCOV para Sonar + texto y HTML

    collectCoverageFrom: [
        'src/**/*.ts',
        '!src/utils/sqlserver/**',
        '!src/utils/swagger/**',
        '!src/utils/constants/**/*.ts',
        '!src/config/**/*.ts',
        '!src/index.ts',
        '!**/index.ts', // ignora los archivos de barril
        '!src/app.ts',
        '!src/**/__mocks__/**', // ignora mocks si usas esa carpeta
        '!src/**/*.d.ts', // ignora archivos de tipos
    ],

    // 🔽 fuerza una cobertura del 80%
    coverageThreshold: {
        global: {
            branches: 80,
            functions: 80,
            lines: 80,
            statements: 80, // también puedes usar número negativo p/ “no más de N sin cubrir”
        },
    },
};
