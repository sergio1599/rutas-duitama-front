# Rutas Duitama · Frontend

Este repositorio contiene el explorador de recorridos históricos y el planificador de viajes de Rutas Duitama. Usa React, TypeScript, Vite y Leaflet. El [backend](https://github.com/sergio1599/rutas-duitama-back) tiene su propio repositorio.

## Puesta en marcha

- Usa Node 24.15 o posterior dentro de la familia 24 y npm 12. Ejecuta `npm ci` y `npm run dev`.
- Sigue el [README](README.md#arranque-local-con-la-api) para levantar el backend y configurar `.env.local`. El explorador puede funcionar sin la API. La búsqueda de lugares y viajes necesita conexión.
- Usa `.env.example` para documentar variables. Vite incorpora las variables `VITE_*` al build del navegador. Mantén las credenciales privadas, incluida `ORS_API_KEY`, en el backend.

## Dónde trabajar

- `src/planner/` contiene la búsqueda de lugares, la selección de origen y destino, el estado del viaje y el cliente de la API. Consulta `docs/contracts/` al cambiar el contrato.
- `src/map/` contiene el mapa de Google y la vista de Leaflet para el catálogo sin conexión y los entornos sin clave de Google. Google Places sugiere ubicaciones en el planificador. Conserva la atribución de los proveedores.
- `public/data/catalog/` contiene el catálogo y las geometrías históricas. Conserva los archivos, sus hashes y su procedencia al actualizar los datos. Consulta [la documentación del catálogo](docs/data/catalog-provenance.md).
- `src/pwa/` y `scripts/pwa-build.ts` controlan la instalación, las actualizaciones y la caché del catálogo. Mantén el acceso al catálogo sin conexión y las teselas fuera de esa caché.
- `src/i18n/messages/es.ts` define las claves de traducción. Actualiza también `en.ts`, `fr.ts` y `pt.ts` al añadir texto visible.

## Verificación y entrega

- Ejecuta `npm run lint`, `npm test` y `npm run build`. El build verifica el catálogo y los tipos antes de compilar.
- Para flujos de interfaz, ejecuta `npx playwright install chromium` y `npm run test:e2e`. Para cambios en instalación, caché o actualizaciones, ejecuta también `npm run test:pwa`.
- Si cambias el planificador, prueba la selección de los dos lugares y comprueba los valores que muestra «Tu viaje». Para verificar una publicación, repite el flujo en una sesión nueva y, si aplica, en la PWA instalada tras pulsar «Actualizar».
- Usa ramas descriptivas, commits convencionales y PR hacia `main`. AWS Amplify publica `main`. Distingue los checks de GitHub, el despliegue y la prueba del flujo en la app publicada al comunicar el resultado.
