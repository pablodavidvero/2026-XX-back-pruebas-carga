// ESLint 9 (flat config) para un backend Express + TypeScript del SIAMP.
// Va como .mjs porque los backends compilan a CommonJS y no declaran
// "type": "module" en package.json.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";

export default tseslint.config(
  {
    ignores: ["dist", "coverage", "node_modules", "datos"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    languageOptions: {
      ecmaVersion: 2021,
      globals: globals.node,
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Configuración de Jest en CommonJS (module.exports, require).
    files: ["*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: globals.node,
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // Pruebas y mocks de Jest: describe, it, expect, jest.
    files: ["**/*.test.ts", "**/*.spec.ts", "__mocks__/**/*.ts"],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
  },
  {
    // Las reglas de SonarQube que corre el pipeline, para verlas aqui antes
    // del push. Se aplican a lo mismo que analiza Sonar (src). Las pruebas
    // quedan fuera de este bloque porque el tsconfig las excluye y las reglas
    // con tipos (projectService) necesitan que el archivo este en el proyecto.
    files: ["src/**/*.ts"],
    ignores: ["**/*.test.ts", "**/*.spec.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { sonarjs },
    rules: {
      ...sonarjs.configs.recommended.rules,
      // Falsos positivos de la version 4.2.2 del plugin: genericos, uniones
      // sin `undefined` y cadenas ya validadas. El servidor no los reporta.
      "sonarjs/argument-type": "off",
      "sonarjs/null-dereference": "off",
      "sonarjs/function-return-type": "off",
      "sonarjs/no-redundant-optional": "off",
      // El servidor (S1135) marca "todo"/"fixme" en cualquier parte del comentario.
      "no-warning-comments": ["error", { terms: ["todo", "fixme"], location: "anywhere" }],
      // Reglas que el servidor toma de typescript-eslint y de ESLint y que el
      // plugin sonarjs no trae: S6606 (?? en lugar de ||) y S6653 (Object.hasOwn).
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "prefer-object-has-own": "error",
      // S3776: umbral local 13 para detectarla antes del push; el servidor sigue en 15.
      "sonarjs/cognitive-complexity": ["error", 13],
      // S6644: el servidor marca `x ? x : y`; sonarjs 4.2.2 no trae la regla.
      "no-unneeded-ternary": ["error", { defaultAssignment: false }],
      "no-restricted-syntax": [
        "error",
        {
          selector: "LogicalExpression[operator='||'] > ChainExpression.left",
          message: "S6606: use ?? (p. ej. (valor ?? '').trim() || alterno) en lugar de ?. seguido de ||.",
        },
      ],
    },
  },
);
