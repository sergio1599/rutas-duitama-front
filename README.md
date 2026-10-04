# Rutas Duitama — Frontend

Interfaz web para planificar viajes en transporte urbano en Duitama. El proyecto contempla el abordaje y descenso flexible a lo largo de los recorridos, con paraderos opcionales cuando existan datos disponibles.

## Estado

Primera etapa del [explorador histórico A3](docs/architecture/2026-10-03-explorador-a3-design.md): datos derivados locales, adaptador validado y herramientas instalables. La pantalla y el mapa están pendientes; todavía no hay una aplicación ejecutable.

## Tecnologías

- **Configurado:** React 19, TypeScript 6, Vite 8, Vitest 5 y ESLint 10.
- **Siguiente etapa:** Leaflet y React Leaflet para el mapa. TanStack Query se contempla para una futura integración HTTP.

Las dependencias directas tienen versiones exactas; `package-lock.json` fija la instalación completa.

## Instalación y comprobación

Usar Node 24 LTS (24.15 o posterior dentro de la familia 24) y npm 12. `.nvmrc` selecciona Node 24. No es necesario disponer del backend para instalar o verificar este repositorio.

```sh
npm ci
npm test
npm run verify:data
npm run typecheck
npm run lint
```

En PowerShell, si un lanzador `npm.ps1` interfiere con los argumentos, usar `npm.cmd`. Comprobar `node --version` y `npm.cmd --version` en el entorno elegido antes de instalar.

Los scripts `dev` y `build` están configurados para la siguiente etapa. `build` verifica los datos y TypeScript antes de compilar con Vite; necesita el `index.html` y el punto de entrada React que todavía no están implementados.

## Datos históricos

**Recorrido histórico de 2016. Operación actual sin confirmar.** A3-1 corresponde a Cerro Pino → San Luis y A3-2 a San Luis → Cerro Pino; Tundama es el operador histórico.

`public/data/a3/` contiene únicamente los dos candidatos derivados, copiados sin transformar sus bytes del commit backend `0e7effadb8d4ee751e5dec7ab3e0c7c0e5c1e90e`. El [manifiesto](public/data/a3/manifest.json) registra origen, commit, SHA256 originales y derivados, fecha y licencia. `npm run verify:data` detecta cambios de bytes o metadatos incompatibles. La atribución y evidencia histórica se conservan en ambos GeoJSON: datos de [OpenStreetMap](https://www.openstreetmap.org/copyright), bajo ODbL.

El adaptador rechaza candidatos vacíos, `needs_review`, de otra ruta o con metadatos y coordenadas inválidos; convierte [longitud, latitud] a [latitud, longitud]. Las solicitudes respetan `import.meta.env.BASE_URL` y admiten cancelación mediante `AbortSignal`. No se consulta GitHub desde el navegador ni se incluyen los puntos originales, paraderos inferidos o credenciales.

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
