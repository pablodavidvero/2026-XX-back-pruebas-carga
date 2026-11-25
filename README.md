# 2026-XX-back-pruebas-carga

Backend de las pruebas de carga de los módulos de Servicios MP. Ejecuta
escenarios en los que varios usuarios de prueba usan un módulo al mismo tiempo
(cada uno con su propia sesión del SSO), mide cuánto tarda cada paso y cada
persona, y guarda los resultados de cada corrida. El frontend
`2026-XX-frontend-pruebas-carga` lo usa para lanzar corridas y ver su historial.

Solo corre contra local, DE o ST. Un ambiente con un host de producción se
descarta al arrancar.

## Cómo está organizado

- `src/motor/`: lo común a todos los módulos. Login por SSO con descifrado del
  token (`sso.ts`), la sesión de un usuario simulado con sus llamadas medidas y
  sus pausas (`sesionUsuario.ts`), la ejecución simultánea con rampa
  (`ejecutor.ts`), el reparto de variantes y el resumen con el reporte en
  Markdown (`reporte.ts`).
- `src/escenarios/`: uno por módulo. Cada escenario declara sus variantes de
  falla y sus opciones, prepara lo que comparten los usuarios (p. ej. el PDF que
  adjuntan) y describe lo que hace una persona con `sesion.llamar` y
  `sesion.pausa`. El primero es `retiroVoluntario/`.
- `src/services/corridas.services.ts`: ciclo de vida de una corrida. Se valida,
  se guarda EN_CURSO y corre en segundo plano; cada usuario que termina
  actualiza el archivo. Una corrida a la vez.
- `datos/`: usuarios de prueba (`usuarios.<ambiente>.csv`) y corridas guardadas
  (`corridas/<id>.json`, un archivo por corrida con sus resultados, su resumen y
  cada petición). No se versionan. La carpeta se cambia con `CARPETA_DATOS`; en
  un pod hay que montarla en un volumen o las corridas se pierden al reiniciarlo.
- `src/motor/cuerpos.ts`: lo enviado y obtenido de cada petición se guarda
  resumido y sin tokens, claves, base64 ni datos personales, porque los usuarios
  de prueba se mapean a personas reales.

## Preparación

1. `yarn install`
2. Copiar `.env.ejemplo` a `.env.development` y completar las claves del OAuth
   y la llave de cifrado de cada ambiente (son las del portal de ese ambiente).
3. Copiar `datos/usuarios.ejemplo.csv` a `datos/usuarios.de.csv` con los
   usuarios de prueba del SSO y sus claves.
4. `yarn dev` (puerto 51100, Swagger en `/pruebas-carga/api-docs`).

## Rutas

Todas bajo `BASE_PATH` y con el Bearer de quien usa la herramienta, salvo `/health`.

| Ruta | Qué hace |
|---|---|
| `GET /escenarios` | Escenarios con variantes, opciones, mezcla por defecto y ambientes donde corren |
| `POST /escenarios/:id/reinicio` | Reinicia el escenario en un ambiente, por la API del módulo (501 si aún no la expone) |
| `GET /ambientes` | Ambientes configurados, sin claves |
| `GET /corridas` · `POST /corridas` | Historial y lanzamiento de una corrida |
| `GET /corridas/:id` | Avance, resultados por usuario y resumen (con las acciones críticas), sin las peticiones |
| `GET /corridas/:id/usuarios/:usuario/peticiones` | Flujo de peticiones de un usuario: orden, momento, ruta, tiempos, bytes, lo enviado y lo obtenido |
| `GET /corridas/:id/reporte` | Reporte en Markdown |

También se puede correr sin servidor: `yarn corrida --escenario retiro-voluntario-registro --ambiente DE`.

## Agregar un módulo

1. Crear `src/escenarios/<modulo>/` con un objeto `Escenario`: id, variantes,
   opciones, `preparar` y `ejecutarUsuario`.
2. Registrarlo en `src/escenarios/index.ts`.
3. Agregar la URL de su backend en `.env` por ambiente: `DE_URL_<MODULO>`.
4. Cuando el módulo exponga una API de reinicio (solo en desarrollo, protegida
   por sus propios candados), implementar `reiniciar`. Retiro voluntario no pide
   rol: acepta el token de un usuario de prueba o de un responsable de las pruebas. Mientras, documentar el procedimiento en
   `reinicioManual`.

El reinicio nunca se hace con SQL desde aquí: la herramienta no modifica datos
de otro módulo; cada módulo es dueño de cómo se reinicia (gobernanza de datos).

## Cuidados

- Los escenarios generan datos reales en el ambiente (solicitudes, archivos en
  Cloud, bitácora). Avisar a los equipos del SSO, de RR. HH. y de Cloud antes de
  una corrida grande.
- Las claves de los usuarios de prueba viven solo en `datos/`.
