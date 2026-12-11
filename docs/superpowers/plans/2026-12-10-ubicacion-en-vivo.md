# Ubicación en vivo y viaje en curso: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** punto azul en vivo en el mapa desde la entrada, y viaje en curso con Iniciar/Finalizar y la distancia restante al siguiente punto, calculada en el navegador.

**Architecture:** las funciones puras de geometría y progreso (`src/location/`) no dependen de React ni de Leaflet. Encima van tres piezas: un hook de geolocalización (`useLiveLocation`), un hook de viaje (`useTrip`) y capas y controles de react-leaflet dentro del `RouteMap` existente, que conserva una sola instancia de mapa. `App.tsx` conecta todo con un indicador `data-trip` en el layout.

**Tech Stack:** React 19, TypeScript 6, Leaflet 1.9 + react-leaflet 5, Radix Themes, Vitest + Testing Library (jsdom), Playwright (Chromium, 390×844 y 1280×800).

**Spec:** `docs/superpowers/specs/2026-12-10-ubicacion-en-vivo-design.md`. Referencia visual: https://claude.ai/artifact/GsjBVXWDCrunn9mrSASnLp (pantallas 1A y 1B).

## Global Constraints

- Ninguna petición nueva al backend. La ubicación vive solo en memoria: no se envía, no se registra en consola y no se guarda en storage.
- Todo texto nuevo va en `es`, `en`, `fr` y `pt` (`src/i18n/messages/*.ts`). `es.ts` define el tipo `Messages`.
- Una sola `MapContainer`. Nunca remontar el mapa al entrar o salir del viaje.
- `prefers-reduced-motion: reduce` desactiva desplazamientos y `panTo` animado; las opacidades se conservan.
- Movimiento: `--motion-panel` + `--ease-drawer` para la entrada de la barra, salida más rápida (`--motion-fast` + `--ease-out`), `scale(.97)` al presionar Iniciar, distancia con `font-variant-numeric: tabular-nums`, sin pulso en el punto.
- Umbrales en constantes con nombre (`thresholds` de la Task 2): llegar 30 m, pasar al tramo siguiente 40 m, fuera de ruta 75 m, señal débil 100 m, «Prepárate» 150 m, subida 60 m, retroceso tolerado 50 m, ventana hacia adelante 400 m.
- Cobertura: lat 5.755–5.877, lon −73.098 – −72.982.
- B es un «punto sugerido»: los textos de descenso lo dicen.
- Comandos: `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:e2e`. En PowerShell, `npm.cmd` si `npm.ps1` interfiere.
- Cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Navegadores con `navigator.geolocation` sin `watchPosition` (el e2e `geolocation_denied` lo simula así) o sin `navigator.permissions`: la app no debe lanzar errores y queda en `unavailable` o pide la ubicación directamente. Prueba en Task 3.
2. Nueva búsqueda, otra alternativa elegida, «Editar búsqueda» o cambio a Explorar con un viaje activo: el viaje termina y nunca se calcula progreso sobre otro itinerario. Pruebas en Task 5.
3. Pantalla apagada varios minutos en la buseta: al volver, la primera lectura cae lejos del último avance. El progreso debe reengancharse más adelante en la ruta, sin quedarse en «fuera de ruta». Prueba en Task 2.
4. Iniciar el viaje ya montado en la buseta o a mitad de camino: la etapa inicial es la del tramo cercano, no «Camina hasta A». Prueba en Task 2.
5. Tramos de caminata de 0 m (punto de acceso igual al origen): sin división por cero ni `NaN` en la barra de etapas. Pruebas en Task 1 y Task 2.

---

### Task 1: Geometría pura

**Files:**
- Create: `src/location/geometry.ts`
- Test: `src/location/geometry.test.ts`
- Modify: `src/planner/JourneyForm.tsx:38-42` (usar `insideCoverage`)

**Interfaces:**
- Produces:
  - `type LonLat = readonly [number, number]`
  - `const duitamaCoverage = { south: 5.755, north: 5.877, west: -73.098, east: -72.982 }`
  - `insideCoverage(p: Point): boolean`
  - `distanceM(a: Point, b: Point): number` (haversine, radio 6 371 008,8 m)
  - `lineLengthM(line: readonly LonLat[]): number`
  - `type Projection = { alongM: number; offsetM: number; point: Point }`
  - `projectOnLine(line: readonly LonLat[], p: Point, fromM = 0, toM = Infinity): Projection | null`. Devuelve la proyección más cercana a `p` limitada a la porción de línea entre las distancias acumuladas `fromM` y `toM`. Devuelve `null` si la línea tiene menos de 2 puntos o la ventana está vacía.

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
const line: LonLat[] = [[-73.03, 5.82], [-73.03, 5.83], [-73.02, 5.83]] // norte y luego este
it('measures ~1112 m per 0.01° of latitude', () => expect(distanceM({lat:5.82,lon:-73.03},{lat:5.83,lon:-73.03})).toBeCloseTo(1112, -1))
it('sums segment lengths', () => expect(lineLengthM(line)).toBeCloseTo(1112 + 1106, -1))
it('projects onto the nearest segment with along and offset', () => {
  const p = projectOnLine(line, { lat: 5.825, lon: -73.0301 })!
  expect(p.alongM).toBeCloseTo(556, -1); expect(p.offsetM).toBeCloseTo(11, 0)
})
it('respects the window on a line that repeats a street', () => {
  const loop: LonLat[] = [[-73.03,5.82],[-73.03,5.83],[-73.0301,5.82]] // ida y vuelta por la misma calle
  const p = { lat: 5.821, lon: -73.03005 }
  expect(projectOnLine(loop, p, 0, 400)!.alongM).toBeLessThan(400)
  expect(projectOnLine(loop, p, 1200)!.alongM).toBeGreaterThan(2000)
})
it('handles a zero-length line', () => { const z: LonLat[] = [[-73.03,5.82],[-73.03,5.82]]; expect(lineLengthM(z)).toBe(0); expect(projectOnLine(z,{lat:5.82,lon:-73.03})!.alongM).toBe(0) })
it('returns null for fewer than two points', () => expect(projectOnLine([[-73.03,5.82]], {lat:5.82,lon:-73.03})).toBeNull())
it('checks coverage bounds', () => { expect(insideCoverage({lat:5.825,lon:-73.035})).toBe(true); expect(insideCoverage({lat:4.71,lon:-74.07})).toBe(false) })
```

- [ ] **Step 2: Ejecutar `npm test -- src/location/geometry.test.ts`.** Esperado: FAIL, módulo inexistente.
- [ ] **Step 3: Implementar `src/location/geometry.ts`.** Para el pie de la perpendicular, proyección equirectangular local por segmento: `x = Δlon·cos(latMedia)`, `y = Δlat`, ambos en metros. Los segmentos se recortan a `[fromM, toM]` según la distancia acumulada. Los segmentos de longitud 0 producen su propio punto. Reemplazar los límites literales de `JourneyForm.tsx` por `!insideCoverage(...)`.
- [ ] **Step 4: Ejecutar `npm test -- src/location src/planner/JourneyForm.test.tsx`.** Esperado: PASS.
- [ ] **Step 5: Commit** `feat(location): add route geometry helpers`

### Task 2: Motor de progreso del viaje

**Files:**
- Create: `src/location/progress.ts`
- Test: `src/location/progress.test.ts`

**Interfaces:**
- Consumes: Task 1 (`projectOnLine`, `lineLengthM`, `distanceM`); `Alternative`, `TransferAlternative` y `Leg` de `src/planner/types.ts`.
- Produces:
  - `const thresholds = { arriveM: 30, nextLegM: 40, offRouteM: 75, poorAccuracyM: 100, prepareM: 150, boardedM: 60, backtrackM: 50, windowM: 400, staleFixMs: 60_000 } as const`
  - `type Fix = { lat: number; lon: number; accuracy: number; timestamp: number }`
  - `type TripStatus = 'no_location' | 'tracking' | 'waiting' | 'off_route' | 'weak_signal' | 'arrived'`
  - `type TripProgress = { legIndex: number; alongM: number; legLengthM: number; remainingM: number; offsetM: number; straightM: number | null; status: TripStatus; lastFixAt: number | null; located: boolean }`
  - `startProgress(journey: Alternative | TransferAlternative): TripProgress`: `legIndex 0`, `status 'no_location'`, `located false`.
  - `advanceProgress(prev: TripProgress, journey: Alternative | TransferAlternative, fix: Fix): TripProgress`: función pura.
  - `legTarget(journey, legIndex): { label: 'A' | 'B' | '1' | '2' | 'destination'; kind: 'board' | 'alight' | 'destination' }`. Directo: 0→A board, 1→B alight, 2→destination. Transbordo: 0→A, 1→1 alight, 2→2 board, 3→B alight, 4→destination.
  - `roundDistance(m: number): number`: múltiplos de 50 por encima de 200; de 10 por debajo.

Reglas de `advanceProgress` (en este orden):
1. Si `fix.accuracy > poorAccuracyM`, devuelve `prev` con `status 'weak_signal'`; si ya estaba en `arrived`, lo conserva.
2. Si `prev.status === 'arrived'`, devuelve `prev`.
3. Primera lectura válida (`!prev.located`): la etapa inicial es el tramo más temprano con `offsetM < offRouteM` (proyección sin ventana). Si no hay ninguno, queda tramo 0 con `off_route`.
4. Ventana de búsqueda en el tramo actual: `[alongM − backtrackM, alongM + windowM]`. Sin tope superior si `fix.timestamp − lastFixAt > staleFixMs` o si `prev.status === 'off_route'`, para reenganchar tras pantalla apagada. `alongM` nunca baja.
5. Pasa al tramo siguiente (y reevalúa la misma lectura) si `remainingM < arriveM` y no es el último tramo, o si la proyección sobre el tramo siguiente (ventana `[0, windowM]`) tiene `offsetM < nextLegM` y menor que el `offsetM` actual.
6. `offsetM > offRouteM` → `off_route` y `straightM = distanceM(fix, final del tramo)`.
7. Tramo de buseta con `alongM < boardedM` → `waiting`.
8. Último tramo con `remainingM ≤ arriveM` → `arrived`.
9. En otro caso → `tracking`.

- [ ] **Step 1: Escribir las pruebas que fallan.** Construir los itinerarios a mano con `makeLeg` sobre líneas rectas: directo de 100/600/100 m y transbordo de 5 tramos.

```ts
it('starts without location on the first leg', ...)                // status 'no_location', legIndex 0
it('walks to A then waits at A before boarding', ...)              // fix sobre A → legIndex 1, status 'waiting'
it('tracks the bus leg after 60 m and reports remaining', ...)     // along 300 → status 'tracking', remainingM ≈ 300 (±5)
it('never moves backwards on jitter', ...)                         // along 300 y luego fix 30 m atrás → alongM 300
it('ignores weak fixes but keeps the last values', ...)            // accuracy 150 → 'weak_signal', remainingM sin cambio
it('flags off route with straight distance to the target', ...)    // offset 120 m → 'off_route', straightM > 0
it('re-acquires further along after a stale gap', ...)             // along 100; 5 min después fix en along 550 → alongM ≈ 550, 'tracking'
it('starts mid-route when the first fix is already on the bus', ...) // primer fix en along 300 del tramo 1 → legIndex 1
it('advances through a transfer and labels targets A,1,2,B,destination', ...)
it('arrives within 30 m of the destination and stays arrived', ...)
it('handles zero-length walk legs without NaN', ...)               // tramo 0 de 0 m: ningún campo es NaN; pasa al tramo 1
it('rounds distances', () => { expect(roundDistance(347)).toBe(350); expect(roundDistance(212)).toBe(200); expect(roundDistance(137)).toBe(140) })
```

- [ ] **Step 2: Ejecutar `npm test -- src/location/progress.test.ts`.** Esperado: FAIL.
- [ ] **Step 3: Implementar `src/location/progress.ts`** según las reglas de arriba.
- [ ] **Step 4: Ejecutar `npm test -- src/location`.** Esperado: PASS.
- [ ] **Step 5: Commit** `feat(location): compute trip progress along legs`

### Task 3: Hook `useLiveLocation`

**Files:**
- Create: `src/location/useLiveLocation.ts`
- Test: `src/location/useLiveLocation.test.ts`

**Interfaces:**
- Consumes: `Fix` (Task 2).
- Produces:
  - `type LocationStatus = 'idle' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error'`
  - `type LiveLocation = { status: LocationStatus; fix: Fix | null; retry: () => void }`
  - `useLiveLocation({ highAccuracy }: { highAccuracy: boolean }): LiveLocation`

Comportamiento:
- Sin `navigator.geolocation?.watchPosition` como función → `unavailable`.
- Si existe `navigator.permissions?.query`, consulta `{ name: 'geolocation' }`. Con `denied` no vigila y queda en `denied`. Si la consulta falla o no existe, vigila igual.
- `watchPosition(ok, err, { enableHighAccuracy: highAccuracy, maximumAge: 5000, timeout: 20000 })`. Estado `locating` hasta la primera lectura y `active` después.
- Error código 1 → `denied` y `clearWatch`. Códigos 2 y 3 → `error`, conservando la última lectura y la vigilancia.
- `visibilitychange` a `hidden` → `clearWatch`; a `visible` → vuelve a vigilar.
- Cambiar `highAccuracy` reinicia la vigilancia. `retry()` reinicia aunque el estado sea `denied`, porque el navegador decide si vuelve a preguntar.
- Desmontar → `clearWatch`.

- [ ] **Step 1: Escribir las pruebas que fallan** con `vi.stubGlobal('navigator', …)` y `renderHook`:

```ts
it('is unavailable when watchPosition is missing', ...)          // { geolocation: { getCurrentPosition } } → 'unavailable', sin excepción
it('watches without the permissions API and becomes active', ...) // callback → fix { lat, lon, accuracy, timestamp }
it('does not watch when permission is already denied', ...)
it('marks denied on error code 1 and clears the watch', ...)
it('keeps the last fix on timeout errors', ...)
it('restarts with high accuracy when asked', ...)                 // segunda llamada con enableHighAccuracy: true y clearWatch de la anterior
it('pauses while hidden and resumes when visible', ...)
it('retries after denial', ...)
```

- [ ] **Step 2: Ejecutar `npm test -- src/location/useLiveLocation.test.ts`.** Esperado: FAIL.
- [ ] **Step 3: Implementar el hook.**
- [ ] **Step 4: Ejecutar `npm test -- src/location`.** Esperado: PASS.
- [ ] **Step 5: Commit** `feat(location): watch device location`

### Task 4: Punto, control de ubicación y cámara en el mapa

**Files:**
- Create: `src/map/LiveLocationLayer.tsx` (punto y círculo de precisión), `src/map/LocationControls.tsx` (`LocationControl`, `FollowCamera`, `InitialCentering`)
- Modify: `src/map/RouteMap.tsx`, `src/components/RouteViewport.tsx` (pasar props), `src/components/RouteViewport.module.css`, `src/styles.css` (clases globales `.live-location-dot`, `.live-location-accuracy`)
- Modify: `src/i18n/messages/{es,en,fr,pt}.ts` (sección `location`)
- Test: `src/map/LiveLocation.test.tsx`

**Interfaces:**
- Consumes: `LiveLocation` (Task 3), `insideCoverage` (Task 1), `canAnimateMap` (exportarla desde `MapEffects.tsx`).
- Produces:
  - nuevas props de `RouteViewport` y `RouteMap`: `location?: LiveLocation` y `follow?: { active: boolean; onChange: (active: boolean) => void } | null`. `follow` vale `null` o `undefined` fuera del viaje.
  - `RouteMap` incrementa su `fitRequest` cuando `follow` pasa de objeto a `null`, para reencuadrar la ruta al finalizar.
- Textos `es` en `location`:
  - `you: 'Tu ubicación'`, `showMine: 'Mostrar mi ubicación'`, `follow: 'Seguirme'`, `following: 'Siguiéndote'`;
  - `denied: 'Ubicación bloqueada. Actívala en los ajustes del navegador para ver tu punto en el mapa.'`;
  - `unavailable: 'Este dispositivo no ofrece ubicación.'`, `error: 'No pudimos obtener tu ubicación. Toca para reintentar.'`;
  - `privacy: 'Tu ubicación se usa solo en este dispositivo.'`, `hint: 'El punto azul eres tú'`.

Detalles:
- Punto: `Marker` con `divIcon({ className: 'live-location-dot', iconSize: [18, 18], iconAnchor: [9, 9] })`, `zIndexOffset={-1000}`, `keyboard={false}`, `alt`/`title` = `t.location.you`. Va por encima de las líneas y por debajo de los pines.
- Precisión: `Circle` con `radius={fix.accuracy}`, `interactive={false}` y clase `live-location-accuracy` (relleno azul al 15 %, sin trazo fuerte).
- `LocationControl`: botón de 44 px dentro del mismo `leaflet-top leaflet-right` que el de Centrar, debajo de él.
  - Fuera del viaje: centra en la lectura (zoom ≥ 16) o llama a `retry()` si el estado es `denied`, `error`, `idle` o `unavailable`.
  - En viaje: alterna seguir. Relleno sólido si `follow.active`; contorno si no.
  - `aria-label` según el estado: `showMine`, `follow`, `following` o `denied`.
- `FollowCamera`: cuando `follow.active` y llega una lectura, `map.panTo(..., { animate: canAnimateMap() })`. Al activarse por primera vez en un viaje, `setView(fix, 17)`. Un `dragstart` del usuario llama a `follow.onChange(false)`. El zoom con gesto o con botones también, distinguiéndolo del zoom programático con una bandera local.
- `InitialCentering`: una sola vez por montaje, con la primera lectura dentro de cobertura, sin `positions` dibujadas y sin viaje, `setView(fix, 16)`.

- [ ] **Step 1: Escribir las pruebas que fallan** con el andamiaje de `RouteMap.test.tsx` (Leaflet real, ResizeObserver simulado):

```ts
it('draws one dot and an accuracy circle with the fix radius', ...)     // .live-location-dot = 1; Circle.getRadius() === 25
it('moves the same dot on a new fix', ...)                              // sigue habiendo un .live-location-dot y cambia su LatLng
it('centers once on the first fix inside coverage without a route', ...) // spy setView: 1 llamada aunque lleguen 2 fixes
it('does not center outside coverage or when a route is drawn', ...)
it('location button retries when denied', ...)                          // aria-label === es.location.denied; clic → retry 1 vez
it('follow pans on each fix and stops after a user drag', ...)          // panTo llamado; dragstart → onChange(false)
it('refits the route when follow becomes null', ...)                    // fitBounds llamado de nuevo
it('keeps a single MapContainer across follow changes', ...)
```

- [ ] **Step 2: Ejecutar `npm test -- src/map`.** Esperado: FAIL en las nuevas, PASS en las existentes.
- [ ] **Step 3: Implementar.** Agregar `location` a `es.ts`, `en.ts`, `fr.ts` y `pt.ts` con traducciones naturales.
- [ ] **Step 4: Ejecutar `npm test` y `npm run typecheck`.** Esperado: PASS.
- [ ] **Step 5: Commit** `feat(map): show live location dot and location control`

### Task 5: Viaje en curso: estado, barra y conexión en App

**Files:**
- Create: `src/location/useTrip.ts`, `src/location/TripBar.tsx`, `src/location/TripBar.module.css`
- Modify: `src/App.tsx`, `src/App.module.css`, `src/planner/JourneyResults.tsx`, `src/planner/Planner.module.css`, `src/pwa/PwaControls.tsx`, `src/i18n/messages/{es,en,fr,pt}.ts` (sección `trip`)
- Test: `src/location/useTrip.test.ts`, `src/location/TripBar.test.tsx`, `src/App.test.tsx` (casos nuevos)

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `useTrip(journey: Alternative | TransferAlternative | null, fix: Fix | null): { active: boolean; progress: TripProgress | null; start: () => void; finish: () => void }`. Avanza el progreso con cada `fix` nuevo mientras está activo. Se finaliza solo si `journey` pasa a `null` o cambia su `id`.
  - `TripBar({ journey, progress, location, onFinish }: { journey: Alternative | TransferAlternative; progress: TripProgress; location: LiveLocation; onFinish: () => void })`.
  - `tripCopy(journey, progress, t: Messages, lang: Lang): { stage: string; headline: string; detail: string; announce: string }`. Función pura exportada desde `TripBar.tsx`. `announce` solo cambia con la etapa, el estado o el cruce de 150 m o 30 m.
  - `JourneyResults` recibe la prop nueva `onStartTrip?: () => void`. Muestra el botón «Iniciar viaje» al final de `.activeTrip` cuando la tarjeta es la seleccionada.
  - `PwaStatus` recibe la prop nueva `deferUpdate?: boolean`, que oculta la región de actualización. Al volver a `false` reaparece si sigue pendiente.

Textos `es` en `trip`:
- `start: 'Iniciar viaje'`, `finish: 'Finalizar viaje'`, `inProgress: 'Viaje en curso'`.
- Etapas:
  - `walkTo: (target: string) => \`Camina hasta ${target}\``
  - `onBus: (code: string, direction: number) => \`En la buseta · Ruta ${code}, sentido ${direction}\``
  - `waitAt: (code: string, target: string) => \`Espera la buseta ${code} en ${target}\``
  - `walkToDestination: 'Camina a tu destino'`
- Distancia y destino:
  - `remaining: (d: string) => \`Faltan ~${d}\``
  - `toBoard: (target: string) => \`para subir en ${target}\``
  - `toAlight: (target: string) => \`para bajarte en ${target} (punto sugerido)\``
  - `toDestination: 'para llegar a tu destino'`
- Cercanía y llegada:
  - `prepare: (target: string, d: string) => \`Prepárate: ${target} a ~${d}\``
  - `getOff: (target: string) => \`Bájate aquí (${target})\``
  - `arrived: 'Llegaste a tu destino'`
- Fuera de ruta y señal:
  - `offRoute: 'Estás fuera de la ruta sugerida'`
  - `straight: (target: string, d: string) => \`${target} a ~${d} en línea recta\``
  - `weakSignal: 'Buscando señal GPS…'`
  - `needLocation: 'Activa la ubicación para ver cuánto falta'`
  - `retry: 'Reintentar'`
- Barra de etapas: `walk: 'Caminar'`, `bus: 'Buseta'`, `stage: (n: number, total: number) => \`Etapa ${n} de ${total}\``.
- `destination` se muestra como `t.trip.toDestination` en `headline`/`detail`.
- Las distancias se formatean con `formatDistance(roundDistance(m), lang)`.

Conexión en `App.tsx`:
- `const live = useLiveLocation({ highAccuracy: trip.active })` (declarar `trip` antes con la lectura del render anterior; el orden exacto lo decide el implementador).
- `const [following, setFollowing] = useState(true)`. `start()` lo pone en `true`.
- `RouteViewport` recibe `location={live}` y `follow={trip.active ? { active: following, onChange: setFollowing } : null}`.
- Iniciar: `trip.start()`, `setMapOnly(false)`, `setPicking(null)` y foco en la barra (`#viaje`).
- Finalizar: `trip.finish()` y foco en la tarjeta seleccionada de `#alternativas`.
- El cambio a Explorar y `editSearch()` llaman a `trip.finish()`.
- `.layout` recibe `data-trip={trip.active}`. Con viaje activo se renderiza `<TripBar>` en lugar de los resultados (escritorio: columna 1, fila 2; móvil: debajo del mapa) y desaparecen `searchPanel`, `sheetActions` y `returnToPanel`.
- En `sheetActions` móvil, el botón «Iniciar viaje» va junto a «Editar búsqueda» y «Ver mapa» cuando hay `summary`.
- Cabecera móvil con viaje: `.headerContent[data-trip=true]` oculta `menuToggle`, `headerMenu` (modos e instalar) e intro, y `currentView` muestra `t.trip.inProgress`. Idioma y tema siguen visibles. En escritorio no cambia.
- `<PwaStatus pwa={pwa} deferUpdate={trip.active} />`.

Barra (`TripBar.module.css`), según la maqueta 1B:
- distintivo de ruta con `data-operator-family`; `headline` de 2rem, peso 750 y `tabular-nums`; `detail` de 1rem;
- barra de etapas en grid (3 o 5 columnas, buseta con `2.4fr`), avance del tramo actual como `%` de ancho;
- «Finalizar viaje» con contorno, ancho completo y 48 px de alto;
- región `aria-live="polite"` visualmente oculta con `announce`, y `privacy` en texto pequeño;
- si `location.status` es `denied`, `error` o `unavailable`, se muestra `needLocation` con un botón `retry`;
- entrada con `@starting-style` (`translate: 0 100%` → `0`, `--motion-panel` y `--ease-drawer`), solo con `prefers-reduced-motion: no-preference`;
- «Iniciar viaje» usa el estilo sólido de la app (`--solid`), 48 px y `:active { transform: scale(.97) }`.

- [ ] **Step 1: Escribir las pruebas que fallan.**

```ts
// useTrip.test.ts
it('starts inactive and computes progress from fixes once started', ...)
it('finishes when the journey id changes or becomes null', ...)
// TripBar.test.tsx (tripCopy + render)
it('shows walk to A, then wait at A, then remaining to B', ...)  // 'Camina hasta A' / 'Espera la buseta 12 en A' / 'Faltan ~300 m' + 'para bajarte en B (punto sugerido)'
it('switches to prepare under 150 m and get off under 30 m', ...)
it('shows arrived, weak signal, off route and need-location states', ...)
it('renders 3 stage segments for direct and 5 for transfer', ...)
it('does not change the announcement between two fixes in the same stage', ...)
// App.test.tsx
it('starts a trip from the selected card and finishes back to the same card', ...) // botón 'Iniciar viaje' → region con 'Finalizar viaje'; finalizar → tarjeta aria-pressed=true
it('ends the trip when switching to explore or editing the search', ...)
it('hides the PWA update notice during a trip', ...)
```

- [ ] **Step 2: Ejecutar `npm test`.** Esperado: FAIL en las nuevas.
- [ ] **Step 3: Implementar el hook, la barra, el botón, la conexión en App, el CSS y la sección `trip` en los cuatro idiomas.**
- [ ] **Step 4: Ejecutar `npm test`, `npm run typecheck` y `npm run lint`.** Esperado: PASS.
- [ ] **Step 5: Commit** `feat(trip): start and finish a trip with live distance`

### Task 6: E2E y documentación

**Files:**
- Create: `e2e/network.ts` (mover ahí la fixture `isolatedNetwork` de `e2e/planner.spec.ts` y exportar `test`), `e2e/live-location.spec.ts`
- Modify: `e2e/planner.spec.ts` (importar `test` desde `./network`), `README.md` (sección «Ubicación en vivo»: solo en el dispositivo, sin red, límite de pantalla bloqueada, cómo probar con Playwright)

**Interfaces:**
- Consumes: la UI de las Tasks 4–5. Selectores: `.live-location-dot`, rol `button` con nombre «Iniciar viaje» y «Finalizar viaje», y la región de la barra con `aria-label` = `t.trip.inProgress`.

Fixture: un itinerario directo propio en el spec sobre líneas rectas dentro de la cobertura (caminata de 100 m, buseta de 600 m, caminata de 100 m), servido por `/journeys/options`.

- [ ] **Step 1: Escribir los escenarios** (corren en los proyectos `desktop` y `mobile`):

```ts
test.use({ permissions: ['geolocation'], geolocation: { latitude: ORIGIN.lat, longitude: ORIGIN.lon, accuracy: 10 } })
test('live_dot_and_full_trip', async ({ page, context }) => {
  // punto visible → buscar → Iniciar viaje → 'Camina hasta A'
  // setGeolocation(A) → 'Espera la buseta'; along 300 → /Faltan ~\d+ m/ y 'para bajarte en B'
  // a 20 m de B → 'Bájate aquí (B)'; destino → 'Llegaste a tu destino'
  // Finalizar viaje → vuelve la lista con la alternativa seleccionada; .live-location-dot sigue en 1
})
test('location_denied_keeps_app_working', ...) // permissions: [] → sin punto; plan funciona; botón de ubicación con aria-label de bloqueo
test('no_location_requests_leave_the_device', ...) // isolatedNetwork no registra ninguna petición inesperada durante el viaje
```

- [ ] **Step 2: Ejecutar `npm run test:e2e -- e2e/live-location.spec.ts`.** Esperado: PASS en `desktop` y `mobile`. Ejecutar también `npm run test:e2e` completo: PASS, incluido `geolocation_denied`.
- [ ] **Step 3: Actualizar el README.**
- [ ] **Step 4: Ejecutar `npm run build` y `npm run test:pwa`.** Esperado: PASS.
- [ ] **Step 5: Commit** `test(e2e): cover live location trip`

### Verificación final (manual, usuario)

- Abrir la app en un teléfono real por HTTPS (despliegue de rama en Amplify o túnel) y hacer un recorrido en buseta. Comprobar: punto, seguimiento, cambio de etapa, «Prepárate» y «Bájate aquí», y que al bloquear y desbloquear la pantalla el progreso se reengancha.
