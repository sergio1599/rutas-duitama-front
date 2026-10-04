# Explorador histórico A3 — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. El usuario eligió delegación por tareas; ejecutar en orden, con revisión de cada tarea y revisión final.

**Goal:** Entregar una aplicación React + Vite que permita revisar ambos sentidos históricos de A3 en un mapa, con procedencia visible y operación actual sin confirmar.

**Architecture:** Datos derivados locales y un adaptador validado separados de la interfaz. React controla la selección y carga; un componente de React Leaflet conserva una única instancia de mapa. El backend y el futuro planificador no se implementan en este incremento.

**Tech Stack:** React 19, TypeScript, Vite, Leaflet 1.9 y React Leaflet 5; CSS Modules, Vitest con Testing Library y Playwright Chromium. npm y lockfile; Node 24 para CI y entorno recomendado. Seleccionar versiones estables compatibles dentro de esas familias al instalar, verificar peer dependencies y registrar versiones resueltas. No instalar versiones prerelease.

**Spec:** `docs/architecture/2026-10-03-explorador-a3-design.md` (aprobado).

## Global Constraints

- Aviso persistente «Recorrido histórico de 2016. Operación actual sin confirmar».
- Un mapa que muestra únicamente la línea del sentido elegido.
- Mantener una sola instancia de mapa durante los cambios de sentido; actualizar la capa y ajustar sus límites sin reconstruir el mapa.
- Un candidato ausente, vacío o needs_review no produce una línea utilizable.
- Las rutas de carga respetan la base de Vite para admitir alojamiento futuro bajo un subdirectorio.
- No consultar el repositorio privado de GitHub desde el navegador ni incluir credenciales.
- Sin precarga masiva, descarga offline ni service worker que almacene teselas.
- Las pruebas automatizadas no deben depender de solicitudes al servicio de teselas.
- No se interpretan los puntos del GeoJSON original como paraderos, lugares de abordaje o semáforos visibles en este incremento.
- Los derivados conservan sus metadatos de procedencia, evidencia y operación sin verificar.

## Review Focus

1. Cambio rápido de sentido: una respuesta anterior no sustituye texto o geometría del sentido elegido; pruebas de tarea 2.
2. GeoJSON vacío, needs_review o de otra ruta: error identificable, sin capa ni detalle de otra selección; pruebas de tarea 1 y flujo de tarea 2.
3. Alojamiento bajo subdirectorio: datos y recursos cargan con la base configurada; pruebas de tareas 1 y 3.
4. Teselas sin red o con error: recorrido y detalle siguen utilizables, aviso de fondo y atribución permanecen visibles; prueba de tarea 3.
5. Cambio de tamaño y navegación por teclado: mapa visible sin recreación, foco conservado y cero desplazamiento horizontal en móvil; pruebas de tarea 3.

## Preparación y alcance de entrega

Implementar en un worktree y rama propios del frontend, partiendo de esta rama documental. Mantener el PR de documentación y enlazar el PR de implementación; no fusionar automáticamente ni desplegar. Revisar instrucciones locales antes de editar. El PR de backend sigue siendo la fuente histórica pendiente de integración, no una API.

El plan tiene tres tareas con contratos secuenciales. Cada una incluye su configuración, documentación y pruebas necesarias. Los reportes temporales de agentes quedan en `.superpowers/`, ignorada; los documentos revisables permanecen en `docs/architecture/` y `docs/plans/`.

## Tarea 1: datos auditados y adaptador instalable

**Archivos:** crear `package.json`, `package-lock.json`, `.nvmrc`, `.gitattributes`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `eslint.config.js`, `vitest.config.ts`, `src/vite-env.d.ts`, `src/data/types.ts`, `src/data/routes.ts`, `src/data/loadRoute.ts`, `src/data/loadRoute.test.ts`, `src/test/setup.ts`, `scripts/verify-data.mjs`, `public/data/a3/manifest.json` y los dos candidatos GeoJSON. Modificar `.gitignore` y `README.md`.

**Interfaces:**
- `RouteId = 'A3-1' | 'A3-2'`; `LatLng = readonly [number, number]` en orden latitud/longitud.
- `HistoricalRoute = { id: RouteId; from: string; to: string; operator: string; positions: readonly LatLng[]; sourceTimestamp: string; sourceSha256: string; license: string; sourceRef: string; operationalValidity: 'unverified' }`.
- `ROUTES: Record<RouteId, { from: string; to: string; operator: string; filename: string; sourceSha256: string }>`; A3-1 Cerro Pino → San Luis, A3-2 San Luis → Cerro Pino, operador histórico Tundama.
- `parseCandidate(input: unknown, id: RouteId): HistoricalRoute` lanza `RouteDataError` ante datos incompatibles.
- `loadRoute(id: RouteId, options?: { baseUrl?: string; signal?: AbortSignal; fetchImpl?: typeof fetch }): Promise<HistoricalRoute>`; base por defecto `import.meta.env.BASE_URL`, petición al candidato local y AbortSignal propagado.

- [ ] Configurar herramientas mínimas para ejecutar la prueba inicial, sin scaffold que sobrescriba documentos. Scripts: `dev`, `typecheck`, `lint`, `test` (una ejecución Vitest), `verify:data` y `build`; el último comprueba datos y compila con TypeScript/Vite. React Leaflet/Playwright se incorporan en tarea 3.
- [ ] Escribir y observar RED: conversión `[-73.04,5.83]` → `[5.83,-73.04]`; rechazo de null, features vacías/múltiples, no LineString, menos de dos coordenadas, valores no numéricos/no finitos/fuera de límites, needs_review, operación distinta de unverified, source_name o SHA de otra ruta. Verificar provenance/properties compatibles, fecha ISO del origen y referencia HTTPS de evidencia; conservar campos de atribución. Test de carga HTTP no exitosa, JSON inválido, AbortSignal y base `/piloto/` → `/piloto/data/a3/A3-1-candidate.geojson`.
- [ ] Implementar contratos y copiar bytes de los candidatos del backend commit `0e7effadb8d4ee751e5dec7ab3e0c7c0e5c1e90e` usando salida binaria de Git, evitando conversión CRLF. No copiar puntos originales ni reportes completos. Manifiesto: `schema_version: 1`, `backend: { repository, commit }`, `routes: { 'A3-1': { file, derived_sha256, source_sha256, source_timestamp, license }, 'A3-2': ... }`. SHA originales: A3-1 `966c1b5d32a0963cd01659c3d645aa0d24c5286425411985e0af7fd67c38893b`; A3-2 `682224785c8e89c419a29c4dcc47b4e39fd1aece1c324e8c098c09134f605250`.
- [ ] `verify-data.mjs` comprueba SHA256 de cada archivo estático contra manifiesto y metadatos originales; devuelve código no cero si no coincide. Evitar normalización de saltos con `.gitattributes` para `public/data/a3/*.geojson` si es necesaria para preservar bytes. Las pruebas usan fixtures sintéticas y los archivos incluidos, sin requerir backend hermano.
- [ ] GREEN: `npm run test -- src/data/loadRoute.test.ts`, `npm run verify:data`, `npm run typecheck`, `npm run lint`; registrar resultados y confirmar geometrías reales de 108/102 posiciones. README explica instalación y alcance aún sin aplicación ejecutable. Commit y revisión de tarea.

## Tarea 2: interfaz accesible y carga coherente

**Archivos:** crear `index.html`, `src/main.tsx`, `src/App.tsx`, `src/App.module.css`, `src/styles.css`, `src/components/RouteDetails.tsx`, `src/components/RouteDetails.module.css`, `src/components/RouteViewport.tsx`, `src/hooks/useHistoricalRoute.ts`, `src/App.test.tsx` y `src/hooks/useHistoricalRoute.test.tsx`. Modificar README.

**Interfaces:**
- `RouteLoadState = { status: 'loading'; id: RouteId } | { status: 'error'; id: RouteId; message: string } | { status: 'ready'; id: RouteId; route: HistoricalRoute }`.
- `useHistoricalRoute(id: RouteId): { state: RouteLoadState; retry: () => void }`; cancelar solicitudes al cambiar/reintentar/desmontar e ignorar resultados anteriores incluso si el proveedor no respeta cancelación. Nunca devolver ready de otro id después de un cambio de selección.
- `RouteDetails({ route }: { route: HistoricalRoute }): ReactElement`.
- `RouteViewport({ route }: { route: HistoricalRoute | null }): ReactElement` es la frontera del mapa. En esta tarea ofrece un contenedor accesible con texto de estado; tarea 3 incorpora dentro el mapa real sin alterar el contrato.

- [ ] RED: encabezado y aviso histórico presentes incluso en carga/error; selector etiquetado con ambos sentidos; detalles correctos tras cada selección; respuesta A3-1 demorada no reemplaza A3-2; cambiar durante carga limpia el detalle previo; fallo permite reintento; selección de teclado conserva el foco. Usar respuestas controladas en el límite HTTP, sin simular el propio hook.
- [ ] Implementar shell visual: fondo claro, texto oscuro, acento verde azulado y panel/mapa en escritorio; columna adaptable en móvil. Selector HTML nativo, acción de reintento real, estado anunciado sin repetir alertas, nota de detención flexible y enlaces de atribución. No añadir funciones fuera de alcance. Detalle: código, extremos, Tundama histórico, extracción de 2016 y referencia de evidencia; no convertir fecha del origen en fecha de vigencia.
- [ ] Implementar hook y frontera del mapa. Ocultar geometría y detalle ready cuando pertenecen a selección anterior. Aviso y selector permanecen disponibles ante errores.
- [ ] GREEN: `npm run test -- src/App.test.tsx src/hooks/useHistoricalRoute.test.tsx`, `npm run typecheck`, `npm run lint`, `npm run build`. Verificar aplicación local básica y README. Commit y revisión de tarea.

## Tarea 3: mapa persistente, verificación visual y CI

**Archivos:** modificar `src/components/RouteViewport.tsx` y crear `src/components/RouteViewport.module.css`, `src/map/RouteMap.tsx`, `src/map/MapEffects.tsx`, `src/map/TileLayerStatus.tsx`, `src/map/config.ts`, `src/map/RouteMap.test.tsx`, `playwright.config.ts`, `e2e/explorer.spec.ts`, `e2e/fixtures/tile.png`, `.env.example`, `.github/workflows/frontend.yml` y `docs/data/a3-provenance.md`. Modificar package/lockfile, README y `.gitignore`.

**Interfaces:**
- `RouteMap({ route }: { route: HistoricalRoute | null }): ReactElement`; se mantiene montado durante carga/error, elimina la capa al recibir null, dibuja una única polilínea para ruta válida.
- Configuración del proveedor: `VITE_TILE_URL` (por defecto `https://tile.openstreetmap.org/{z}/{x}/{y}.png`) y `VITE_TILE_ATTRIBUTION` (por defecto enlace a contribuidores OSM); documentar cambio de proveedor sin eliminar créditos de los datos. Atribución personalizada como texto/URL confiable de configuración, no contenido tomado del GeoJSON.
- Efectos internos: encuadre al cambiar ruta y al pulsar «Ver recorrido completo»; actualización de tamaño mediante ResizeObserver con limpieza al desmontar. Los objetos Leaflet permanecen internos.

- [ ] Incorporar React Leaflet/Leaflet/tipos y Playwright estables compatibles. Registrar scripts `test:e2e` y `preview`; Playwright arranca servidor local y prueba Chromium en 390×844 y 1280×800. CI tiene un worker. Ninguna prueba solicita teselas reales: interceptar y servir PNG local o forzar error según el caso.
- [ ] RED: pruebas de navegador verifican los dos sentidos, polilínea esperada y solo una capa; misma instancia/contenedor Leaflet tras selector/reintento; encuadre restaura recorrido tras desplazar mapa; coordenadas de extremos coherentes con adaptador; ruta inválida limpia capa; fallo del fondo muestra mensaje conservando detalle/línea/atribución; redimensionar sin contenedor oculto ni overflow horizontal; selector, botón y reintento operables con teclado. Probar compilación/preview con base `/piloto/` y carga de archivos bajo esa base. Mantener la observación del mapa en pruebas sin propagar sus objetos al estado de producto.
- [ ] Implementar mapa y tamaño del contenedor, importar CSS de Leaflet, usar una sola instancia sin key ligada a selección. Representar extremos como inicio/fin histórico con símbolos propios CSS/SVG si se incluyen, nunca como paraderos. Estado del fondo empieza limpio, tileerror muestra aviso y load de una nueva tanda exitosa permite recuperación. Limpiar listeners y ResizeObserver. Atribución y botones no quedan cubiertos por el panel móvil.
- [ ] GREEN: `npm ci`, `npm run verify:data`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npx playwright install chromium`, `npm run test:e2e`. Revisar capturas de ambos tamaños, ambos sentidos y fallo de fondo; corregir defectos visuales reales, no crear pruebas que solo reproduzcan CSS.
- [ ] CI en push/PR: checkout y setup-node en majors estables verificados al implementar, Node 24, permisos `contents: read`, npm ci, typecheck/lint/test/build y Chromium instalado con `npx playwright install --with-deps chromium`; ejecutar test:e2e. No publicar ni desplegar. Documentar comandos, procedencia, dependencia del fondo de red y resultados visuales.
- [ ] Commit, revisión de tarea y revisión integrada. Publicar rama y PR enlazado con los documentos; comprobar CI remoto antes de declarar completado. Conservar worktree para feedback.

## Autoevaluación del plan

Cobertura: experiencia y estados → tarea 2; geometría/trazabilidad/subdirectorio → tarea 1; persistencia, fondo, tamaño, teclado, verificación visual y CI → tarea 3. Fuera de alcance no tiene tareas.

Contratos compartidos: tarea 1 entrega HistoricalRoute en latitud/longitud; tarea 2 entrega route o null al viewport; tarea 3 conserva ese contrato y oculta Leaflet dentro del módulo. Los cinco riesgos de Review Focus tienen pruebas en sus tareas. Configuración y documentos se incorporan junto a la funcionalidad que los necesita, sin tarea aislada de scaffold.

## Entrega para revisión

Diseño aprobado y método de ejecución por agentes ya elegido. El usuario aprobó este plan y la ejecución mediante agentes; se puede comenzar la implementación. No se instala producto ni se implementa código durante esta preparación.

Referencias consultadas: [requisitos de Vite](https://vite.dev/guide/), [Vitest](https://main.vitest.dev/guide/), [React Leaflet](https://react-leaflet.js.org/docs/start-installation/) y [Playwright en CI](https://playwright.dev/docs/ci). El plan fija Node 24 para evitar depender de la versión impar local; no implica instalar Node globalmente sin necesidad.
