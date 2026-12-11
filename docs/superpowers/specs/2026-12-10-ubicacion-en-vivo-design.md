# Ubicación en vivo y viaje en curso

Estado: diseño aprobado por el usuario («Si, está bien para mi»). Fecha: 10 de diciembre de 2026. Rama: `feat/ubicacion-en-vivo`.

## Intención

Quien viaja en buseta por Duitama quiere ver en el mapa dónde está y saber si ya casi le toca bajarse. La app mostrará un punto azul que se actualiza en tiempo real con la ubicación del dispositivo, como Google Maps, Moovit o Apple Maps. Al iniciar un viaje sugerido, una barra indicará cuánto falta para el siguiente punto del itinerario, en especial para el punto de bajada B.

## Metas

1. El punto azul aparece al abrir la app, sin botón previo, en Planificar y en Explorar. Incluye círculo de precisión.
2. Botón **Iniciar viaje** en la alternativa elegida y botón **Finalizar viaje** durante el viaje.
3. Durante el viaje: mapa casi a pantalla completa en móvil, cámara que sigue al usuario y barra inferior con la distancia restante al siguiente punto, medida a lo largo del recorrido.
4. Todo se calcula en el navegador. Ninguna consulta nueva al backend.

## No metas

- Avisos con vibración, sonido o notificación al acercarse (opción C). Se aplazan para una futura app nativa (React Native o similar), porque una web o PWA deja de recibir ubicación con la pantalla bloqueada o en segundo plano.
- Mantener la pantalla encendida (Wake Lock).
- Brújula u orientación del dispositivo (cono de dirección).
- Guardar el viaje en curso al recargar la página, o la ubicación en cualquier almacenamiento.
- Tiempo estimado de llegada.

## Anti-metas

- La ubicación nunca sale del dispositivo: no se envía al backend, a analítica ni a terceros, y no se guarda.
- No presentar el punto B como paradero oficial. Los recorridos son históricos (2016), con operación sin confirmar, y B es un punto sugerido. Los textos lo dicen así.
- Si se niega el permiso, nada se rompe: planificar y explorar funcionan igual que hoy.

## Enfoques considerados (decidido por el usuario)

1. **Estilo Google Maps / Moovit (elegido).** Iniciar viaje va dentro de la tarjeta expandida de la alternativa elegida y, en móvil, también junto a «Editar búsqueda / Ver mapa». Al iniciar, el mapa ocupa la pantalla y una barra inferior muestra la distancia restante y el botón Finalizar. Se elige porque inicia justo donde se escoge la ruta y deja Finalizar siempre a mano.
2. Botón flotante «Ir» sobre el mapa, estilo Waze. Se descarta porque se amontona con «Ver alternativas», el control de centrar y los créditos del mapa, porque no deja claro cuál alternativa inicia y porque deja Finalizar como una X pequeña.
3. Botones dentro de la tarjeta «Tu viaje». Se descarta porque la tarjeta y la lista siguen ocupando pantalla durante el viaje y el mapa queda pequeño.

Referencia visual de la opción 1 (pantallas 1A y 1B): https://claude.ai/artifact/GsjBVXWDCrunn9mrSASnLp

## Restricciones

- Geolocation API (`navigator.geolocation.watchPosition`). Exige contexto seguro: Amplify sirve HTTPS y `localhost` también cuenta como seguro.
- Con la pantalla bloqueada o la app en segundo plano, el navegador congela la página y deja de entregar posiciones. Al volver, las lecturas se reanudan.
- iOS Safari puede volver a pedir el permiso en cada visita. Lo controla el sistema.
- El GPS dentro de una buseta tiene una precisión de 10 a 50 m.
- Leaflet 1.9 y react-leaflet 5 con una sola instancia de mapa compartida por los dos modos. Hay que conservarla.
- Cuatro idiomas (`es`, `en`, `fr`, `pt`). Todo texto nuevo va en los cuatro.
- Se respeta `prefers-reduced-motion` como el resto de la app.
- Cobertura documentada en `JourneyForm.tsx`: lat 5.755–5.877, lon −73.098 – −72.982. Conviene extraerla a una constante compartida.

## Diseño

### 1. Ubicación en vivo (todos los modos)

- Al montar la app se inicia `watchPosition`. El navegador muestra su aviso de permiso la primera vez.
- Si la Permissions API indica `denied`, no se llama a `watchPosition` al cargar y se espera a que la persona toque el control de ubicación.
- Estados: `idle | locating | active | denied | unavailable | error`. Cada lectura guarda `{ lat, lon, accuracy, timestamp }`.
- Se usa `enableHighAccuracy: true` solo durante un viaje; fuera del viaje, `false`. Al iniciar o finalizar el viaje, la vigilancia se reinicia con la opción correspondiente.
- Si el documento queda oculto, se detiene la vigilancia y se reinicia al volver visible. Así se evitan lecturas viejas acumuladas.
- **Punto en el mapa:** círculo azul de unos 18 px con borde blanco y halo de precisión con radio igual a `accuracy` en metros (`L.circle`). No pulsa ni se anima. Se dibuja por encima de las líneas de ruta y por debajo de los pines A/B/O/D.
  - *Enmienda (10 de diciembre de 2026):* el punto se dibuja por encima de los pines y el halo de precisión sigue por debajo. Al bajarse, la persona está sobre B y el pin la tapaba por completo justo cuando más necesita verse.
- **Cámara al entrar:** con la primera lectura válida, el mapa se centra en el usuario solo si está dentro de la cobertura y no hay alternativa ni recorrido dibujado. Fuera de cobertura, el punto se dibuja sin mover la cámara.
- **Control «Mi ubicación»** (44 px, debajo del control Centrar existente). Centra en el punto y, si no hay permiso o hubo error, vuelve a pedir la ubicación. Si el permiso está denegado, el estado accesible explica cómo activarlo en el navegador.
- Pista del permiso: el texto «El punto azul eres tú» aparece en el mapa la primera vez que llega una ubicación y desaparece pronto (opcional, a criterio del implementador).

### 2. Iniciar viaje

- Botón principal «Iniciar viaje» al final de la tarjeta expandida de la alternativa seleccionada (`JourneyResults`). En móvil aparece además en `sheetActions` cuando hay resumen de viaje.
- Iniciar sin permiso de ubicación está permitido. La barra lo indica y ofrece reintentar.
- Al iniciar:
  - en móvil se activa la vista de viaje: el mapa casi a pantalla completa y la barra de viaje abajo, sin formulario ni lista;
  - la cámara hace zoom a ~17 sobre el usuario y entra en modo seguir;
  - el foco pasa a la barra de viaje.
- En escritorio la barra de viaje reemplaza la lista de alternativas en la columna izquierda. El mapa sigue a la derecha.

### 3. Barra de viaje

Contenido de arriba abajo:

1. Distintivo de la ruta (colores del operador, como `routePill`) y etapa actual. Ejemplos: «Camina hasta A», «En la buseta · Ruta 12, sentido 1», «Camina al destino».
2. Distancia grande con números tabulares: «Faltan ~350 m» y debajo «para bajarte en B (punto sugerido)». El texto cambia según la etapa.
3. Barra de etapas: 3 segmentos en viaje directo y 5 con transbordo. Marca las etapas hechas, la actual (con avance proporcional) y las pendientes, con etiquetas cortas.
4. Botón «Finalizar viaje», secundario (contorno), de ancho completo y 48 px de alto.

La distancia vive en una región `aria-live="polite"` que solo anuncia cambios de etapa y umbrales (por ejemplo 150 m), no cada lectura.

### 4. Etapas y distancia (cálculo en el front)

- El itinerario se convierte en una secuencia de tramos: `legs` del contrato. Directo: caminar → buseta → caminar. Con transbordo: caminar → buseta 1 → caminar → buseta 2 → caminar.
- Objetivo de cada tramo: su punto final. A para la primera caminata, B (o 1) al final de la buseta, 2 tras la caminata de transbordo y D al final.
- Con cada lectura se proyecta la posición sobre la geometría del tramo actual (coordenadas `[lon, lat]`, distancias geodésicas en metros):
  - `restante = longitud del tramo − distancia acumulada hasta la proyección`;
  - el avance de la barra es `acumulada / longitud`.
- Avance de etapa, solo hacia adelante para evitar saltos por ruido:
  - se pasa al siguiente tramo cuando el restante baja de 30 m, o
  - cuando la posición queda a menos de 40 m del tramo siguiente y más cerca de él que del actual.
- **Avance dentro del tramo solo hacia adelante.** Los recorridos históricos dan vueltas y repiten calles, y proyectar sobre la línea completa haría saltar el restante cientos de metros. Cada lectura se proyecta solo en una ventana que empieza un poco antes del último avance (~50 m de tolerancia hacia atrás por ruido) y llega hasta ~400 m más adelante. Si nada en la ventana queda a menos de 75 m, rige la regla de fuera de ruta. Ir en sentido contrario por una calle compartida no se detecta en esta entrega; es una limitación aceptada.
- **Esperando en A.** Al llegar a A (o a 2 en un transbordo), la barra muestra «Espera la buseta 12 en A» dentro del segmento de buseta, sin agregar segmentos. Pasa a «En la buseta» cuando el avance sobre el tramo de buseta supera ~60 m.
- Fuera de ruta: si la distancia perpendicular al tramo actual supera 75 m, se muestra «Estás fuera de la ruta sugerida» con la distancia en línea recta al objetivo. No se recalcula nada.
- Lecturas con `accuracy > 100 m`: el punto se dibuja, pero la barra muestra «Buscando señal GPS…» y conserva el último valor fiable.
- Redondeo: múltiplos de 50 m por encima de 200 m y de 10 m por debajo, siempre con «~».
- Mensajes de cercanía en un tramo de buseta:
  - ≤150 m: «Prepárate: B a ~X m»;
  - ≤30 m: «Bájate aquí (B)».
- Llegada: a ≤30 m del final del último tramo se muestra «Llegaste a tu destino». El viaje no termina solo; la persona toca Finalizar.
- Todo el cálculo vive en funciones puras sin React ni Leaflet, con pruebas unitarias.

### 5. Cámara durante el viaje

- Modo seguir activo al iniciar: cada lectura hace `panTo` (animado salvo con movimiento reducido) sin cambiar el zoom.
- Arrastrar o hacer zoom manual desactiva seguir. El control de ubicación pasa a «Seguirme» con contorno. Tocarlo reactiva seguir y recentra.
- El tramo ya recorrido de la buseta se dibuja en gris. Es deseable pero no indispensable: el implementador decide si entra en esta entrega.

### 6. Finalizar viaje

- Sale de la vista de viaje y vuelve a la lista de alternativas con la misma alternativa seleccionada. El mapa encuadra la ruta como antes.
- La vigilancia de ubicación sigue en modo normal (sin alta precisión) y el punto azul permanece.
- Cambiar a Explorar, editar la búsqueda o que cambie el resultado del planificador también finaliza el viaje.
- **Cabecera durante el viaje (móvil):** se conservan la marca, el idioma y el tema. El menú de modos y el botón de instalar se ocultan, y la cabecera indica «Viaje en curso». La introducción, el aviso y el pie no se muestran (en móvil ya están ocultos u ocupan la parte de arriba; el modo viaje los quita). En escritorio la cabecera no cambia.
- **Actualización de la PWA durante el viaje:** el aviso de nueva versión no se muestra mientras hay un viaje activo, porque aceptar recarga la página y el viaje no se guarda. Aparece al finalizar.

### 7. Movimiento (criterios de Emil Kowalski)

- Iniciar viaje: `scale(.97)` al presionar.
- Barra de viaje: entra desde abajo con `--motion-panel` y `--ease-drawer` (como los paneles actuales) y sale más rápido que entra.
- La distancia no se anima. Usa `font-variant-numeric: tabular-nums` para que el texto no cambie de ancho.
- El punto no tiene pulso. Su posición salta a cada lectura, que llega más o menos cada segundo.
- Con `prefers-reduced-motion` se quitan los desplazamientos y el `panTo` animado; solo se conservan las transiciones de opacidad.

### 8. Privacidad y textos

- La posición vive solo en memoria de la sesión.
- Texto breve en la barra o en el estado del control: «Tu ubicación se usa solo en este dispositivo».
- Todos los textos nuevos en `es`, `en`, `fr` y `pt`.

## Pruebas esperadas

- Unitarias (Vitest):
  - geometría: proyección, distancia acumulada, restante, fuera de ruta, avance de etapa con ruido, transbordo y llegada;
  - hook de ubicación con `navigator.geolocation` simulado: permiso negado, error, visibilidad y reinicio con alta precisión;
  - componentes de la barra en sus estados.
- E2E (Playwright): `context.grantPermissions(['geolocation'])` y `context.setGeolocation` para mover al usuario por una alternativa fixture: aparece el punto, se inicia el viaje, la distancia baja, cambia la etapa, se llega y se finaliza. Otro caso con permiso negado: la app sigue funcionando.
- Verificación en un teléfono real dentro de una buseta antes de dar la función por terminada. Es manual y la hace el usuario.

## A criterio del implementador

- Estructura de módulos (por ejemplo `src/location/` con hook, geometría y capa del mapa) y dónde vive el estado del viaje: un reducer propio o junto a `usePlanner`.
- Si el formulario «Usar mi ubicación» reutiliza la última lectura del vigilante en vez de pedir una nueva.
- Valores finos de los umbrales (30/40/75/100/150 m), siempre que queden en constantes con nombre y pruebas.
- Pista «El punto azul eres tú» y tramo recorrido en gris.
- Iconos dentro del estilo SVG de trazo de la app.
