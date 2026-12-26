# Rutas Duitama — Frontend

El código original de este repositorio se distribuye bajo la [licencia MIT](LICENSE). Los datos históricos derivados de OpenStreetMap mantienen su atribución y su [licencia ODbL](https://www.openstreetmap.org/copyright).

Rutas Duitama ayuda a quienes se mueven en buseta por Duitama a explorar recorridos y comparar opciones entre dos lugares. El planificador muestra alternativas directas y con un transbordo, con la distancia estimada a pie. [Abrir la aplicación](https://rutas-duitama-front.amplify.app/)

## Despliegue y costes

El frontend React y Vite se publica en AWS Amplify Gen 3 desde `main`. Amplify ejecuta `npm ci` y `npm run build`, y publica `dist`. El navegador consulta la API del planificador en API Gateway, que envía las solicitudes a Lambda. El backend se despliega desde su propio repositorio mediante GitHub Actions. [Repositorio y configuración del backend](https://github.com/sergio1599/rutas-duitama-back/blob/main/infra/aws-lambda-deployment.md)

La cuenta usa **Amplify Basic (USD 0 al mes)** con los excedentes desactivados. El 10 de diciembre de 2026, el ciclo de Amplify registraba 150,6 de 18.000 segundos de vCPU y 315 de 1.000.000 solicitudes. Cost Explorer mostraba USD 0 de gasto estimado para la cuenta del 1 al 9 de diciembre, sin desglose por servicio. Ese valor corresponde al periodo observado. Lambda, API Gateway y CloudWatch se facturan aparte según su consumo. [Precios de Amplify](https://aws.amazon.com/amplify/pricing/) · [Lambda](https://aws.amazon.com/lambda/pricing/) · [API Gateway](https://aws.amazon.com/api-gateway/pricing/) · [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/)

La clave de OpenRouteService se configura solo en el backend. El frontend recibe la URL pública de la API y una clave de navegador de Google Maps restringida a los dominios de la app. El catálogo histórico deriva de OpenStreetMap y se atribuye bajo ODbL. [Procedencia del catálogo](docs/data/catalog-provenance.md) · [Licencia de datos de OpenStreetMap](https://www.openstreetmap.org/copyright)

Catálogo de recorridos históricos urbanos de Duitama. Permite consultar 26 rutas y 52 sentidos, seleccionar ruta y sentido con controles nativos y explorar los trazados que cuentan con evidencia suficiente.

**Recorrido histórico de 2016. Operación actual sin confirmar.** La entrega contiene los 52 sentidos de las 26 rutas con geometría histórica auditada: 45 recuperados automáticamente y siete con revisión documentada de identidad por `ref` ausente. El explorador sigue admitiendo pendientes sin dibujar líneas ni descargar geometría; sus regresiones usan fixtures explícitas. Los datos ausentes se muestran como «Sin documentar».

## Desarrollo y comprobación

Usar Node 24 LTS (24.15 o posterior dentro de la familia 24) y npm 12. `.nvmrc` selecciona Node 24. Las dependencias directas tienen versiones exactas y `package-lock.json` fija la instalación completa. No se necesita un checkout del backend para compilar ni verificar los datos.

```sh
npm ci
npm run dev
npm test
npm run verify:data
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:pwa
npm run preview
```

En PowerShell puede usarse `npm.cmd` si `npm.ps1` interfiere con los argumentos. Para alojar bajo un subdirectorio, compilar con `npm run build -- --base=/rutas/` y comprobar con `npm run preview -- --base=/rutas/`; los recursos y las solicitudes de datos respetan esa base.

La selección inicial es A3-1 cuando existe; de lo contrario, el primer sentido en orden natural. Cambiar la ruta selecciona su primer sentido disponible, 1 antes de 2. El mapa conserva una sola instancia y una sola línea. Carga, error o revisión pendiente retiran el trazado anterior; una respuesta tardía no lo restaura. Hay reintentos separados para catálogo y geometría. Un catálogo vacío muestra un estado explícito y el mapa sin línea.

## Arranque local con la API

Para que funcionen la búsqueda de lugares y los viajes, el frontend necesita el backend en marcha (ver «Arranque local de la API» en [rutas-duitama-back](https://github.com/sergio1599/rutas-duitama-back)). Sin la API el explorador de recorridos históricos sigue funcionando.

1. `npm ci`
2. Crea `.env.local` (ignorado por Git) a partir de `.env.example`:

   ```sh
   VITE_API_BASE_URL=http://127.0.0.1:8000/
   VITE_GOOGLE_PLACES_KEY=<tu clave de navegador de Google Maps>
   ```

3. `npm run dev` y abre http://localhost:5173/.

- `VITE_API_BASE_URL` debe apuntar a la API; el backend debe permitir el origen del frontend en `API_ALLOWED_ORIGINS` (`http://localhost:5173`). Si entras por `127.0.0.1` en vez de `localhost`, agrégalo allí.

Para probar Google Maps y el autocompletado de lugares en local, guarda
`GOOGLE_MAPS_DEMO_KEY` en `.env.local` y arranca con `npm run dev`. La clave
demo se usa solo en desarrollo. Para activar Google en un build de producción,
configura `VITE_GOOGLE_PLACES_KEY` con una clave de navegador limitada al
dominio del frontend en Amplify. Habilita Maps JavaScript API para el mapa,
Places API (New) para las sugerencias y coordenadas, y Places UI Kit para
la tarjeta de detalles. Google contabiliza por separado las cargas del mapa,
el uso de Places API y la tarjeta Advanced Place Details. El buscador de
la API del proyecto sigue disponible si Google Places falla o no se configura. Si
`VITE_API_BASE_URL` está vacío en desarrollo, Vite envía las solicitudes
del planificador al backend local en el puerto 8000.
- Vite lee las variables al arrancar. **Reinicia `npm run dev` tras cambiar `.env.local`**. En Amplify, haz un nuevo despliegue para incorporar los valores al build.
- `ORS_API_KEY` pertenece solo al backend; nunca la pongas en variables `VITE_`.

## Datos locales y contrato

`public/data/catalog/` contiene el catálogo completo y los 52 GeoJSON candidatos, copiados byte por byte del backend `sergio1599/rutas-duitama-back`, commit `8d70082d0cfc083880a9472f35d4f37b9e6bc387`. El [manifiesto](public/data/catalog/manifest.json) fija ese commit y el SHA256 del catálogo. La fuente original es `jhergon/jhergon.github.io`, commit `3c09710127d387425898de578a0a91134b2f221e`; es un commit distinto del de implementación backend.

El navegador primero valida el manifiesto y el SHA256 de los bytes del catálogo mediante WebCrypto. Solo pide la geometría del candidato seleccionado y valida su SHA256, identidad, procedencia, evidencia, fecha, licencia y coordenadas contra la entrada elegida. Los nombres de geometría son basenames seguros `<id>-candidate.geojson`. La aplicación no pide todos los trazados al abrirse; el service worker de la PWA guarda en caché la copia distribuida con cada versión (ver «Aplicación instalable y modo sin conexión»). No se consulta GitHub desde el navegador y no se incluyen credenciales, paraderos inferidos ni geometría inventada.

`npm run verify:data` aplica la validación compartida y comprueba los archivos locales sin red. Detecta modificaciones de bytes o procedencia incompatible. Las reglas `.gitattributes` conservan los bytes hashados en Windows. La antigua carpeta de datos del piloto A3 se sustituyó por el catálogo; las geometrías actuales usan hashes de fuentes Git canónicas, no los hashes de copias antiguas convertidas a CRLF.

Consultar el [contrato y procedencia](docs/data/catalog-provenance.md) y el [diseño del catálogo](docs/architecture/2026-10-04-catalogo-historico-design.md). El [diseño del piloto A3](docs/architecture/2026-10-03-explorador-a3-design.md) conserva el contexto de la primera etapa.

## Mapa y pruebas

Con la clave de Google configurada, el mapa interactivo usa Maps JavaScript API
y sigue el tema claro u oscuro de la aplicación. Los trazados de bus y las
caminatas vienen del catálogo histórico y del planificador del proyecto.
El catálogo puede mostrar su geometría con Leaflet sin conexión. Leaflet
también se usa en instalaciones sin clave de Google.

En instalaciones sin la clave de Google, Leaflet usa OpenStreetMap como fondo con conexión. En esa configuración, `VITE_CARTO_BASEMAPS_KEY` permite usar Positron en tema claro y Dark Matter en modo oscuro. Puedes limitar la clave a los dominios de la aplicación desde el panel de CARTO.

Un `VITE_TILE_URL` explícito tiene prioridad sobre CARTO. Si despliegas con un proveedor alternativo, configura también sus créditos en `VITE_TILE_ATTRIBUTION`. Vite incorpora estos valores al compilar. La aplicación muestra los créditos de OpenStreetMap y, cuando corresponde, de CARTO. La atribución HTML procede de la configuración del responsable del despliegue. Si las teselas fallan, un aviso acompaña a la línea, el detalle y la atribución. Una tanda exitosa o un cambio de fondo retira el aviso. Las teselas nunca se guardan en la caché del service worker.

Las pruebas de interfaz ejecutan el hook, el adaptador, WebCrypto y Leaflet reales con respuestas HTTP controladas. Cubren selección dinámica, pendientes sin geometría, nulabilidad, errores/reintentos y cambios rápidos A→B→A con respuestas tardías.

`npm run test:e2e` compila y arranca su propio preview bajo `/piloto/`, en Chromium 390×844 y 1280×800, con un worker. Usa exclusivamente `dist-e2e/`, conservando `dist/`. Fija teselas de prueba de `https://tiles.a3.test`, sirve el PNG local o simula fallos y bloquea cualquier otra solicitud externa. Conserva las ocho comprobaciones del piloto (cuatro casos en dos tamaños) y añade un candidato sintético distinto de A3 y transiciones candidato→pendiente. Las fixtures sintéticas no se distribuyen como datos históricos. Las capturas quedan bajo `.superpowers/`, ignorada.

Validación local de este incremento con Node 24: 117 pruebas unitarias y los 14 escenarios Playwright pasan; tipos, lint, verificación de datos y build estándar pasan. Tras resolver las restricciones iniciales de ejecución, se generaron capturas y se revisó A3-1 en escritorio y móvil con teselas fixture. Los resultados de CI se comprueban por separado en GitHub.

## Aplicación instalable y modo sin conexión

Rutas Duitama es una PWA. `public/manifest.webmanifest` usa `id`, `start_url` y `scope` relativos (`./`), así que la instalación respeta la base de Vite, sea la raíz o un subdirectorio como `/piloto/`. Los iconos PNG (192 y 512 px `any`, 512 px `maskable` con margen seguro y 180 px para iOS) se generan desde `public/buseta.svg` con `node scripts/generate-icons.mjs`: buseta blanca sobre un degradado de grafito a negro, al estilo de los iconos oscuros de iOS. iOS guarda el icono al añadir la app a la pantalla de inicio; para ver uno nuevo hay que eliminarla y volver a añadirla. Chrome en Android lo actualiza por su cuenta.

**Instalar.** El botón «Instalar app» del encabezado (dentro del menú en móvil) usa el diálogo nativo cuando el navegador lo ofrece (Chrome, Edge, Samsung Internet). Si no lo ofrece, muestra los pasos para cada plataforma:
- **iPhone o iPad, con cualquier navegador desde iOS 16.4:** Compartir, en la barra inferior de Safari o en la barra de direcciones o el menú ⋯ de Chrome, Edge o Firefox. Luego «Agregar a pantalla de inicio».
- **Android sin diálogo nativo (Firefox, otros navegadores o Chrome antes de ofrecerlo):** menú ⋮ → «Instalar app» o «Agregar a la pantalla principal».
- **Mac con Safari 17 o posterior:** Archivo → «Añadir al Dock».

El botón no aparece en Firefox de escritorio, que no instala apps web, ni cuando la app ya está instalada. La barra de estado usa el color del encabezado (`theme-color`) y sigue el tema elegido en la app.

**Sin conexión.** Tras una primera visita completa con internet, la app abre sin red y muestra las 26 rutas, sus 52 sentidos, detalles y trazados, también los que no se habían abierto. Los datos pasan las mismas validaciones SHA256. El plano de fondo puede faltar; la atribución y el aviso de vigencia se mantienen. La búsqueda de lugares y de viajes requiere conexión: el formulario sigue editable, no envía solicitudes (tampoco la etiqueta «Cerca de…» de un punto del mapa o de la ubicación) y reintenta al volver la red sin reescribir los lugares. Sin red solo abre la URL inicial de la app (`/piloto/`, con barra final); otras rutas no se sirven. La primera visita sin red y la reapertura tras borrar los datos del sitio dependen del navegador.

**Qué se guarda.** `scripts/pwa-build.ts` es un complemento local de Vite que, al terminar el build, genera `sw.js` con la lista ordenada de archivos del build (HTML, JS y CSS con huella, iconos, manifiesto, SVG y catálogo) y una versión derivada del SHA256 de esos bytes y de la plantilla `src/pwa/sw.js`. Excluye mapas fuente y archivos de prueba. `sw.js` también incluye el SHA256 de cada archivo. El worker rechaza cualquier copia distinta, por ejemplo una reescritura SPA que devuelva `index.html` o una copia vieja del CDN, y en ese caso no instala la versión. Medido el 2026-12-10: 63 archivos, unos 1,95 MiB (catálogo 933 KiB, JS 506 KiB, CSS 543 KiB). La caché lleva el scope en el nombre. Si falla una descarga, la versión nueva no se activa y sigue la anterior. El worker solo atiende GET de esa lista y la navegación al inicio de la app. No intercepta solicitudes POST, la API, las teselas de CARTO u OpenStreetMap, otros orígenes ni rutas desconocidas. El worker se registra solo en builds de producción, después del evento `load`, para no competir con la primera carga. Si el registro falla, la web sigue funcionando. En Amplify, la regla de reescritura SPA no debe afectar a `.webmanifest`, `.geojson` ni `sw.js`. Comprobado el 2026-12-10: un archivo inexistente responde 404. Amplify sirve todo con `Cache-Control: public, max-age=3, s-maxage=31536000, stale-while-revalidate=31536000` e invalida su CDN en cada despliegue. El Amplify actual no permite cambiar encabezados en un sitio estático (`customHttp.yml` y los encabezados de la consola no se aplican), y no hace falta: el registro usa `updateViaCache: 'none'`, así que el navegador consulta `sw.js` sin su caché HTTP; el precache se descarga con `cache: 'reload'` y se verifica por SHA256; y el worker entrega `index.html` en la navegación.

**Actualizar.** Cuando hay una versión nueva aparece «Actualización disponible». La página nunca se recarga sola. Al pulsar «Actualizar», si hay otra pestaña de la app abierta se pide cerrarla para no mezclar catálogos de dos versiones. El worker pregunta a cada pestaña a qué registro pertenece, así que una pestaña de otro despliegue en el mismo origen (por ejemplo `/piloto/` junto a la raíz) no cuenta. Una pestaña que no responde en medio segundo sí cuenta. Si la versión en espera se descarta, el aviso desaparece o pasa a la versión más nueva. Con una sola pestaña, la versión nueva se activa, la página se recarga una vez y se borran las cachés antiguas de ese scope.

**Pruebas.** `npm run test:pwa` compila `dist-pwa-e2e/` con base `/piloto/`, abre un preview en el puerto 4176 y ejecuta `e2e/pwa.spec.ts` con service workers permitidos, en 1280×800 y 390×844. Cubre manifiesto e iconos, reapertura sin red con un recorrido no abierto, atribución sin teselas, contenido de Cache Storage, rutas y orígenes excluidos, precache fallido o con contenido incorrecto, planificador sin red, rechazo de instalación, ayuda de iOS con teclado y actualización con dos pestañas. Para simular un build nuevo, la prueba reescribe `dist-pwa-e2e/sw.js` y lo restaura al terminar. `npm run test:e2e` mantiene los workers bloqueados y excluye esa especificación.

**Retirada.** Borrar `sw.js` no basta: los clientes instalados conservan el worker anterior. Para retirar la PWA hay que publicar en el mismo scope un `sw.js` que no intercepte solicitudes, borre las cachés `rutas-duitama:<scope>:*` y llame a `self.registration.unregister()`.

**Verificado y pendiente (2026-12-10).** Con Node 24.24.0 y npm 12.2.3, en Chromium de Playwright 1.63 (escritorio y viewport móvil emulado), pasan 361 pruebas unitarias, 50 escenarios de `test:e2e` y 29 de `test:pwa`; lint y build también pasan. Chromium sin interfaz no reportó errores de instalabilidad en la raíz ni en `/piloto/`. Son pruebas en Chromium de escritorio: **falta instalar la app en un Android real con Chrome y en un iPhone real con Safari**, abrirla en modo standalone y confirmar que muestra el catálogo sin internet. También falta probarla en un preview HTTPS de Amplify: enlace y MIME del manifiesto (`application/manifest+json`) y del worker (`text/javascript`), scope, URL inicial, actualización y errores de API.

## Ubicación en vivo

El punto azul y el modo «Iniciar viaje» usan la geolocalización del navegador (`watchPosition`) y la procesan solo en este dispositivo:

- **Solo en el dispositivo.** La posición vive en memoria. No se envía a ningún servidor, no se escribe en `localStorage`, `sessionStorage` ni caché, y no se registra en consola. El cálculo de distancia restante, etapa y avisos («Prepárate», «Bájate aquí») se hace en el cliente con la geometría del viaje ya recibida.
- **Sin red.** No añade ninguna solicitud al backend. Con el viaje ya planeado, el seguimiento sigue funcionando sin conexión; solo faltarían las teselas del mapa.
- **Pantalla bloqueada.** Los navegadores web pausan la geolocalización con la pantalla bloqueada o la pestaña en segundo plano y no hay API estándar para evitarlo. Al volver, el seguimiento se reengancha con la siguiente lectura. Con la pantalla apagada no recibirás avisos. Si se necesita seguimiento continuo, haría falta una app nativa.
- **Permisos.** Si la ubicación está bloqueada, la app sigue funcionando sin punto; el botón del mapa explica cómo activarla. La ubicación exige un contexto seguro (HTTPS o `localhost`).
- **Pruebas con Playwright.** `e2e/live-location.spec.ts` concede el permiso (`permissions: ['geolocation']`), fija una posición inicial y la mueve con `context.setGeolocation(...)` a lo largo de un itinerario recto (caminata, buseta, caminata). Comprueba el punto, cada etapa de la barra de viaje, la ausencia de solicitudes de ubicación hacia fuera y el caso de permiso denegado. `e2e/network.ts` contiene la fixture `isolatedNetwork` compartida con `planner.spec.ts`. `npm run test:e2e -- e2e/live-location.spec.ts` ejecuta solo esa especificación.

## Idiomas

La interfaz está en español (predeterminado), inglés, francés y portugués. El selector del encabezado (globo + código) cambia el idioma al instante y guarda la elección en `localStorage` (`rutas-duitama-language`). Sin elección guardada se usa el primer idioma compatible del navegador y, si no hay ninguno, español. `<html lang>` sigue al idioma activo.

Los textos viven en `src/i18n/messages/`: `es.ts` define las claves y el tipo `Messages`; `en.ts`, `fr.ts` y `pt.ts` deben cubrir todas (una prueba lo verifica). Los componentes usan `useI18n()` y el código fuera de React usa `messages()`. No se traducen nombres de lugares, códigos de ruta, operadores, títulos de documentos oficiales ni los diagnósticos técnicos de integridad de datos. Las pruebas unitarias fijan el español en `src/test/setup.ts` y Playwright usa `locale: 'es-CO'`.

## Alcance y flujo

React 19, TypeScript 6, Vite 8, Google Maps JavaScript API, Leaflet 1.9, React Leaflet 5, Vitest 5 y Playwright. El frontend busca lugares con Google Places y consulta el backend para calcular viajes con tramos a pie y en bus. Horarios, operación vigente y paraderos siguen sin verificar.

Los cambios backend y frontend se revisan en sus respectivos repositorios mediante PR hacia `main`; este incremento no integra ni despliega automáticamente. El abordaje y descenso flexible se explica como contexto histórico sin inferir puntos seguros o permitidos.

La prueba de datos distribuidos comprueba los 52 archivos reales. Un escenario de navegador recorre los 52 sentidos en cada viewport; las pruebas de pendientes usan un catálogo mixto explícito para conservar esas regresiones aunque la entrega ya no tenga pendientes geométricos.

Verificación integrada del 2026-10-04: 157 pruebas unitarias y 28 escenarios Playwright pasan; tipos, lint, datos y build pasan. El navegador conectado a la API local real obtuvo cinco lugares y tres alternativas. Consultar [evidencia y límites](docs/data/direct-planner-verification.md); las respuestas conservan los estados sin verificar. La configuración pública VITE_API_BASE_URL apunta a la API (predeterminado http://127.0.0.1:8000/); ORS_API_KEY permanece exclusivamente en el backend. Publicación y CI pendientes del controlador.
