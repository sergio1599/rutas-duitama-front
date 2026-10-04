# Primer frontend: explorador histórico A3

Estado: propuesta para revisión, pendiente de aprobación antes de implementar. Fecha: 3 de octubre de 2026.

## Objetivo

Permitir revisar los dos sentidos históricos de A3 en un mapa desde un teléfono o un computador. Este incremento convierte el piloto de datos en una interfaz verificable y prepara la integración futura sin presentar los candidatos de 2016 como servicio vigente.

Acuerdos previos: React + Vite, repositorios privados separados, abordaje y descenso flexible con paraderos opcionales, y trabajo mediante agentes con revisión. Supuesto de alcance para este incremento: comenzar con el explorador del mapa; la pantalla de origen/destino y la búsqueda de viajes se desarrollarán cuando exista el contrato del planificador.

La [arquitectura compartida](https://github.com/sergio1599/rutas-duitama-back/blob/main/docs/architecture/2026-10-03-rutas-duitama-design.md) permanece en el backend. La auditoría y sus límites se entregan en el [PR A3](https://github.com/sergio1599/rutas-duitama-back/pull/1). Este documento define únicamente el frontend del explorador.

## Alternativas consideradas

1. **Explorador A3 con datos locales, recomendado.** Ofrece un resultado visible sobre los datos auditados y permite probar interacción, adaptación móvil y atribución sin depender de una API todavía inexistente. Exige actualizar explícitamente los archivos cuando cambie el piloto.
2. **Pantalla de origen/destino con resultados de demostración.** Ayuda a discutir el futuro flujo, pero no comprueba un viaje real y requiere distinguir cuidadosamente los ejemplos del resultado de planificación. Se difiere.
3. **Construir primero catálogo HTTP y base de datos.** Acerca el flujo completo, pero amplía este incremento a dos repositorios y una nueva infraestructura. Se difiere a un plan propio.

## Experiencia propuesta

- Encabezado con nombre del proyecto y contexto «Explorador A3».
- Aviso persistente «Recorrido histórico de 2016. Operación actual sin confirmar».
- Selector accesible entre «Cerro Pino → San Luis» y «San Luis → Cerro Pino», con código A3-1/A3-2 y operador histórico Tundama.
- Un mapa que muestra únicamente la línea del sentido elegido. Los extremos pueden identificarse como inicio y fin del recorrido histórico, sin presentarlos como paraderos.
- Acción «Ver recorrido completo» para encuadrar la línea, además de controles normales de zoom.
- Panel textual con sentido, fecha del origen, estado histórico y fuente. La información esencial debe poder leerse sin interpretar el mapa ni distinguir colores.
- Nota breve: las personas hacen la parada y solicitan el descenso a lo largo del recorrido; este visor no determina puntos seguros o permitidos para hacerlo.
- Créditos y enlaces de atribución visibles para el mapa y los datos.

En escritorio, panel lateral y mapa. En móvil, encabezado y selector arriba, mapa y detalle debajo, sin controles ocultos ni desplazamiento horizontal. El selector funciona con teclado y conserva el foco al cambiar. No se interpretan los puntos del GeoJSON original como paraderos, lugares de abordaje o semáforos visibles en este incremento.

## Arquitectura de interfaz

React + TypeScript + Vite, Leaflet con React Leaflet y CSS Modules con variables compartidas. Fijar versiones estables compatibles y lockfile durante la implementación. No se necesita router de páginas, almacenamiento global ni TanStack Query todavía; la arquitectura compartida contempla este último para la integración HTTP futura.

Separar carga y validación de datos, presentación del panel y módulo del mapa. La aplicación controla el identificador del sentido elegido; el mapa recibe coordenadas y etiquetas y no expone objetos Leaflet al estado de React. Mantener una sola instancia de mapa durante los cambios de sentido; actualizar la capa y ajustar sus límites sin reconstruir el mapa. Ante cambios de tamaño, actualizar el tamaño interno del mapa.

El módulo de datos carga archivos locales mediante fetch y convierte GeoJSON [longitud, latitud] al formato del mapa dentro del adaptador. Validar el esquema mínimo, coordenadas finitas dentro de límites, ruta esperada, estado candidate y operación unverified. Un candidato ausente, vacío o needs_review no produce una línea utilizable. La carga distingue petición en curso, error recuperable y datos válidos; ofrecer reintento sin dejar una capa anterior presentada como si fuera el nuevo sentido.

## Datos y trazabilidad

Copiar exclusivamente los candidatos derivados de A3-1/A3-2 del backend revisado a archivos estáticos del frontend. No copiar el repositorio fuente completo, el inventario de puntos ni la geometría actual de OSM. Registrar en un manifiesto el commit del backend de origen, los SHA256 de los archivos copiados, los hashes de los GeoJSON originales y la declaración de licencia. No consultar el repositorio privado de GitHub desde el navegador ni incluir credenciales.

Los archivos conservan sus metadatos de procedencia, evidencia y operación sin verificar. Su publicación dentro de la aplicación no cambia el estado histórico. Las rutas de carga respetan la base de Vite para admitir alojamiento futuro bajo un subdirectorio.

Para el piloto, usar teselas estándar de OpenStreetMap mediante HTTPS, con atribución visible y proveedor configurable. Sin precarga masiva, descarga offline ni service worker que almacene teselas. La carga del fondo requiere red; los fallos de teselas deben mantener legibles el panel, la geometría y un mensaje de fondo no disponible. Las pruebas automatizadas no deben depender de solicitudes al servicio de teselas.

Referencias técnicas: [instalación de React Leaflet](https://react-leaflet.js.org/docs/start-installation/), [configuración y atribución](https://react-leaflet.js.org/docs/start-setup/) y [política de teselas OSM](https://operations.osmfoundation.org/policies/tiles/).

## Fuera de este incremento

Planificación A→B, búsqueda de lugares, geolocalización, tiempos, tarifas, horarios, transbordos, sugerencias de abordaje/descenso, autenticación, edición de rutas, instalación PWA y despliegue. La interfaz no muestra botones de funciones pendientes que aparenten estar disponibles.

## Verificación y aceptación

1. Ambos sentidos muestran la geometría del candidato correspondiente y sus etiquetas, con la advertencia histórica siempre visible.
2. Cambiar rápidamente de sentido no deja geometría o texto desincronizados; el mapa mantiene una sola instancia.
3. Datos vacíos, needs_review, ruta incorrecta, coordenadas inválidas o archivos inaccesibles muestran error y ninguna línea atribuida a ese sentido.
4. El cambio de sentido, reintento y encuadre funcionan con teclado; el detalle textual ofrece la misma información esencial que el mapa.
5. La interfaz se verifica visualmente en móvil y escritorio, incluidos cambios de tamaño y fallo del fondo de teselas.
6. Instalación desde un checkout limpio, TypeScript, lint, pruebas de datos e interacción, compilación y comprobaciones de CI aprobadas.
7. Los derivados coinciden con sus hashes, conservan atribución y no incluyen paraderos inferidos ni afirmaciones de vigencia.

## Siguiente paso

Revisar este diseño y ajustar el alcance si se prefiere empezar por la pantalla de origen/destino. Una vez aprobado, elaborar el plan de implementación en `docs/plans/` y ejecutarlo mediante agentes con revisión, como se acordó. La preparación del diseño no instala dependencias ni crea todavía la aplicación.
