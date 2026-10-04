# Contrato y procedencia del catálogo histórico

**Recorridos históricos de 2016. Operación actual sin confirmar.** Hay 26 códigos de ruta y 52 sentidos; 2 candidatos A3 con línea continua respaldada por evidencia y 50 pendientes sin geometría utilizable. No se infieren paraderos, conexiones ni vigencia del servicio.

El catálogo y los dos candidatos se copiaron sin transformar sus bytes de `data/derived/catalog/` en el backend `sergio1599/rutas-duitama-back`, commit `b0f54f0aad56201d2175f319ec025d6de9f6a419`. El commit de las fuentes originales es `3c09710127d387425898de578a0a91134b2f221e`, del repositorio `jhergon/jhergon.github.io`.

| Archivo | SHA256 de bytes distribuidos |
| --- | --- |
| `catalog.json` | `1e3a07e48df1dc43ebe9e09ff480d3e68837349d7259d70391092b3efe3a2651` |
| `A3-1-candidate.geojson` | `924a17667e601c3204faaa9881396db3cc5aa218d8a189835714859926ace740` |
| `A3-2-candidate.geojson` | `7b58a56f65655e93f5ac260b9280cb4656e091237852450b825d9eb6ca327631` |

`manifest.json` tiene `schema_version: 1`, `backend: {repository, commit}` y `catalog_sha256`. El catálogo tiene `schema_version: 1`, `source: {repository, commit}` y una lista `routes`. Cada entrada contiene:

- `id`, `route_code` y `direction` (1 o 2), coherentes entre sí y únicos.
- `from`, `to` y `operator`, cadenas o `null`; se muestran como «Sin documentar» cuando faltan.
- `status`: `candidate` o `needs_review`; `operational_validity` siempre `unverified`.
- `reasons`, códigos estables de revisión. La UI traduce los conocidos y muestra un fallback legible para nuevos códigos.
- `source: {name, sha256, timestamp, license}`. Timestamp/licencia pueden ser `null` en pendientes. El SHA256 solo puede ser `null` para un pendiente con `source_unreadable`; los 52 hashes de producción están presentes. Los candidatos requieren fecha, licencia y hash válidos.
- `geometry: {file, sha256}` para candidatos; `null` para pendientes. El archivo debe ser exactamente `<id>-candidate.geojson`, sin rutas, URLs ni componentes de directorio.

Las entradas se validan antes de seleccionarlas y se ordenan naturalmente por código y sentido. Una identidad desconocida, duplicada, versión incompatible, procedencia distinta, SHA256 inválido o pendiente con geometría rechaza el catálogo completo en el cliente. Una fuente dañada ya se representa como entrada pendiente durante la auditoría backend; no elimina los otros sentidos del catálogo generado.

El navegador valida el SHA256 de los bytes del catálogo contra el manifiesto y el de la geometría elegida contra su entrada. Luego comprueba el formato GeoJSON, una sola Feature LineString, las posiciones, el nombre/hash de origen, fecha/licencia y la concordancia entre `provenance`, `properties` y evidencia. Convierte `[longitud, latitud]` a `[latitud, longitud]`. Las URLs locales respetan `import.meta.env.BASE_URL`; solo las solicitudes activas pueden producir un estado listo.

`scripts/verify-data.mjs` exporta `verifyData(folder)` para pruebas directas con archivos temporales y conserva una CLI para `npm run verify:data`. Comparte los parsers de catálogo/candidato, calcula SHA256 real con Node y no depende del backend ni de red. El navegador usa WebCrypto, sin sustituir el digest por validaciones de texto.

Los datos proceden de OpenStreetMap bajo ODbL; su evidencia histórica permanece en ambos derivados. Las URLs de evidencia son enlaces explícitos, no solicitudes automáticas. La atribución del fondo se configura por separado. Los nuevos hashes originales corresponden a bytes Git canónicos y pueden diferir de los usados por el antiguo piloto A3 en Windows.
