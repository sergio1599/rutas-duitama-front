# Rutas Duitama — Frontend

Interfaz web para planificar viajes en transporte urbano en Duitama. El proyecto contempla el abordaje y descenso flexible a lo largo de los recorridos, con paraderos opcionales cuando existan datos disponibles.

## Estado

El [explorador histórico A3](docs/architecture/2026-10-03-explorador-a3-design.md) permite seleccionar ambos sentidos, explorar su trazado en un mapa, consultar su procedencia y reintentar una carga fallida. Conserva una sola instancia del mapa al cambiar de sentido y ofrece «Ver recorrido completo» para encuadrar la línea.

## Tecnologías

- **Configurado:** React 19, TypeScript 6, Vite 8, Leaflet 1.9, React Leaflet 5, Vitest 5, Playwright Chromium y ESLint 10.
- TanStack Query se contempla para una futura integración HTTP.

Las dependencias directas tienen versiones exactas; `package-lock.json` fija la instalación completa.

## Instalación y comprobación

Usar Node 24 LTS (24.15 o posterior dentro de la familia 24) y npm 12. `.nvmrc` selecciona Node 24. No es necesario disponer del backend para instalar o verificar este repositorio.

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
npm run preview
```

En PowerShell, si un lanzador `npm.ps1` interfiere con los argumentos, usar `npm.cmd`. Comprobar `node --version` y `npm.cmd --version` en el entorno elegido antes de instalar.

`npm run dev` inicia Vite y muestra la dirección local. `npm run build` verifica los datos y TypeScript antes de generar `dist/`. Para alojar bajo un subdirectorio, compilar con `npm run build -- --base=/rutas/` y comprobar con `npm run preview -- --base=/rutas/`; tanto los recursos como las solicitudes de datos respetan esa base.

El selector HTML nativo funciona con teclado y conserva el foco al cambiar. Durante carga o error se ocultan el detalle y el recorrido de la selección anterior, incluso si una respuesta llega tarde. El aviso histórico y la selección permanecen disponibles; los errores permiten un reintento real. Las pruebas de interfaz controlan las respuestas HTTP y ejecutan el hook y el adaptador reales, sin consultar servicios externos.

## Fondo del mapa y pruebas de navegador

El fondo predeterminado usa `https://tile.openstreetmap.org/{z}/{x}/{y}.png` y necesita red. Copiar `.env.example` a `.env.local` para configurar `VITE_TILE_URL` y `VITE_TILE_ATTRIBUTION`; Vite incorpora estos valores al compilar. La atribución es HTML confiable del responsable de la configuración, nunca contenido del GeoJSON. Conservar los créditos exigidos por el proveedor y la atribución de los datos históricos, aunque cambie el fondo. El uso del fondo OSM debe respetar su [política de teselas](https://operations.osmfoundation.org/policies/tiles/).

Si las teselas fallan, el mapa muestra un aviso y conserva la línea, el detalle y los créditos. Una nueva tanda exitosa retira el aviso. No se precargan teselas masivamente ni se descargan para uso offline; no hay service worker.

`npm run test:e2e` compila y arranca su propio preview bajo `/piloto/`, con Chromium en 390×844 y 1280×800 y un worker. Su compilación fija un proveedor de prueba (`https://tiles.a3.test`) y atribución conocida, prevaleciendo sobre variables heredadas o `.env.local` sin editar esos archivos. Intercepta las teselas para servir `e2e/fixtures/tile.png` o simular un error; bloquea y falla ante cualquier otra solicitud externa, sin llamar al servicio público. Verifica sentidos, extremos geográficos, persistencia del mapa, carga inválida/reintento, encuadre, teclado, tamaño y atribución. Las capturas de revisión quedan en `.superpowers/`, ignorada. La revisión visual local comprobó ambos sentidos y el fallo de fondo en móvil/escritorio usando el fondo sintético de prueba.

La compilación y el preview de E2E usan exclusivamente `dist-e2e/`, ignorado por Git. Conservan intacto `dist/`, que sigue siendo la salida de `npm run build` y la entrada de `npm run preview` para producción.

El flujo CI de push/PR usa Node 24, permisos de lectura, instalación limpia, verificaciones de datos/TypeScript/lint, pruebas, compilación y Chromium. No publica ni despliega.

## Datos históricos

**Recorrido histórico de 2016. Operación actual sin confirmar.** A3-1 corresponde a Cerro Pino → San Luis y A3-2 a San Luis → Cerro Pino; Tundama es el operador histórico.

`public/data/a3/` contiene únicamente los dos candidatos derivados, copiados sin transformar sus bytes del commit backend `0e7effadb8d4ee751e5dec7ab3e0c7c0e5c1e90e`. El [manifiesto](public/data/a3/manifest.json) registra origen, commit, SHA256 originales y derivados, fecha y licencia. `npm run verify:data` detecta cambios de bytes o metadatos incompatibles. La atribución y evidencia histórica se conservan en ambos GeoJSON: datos de [OpenStreetMap](https://www.openstreetmap.org/copyright), bajo ODbL.

El adaptador rechaza candidatos vacíos, `needs_review`, de otra ruta o con metadatos y coordenadas inválidos; convierte [longitud, latitud] a [latitud, longitud]. Las solicitudes respetan `import.meta.env.BASE_URL` y admiten cancelación mediante `AbortSignal`. No se consulta GitHub desde el navegador ni se incluyen los puntos originales, paraderos inferidos o credenciales.

Más detalles en [procedencia A3](docs/data/a3-provenance.md).

## Backend y arquitectura

El servicio se desarrolla en el repositorio privado [sergio1599/rutas-duitama-back](https://github.com/sergio1599/rutas-duitama-back).

El diseño de referencia está en [docs/architecture/2026-10-03-rutas-duitama-design.md del backend](https://github.com/sergio1599/rutas-duitama-back/blob/main/docs/architecture/2026-10-03-rutas-duitama-design.md).

La integración se guiará por un contrato OpenAPI que se definirá en el backend. Todavía no hay un contrato publicado ni endpoints implementados que este frontend pueda consumir. Los cambios de contrato deberán coordinarse entre ambos repositorios mediante sus respectivos pull requests.

## Flujo de trabajo

1. Crear una rama de trabajo desde `main` para cada cambio, por ejemplo `feat/mapa` o `docs/instalacion`.
2. Realizar cambios acotados y describir su propósito.
3. Abrir un pull request hacia `main`, indicando los cambios y la validación realizada. Cuando existan scripts de pruebas y compilación, ejecutar los correspondientes antes de solicitar revisión.
4. Revisar e integrar el pull request. Si requiere cambios del backend, enlazar el pull request relacionado y documentar su orden de integración.

El [plan aprobado](docs/plans/2026-10-03-explorador-a3.md) describe las siguientes etapas y sus comprobaciones.
