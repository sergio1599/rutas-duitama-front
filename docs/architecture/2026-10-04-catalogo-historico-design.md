# Catálogo histórico — diseño integrado

La etapa amplía el piloto A3 para ofrecer todos los sentidos documentados antes del planificador. El backend audita fuentes y evidencia; el frontend consume el catálogo y derivados locales fijados a un commit, sin recuperar evidencia ni reconstruir geometría en el navegador.

El adaptador valida primero manifiesto, bytes y estructura del catálogo. La identidad de ruta es dinámica y solo se selecciona una entrada validada. Dos selectores HTML nativos muestran códigos en orden natural y los sentidos de la ruta elegida. El arranque prefiere A3-1 o usa el primer sentido; cambiar de código vuelve al primer sentido de ese código. En móvil los controles comparten una fila compacta para preservar la visibilidad inicial del mapa.

`useHistoricalCatalog` separa carga, error con reintento y catálogo listo. `useHistoricalRoute` recibe la entrada elegida y distingue ausencia de selección, carga, error, candidato listo y revisión pendiente. Cada carga tiene identidad propia y AbortController; la guarda de identidad y actividad impide que A→B→A, reintentos o respuestas antiguas reaparezcan. Una entrada pendiente no inicia solicitudes de geometría.

El mapa permanece montado desde la carga del catálogo. Recibe `HistoricalRoute | null`; solo un estado listo de la selección actual produce una línea. Pendiente muestra los metadatos y motivos, con «Sin documentar» para campos nulos y sin convertir una fecha nula a 1970. Carga y error retiran detalles anteriores; pendiente reemplaza esos detalles por su propia ficha.

Se conserva el aviso histórico, enfoque con teclado, encuadre, resize, atribución y tolerancia a errores de teselas. Las pruebas HTTP controladas usan parsers, hooks, WebCrypto y Leaflet reales. Las E2E conservan la salida de producción `dist/`, usan `dist-e2e/`, fijan teselas sintéticas y bloquean solicitudes externas; prueban además un candidato sintético no A3 y revisión pendiente. La revisión visual y la ejecución de navegador de esta etapa requieren un entorno que permita iniciar Chromium.

El [contrato de datos](../data/catalog-provenance.md) define nulabilidad, hashes y commits. No se incorpora API, planificador, geocodificación, horarios, paraderos, credenciales ni despliegue.
