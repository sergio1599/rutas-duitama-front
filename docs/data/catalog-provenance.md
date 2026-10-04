# Contrato y procedencia del catálogo histórico

**Recorridos históricos de 2016. Operación actual sin confirmar.** Hay 26 códigos de ruta y 52 sentidos; 52 candidatos con línea continua respaldada por evidencia histórica auditada. No se infieren paraderos, conexiones ni vigencia del servicio.

El catálogo y los 52 candidatos se copiaron sin transformar sus bytes de `data/derived/catalog/` en el backend `sergio1599/rutas-duitama-back`, commit `c15f5332add179be9921079f04b0d8975d97fcf8`. El commit de las fuentes originales es `3c09710127d387425898de578a0a91134b2f221e`, del repositorio `jhergon/jhergon.github.io`.

| Archivo | SHA256 de bytes distribuidos |
| --- | --- |
| `catalog.json` | `25b86d8364f25f4867ba35e9ac917b7150cf23212d546025e9427da8f0729c68` |
| `A3-1-candidate.geojson` | `03fd1a06b6512db7364f0cc08806417bb13ce9f76432e14b021b5c2c80928f2f` |
| `A3-2-candidate.geojson` | `f2385871d9d7bc41d0f880a1bc268007d6c2dcff043b14078ffbe81249a72f8e` |

`manifest.json` tiene `schema_version: 1`, `backend: {repository, commit}` y `catalog_sha256`. El catálogo tiene `schema_version: 1`, `source: {repository, commit}` y una lista `routes`. Cada entrada contiene:

- `id`, `route_code` y `direction` (1 o 2), coherentes entre sí y únicos.
- `from`, `to` y `operator`, cadenas o `null`; se muestran como «Sin documentar» cuando faltan.
- `status`: `candidate` o `needs_review`; `operational_validity` siempre `unverified`.
- `reasons`, códigos estables de revisión. La UI traduce los conocidos y muestra un fallback legible para nuevos códigos.
- `source: {name, sha256, timestamp, license}`. Timestamp/licencia pueden ser `null` incluso en candidatos y se muestran como «Sin documentar». El SHA256 solo puede ser `null` para un pendiente con `source_unreadable`; los 52 hashes de producción están presentes. Las declaraciones presentes deben ser válidas; los candidatos siempre requieren hash válido. Fecha o licencia declaradas inválidas se aíslan como pendientes con valores seguros `null` y motivos explicados.
- `geometry: {file, sha256}` para candidatos; `null` para pendientes. El archivo debe ser exactamente `<id>-candidate.geojson`, sin rutas, URLs ni componentes de directorio.

Las entradas se validan antes de seleccionarlas y se ordenan naturalmente por código y sentido. Una identidad desconocida, duplicada, versión incompatible, procedencia distinta, SHA256 inválido o pendiente con geometría rechaza el catálogo completo en el cliente. Una fuente dañada ya se representa como entrada pendiente durante la auditoría backend; no elimina los otros sentidos del catálogo generado.

El navegador valida el SHA256 de los bytes del catálogo contra el manifiesto y el de la geometría elegida contra su entrada. Luego comprueba el formato GeoJSON, una sola Feature LineString, las posiciones, route_id/route_code/direction en ambas ubicaciones, el nombre/hash de origen, fecha/licencia (incluidos los nulos exactos) y la concordancia entre `provenance`, `properties` y evidencia. Convierte `[longitud, latitud]` a `[latitud, longitud]`. Las URLs locales respetan `import.meta.env.BASE_URL`; solo las solicitudes activas pueden producir un estado listo.

`scripts/verify-data.mjs` exporta `verifyData(folder)` para pruebas directas con archivos temporales y conserva una CLI para `npm run verify:data`. Comparte los parsers de catálogo/candidato, calcula SHA256 real con Node y no depende del backend ni de red. El navegador usa WebCrypto, sin sustituir el digest por validaciones de texto.

Los datos proceden de OpenStreetMap bajo ODbL; su evidencia histórica permanece en ambos derivados. Las URLs de evidencia son enlaces explícitos, no solicitudes automáticas. La atribución del fondo se configura por separado. Los nuevos hashes originales corresponden a bytes Git canónicos y pueden diferir de los usados por el antiguo piloto A3 en Windows.

Los 45 resultados automáticos, siete revisiones por ref ausente y snapshots originales se conservan en el [informe backend](https://github.com/sergio1599/rutas-duitama-back/blob/c15f5332add179be9921079f04b0d8975d97fcf8/docs/data/historical-recovery-2026-10-04.md). Todos los hashes de los 52 archivos están en catalog.json; no se presupone operación vigente.
