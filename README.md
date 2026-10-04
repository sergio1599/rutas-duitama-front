# Rutas Duitama — Frontend

Interfaz web para planificar viajes en transporte urbano en Duitama. El proyecto contempla el abordaje y descenso flexible a lo largo de los recorridos, con paraderos opcionales cuando existan datos disponibles.

## Estado

Repositorio en preparación: contiene documentación inicial. La aplicación aún no está implementada; no hay dependencias instalables, scripts de ejecución ni comandos de pruebas definidos.

## Tecnologías

- **Acordado:** React + Vite.
- **Propuesta pendiente de implementación:** TypeScript, Leaflet, React Leaflet y TanStack Query.

La selección de versiones y la configuración del proyecto se realizarán durante la implementación.

## Backend y arquitectura

El servicio se desarrolla en el repositorio privado [sergio1599/rutas-duitama-back](https://github.com/sergio1599/rutas-duitama-back).

El diseño de referencia está en [docs/superpowers/specs/2026-10-03-rutas-duitama-design.md del backend](https://github.com/sergio1599/rutas-duitama-back/blob/main/docs/superpowers/specs/2026-10-03-rutas-duitama-design.md).

La integración se guiará por un contrato OpenAPI que se definirá en el backend. Todavía no hay un contrato publicado ni endpoints implementados que este frontend pueda consumir. Los cambios de contrato deberán coordinarse entre ambos repositorios mediante sus respectivos pull requests.

## Flujo de trabajo

1. Crear una rama de trabajo desde `main` para cada cambio, por ejemplo `feat/mapa` o `docs/instalacion`.
2. Realizar cambios acotados y describir su propósito.
3. Abrir un pull request hacia `main`, indicando los cambios y la validación realizada. Cuando existan scripts de pruebas y compilación, ejecutar los correspondientes antes de solicitar revisión.
4. Revisar e integrar el pull request. Si requiere cambios del backend, enlazar el pull request relacionado y documentar su orden de integración.

Las instrucciones para instalar, ejecutar y verificar la aplicación se añadirán cuando exista su configuración.
