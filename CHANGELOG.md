# Historial de versiones — PitWall Lap

La versión vive en `app.json` (`expo.version`) y se muestra en el pie de la
pantalla inicial y en la pantalla **Novedades** de la app.

**Criterio de numeración (vMAYOR.MENOR.PARCHE):**
- **v1.0.X** — correcciones y ajustes pequeños (fixes, retoques visuales, textos).
- **v1.X.0** — funcionalidades nuevas (una feature completa).
- **vX.0.0** — cambios muy grandes (rediseños, rupturas de compatibilidad).

Cada cambio que se mergea debe subir la versión (`expo.version` en `app.json` y
`version` en `package.json`) y añadir aquí su entrada, en la sección que toque:
**Añadido** (nuevo), **Mejorado** (existente a mejor), **Corregido** (bugs).
Después, ejecutar `npm run changelog:sync` y commitear el generado.

Formato de entrada: `## [X.Y.Z] — YYYY-MM-DD`. Un ítem por línea, **negrita**
para lo importante y `código` para rutas, flags e identificadores.

---

## [2.10.0] — 2026-12-15

### Añadido
- **Tiempos en la pantalla bloqueada.** Mientras estás conectado a una carrera o entreno, sin desbloquear el móvil ves tu **posición** (P3 / 12), la **última vuelta**, la mejor, las vueltas y el **tiempo que queda de manga**, que cuenta hacia atrás solo:
  - **iPhone (iOS 16.2 o posterior)**: en una **Live Activity** en la pantalla bloqueada y en la **Dynamic Island**. Aparece al conectar, con la app abierta. Si la quitas de la pantalla bloqueada, vuelve la próxima vez que abras la app conectado.
  - **Android**: en la notificación fija que la app ya enseñaba al estar conectada.
  Los tiempos son los mismos que en pantalla y en la voz (centésimas cortadas). Se apaga en **Ajustes → Tiempos en la pantalla bloqueada**. Lleva código nativo nuevo (en iOS, una extensión de widget): hace falta compilar la app de nuevo.

## [2.9.0] — 2026-12-14

### Añadido
- **Mi progreso.** Nueva pantalla en el menú principal (📈), con lo que ya está en el móvil:
  - **Entrenos por pista**: se elige la pista y salen el **récord** (mejor vuelta, con su fecha y setup) y la **mejor media limpia**, una **gráfica** con la mejor vuelta y la media limpia de cada stint, del más antiguo al más reciente, y la lista de stints con su **regularidad** (±, cuánto varían las vueltas; menos es mejor). La media limpia y la regularidad no cuentan las vueltas que pasan de la mejor del stint en más de un 10 % (salidas, toques). Hace falta ponerle la pista a los stints (2.6.0).
  - **Carreras**: cada carrera del histórico con **tu posición** (P3 / 12), mejor vuelta y media, y tu mejor resultado.
- **El histórico guarda quién eras.** Al terminar una carrera se guarda con ella el piloto o equipo que tenías elegido, para saber tu posición. En las guardadas antes se saca del seguimiento, si lo tienen.

### Corregido
- La gráfica de vueltas ponía «vuelta 1 … vuelta N» en castellano en todos los idiomas. Ahora sale en el idioma de la app.

## [2.8.0] — 2026-12-14

### Añadido
- **Copia de seguridad.** En **Ajustes → Copia de seguridad**:
  - **Hacer copia** guarda en un archivo (`PitWall-Lap-copia-<fecha>.json`) todo lo de la app: histórico de carreras con sus Excel, páginas de resultados y seguimiento, archivos subidos a mano, entrenamientos, entrenos de competición, calendario, ajustes, voz e idioma. Se abre el menú de compartir para guardarlo en Archivos, Drive o mandarlo por correo o WhatsApp.
  - **Restaurar copia** lee ese archivo y, tras enseñar lo que trae (carreras, stints, calendario…) y pedir confirmación, **sustituye** lo que hay en el móvil. Los avisos del calendario se vuelven a programar. Si algo falla a mitad, el móvil se queda como estaba. Para que se apliquen los ajustes y el idioma hay que cerrar la app y volver a abrirla.

### Mejorado
- **El histórico encuentra sus archivos descargados aunque cambie la carpeta de la app.** El Excel y la página de resultados se guardaban con su ruta completa, que cambia de un móvil a otro (y al restaurar una copia). Si esa ruta ya no vale, se buscan por su nombre en la carpeta de la app.

## [2.7.0] — 2026-12-14

### Añadido
- **Compartir un stint o una carrera.** Botón **↗ Compartir** en el detalle de un stint (también al comparar varios) y en el de una carrera del histórico. Se elige cómo:
  - **Imagen**: una tarjeta con el estilo de la app, lista para el grupo del equipo. Del stint, la gráfica con sus vueltas, mejor y media (de cada stint, si se comparan), con fecha, pista y carril; de la carrera, la clasificación (hasta 40 puestos) con vueltas, mejor y media.
  - **CSV (Excel)**: los datos para abrirlos en Excel, Numbers o Google Sheets. Del stint, fecha, pista, datos del coche y todas las vueltas (una columna por stint al comparar), con mejor, media y número de vueltas; de la carrera, la clasificación completa con mejor, media, tiempo total y mangas. Los tiempos van en segundos con milésimas, y con «;» y coma decimal en los idiomas que la usan, para que Excel lo abra bien a la primera.
  Se abre el menú de compartir del móvil (WhatsApp, Telegram, correo, Archivos…). La imagen usa `react-native-view-shot`: hace falta compilar la app de nuevo.

## [2.6.1] — 2026-12-14

### Corregido
- **Los tiempos en pantalla salían redondeados, no los reales.** Una vuelta de 7,816 s se veía «7.82», cuando el cronómetro marca 7,81 y la voz dice «7 81». Ahora todas las pantallas cortan las centésimas como el cronómetro: Mi turno, pole, seguimiento, Radio, histórico, entrenamientos (lista, detalle, tabla vuelta a vuelta y gráfica) y entrenos de competición. Las diferencias («+0.23 vs mejor») se calculan con los tiempos tal como se ven, así que siempre cuadran con ellos. Hay un único formato para toda la app (`ui/formatoTiempo.ts`), que usa también la voz.

## [2.6.0] — 2026-12-14

### Añadido
- **Entrenamientos por pista.** Cada stint guarda ahora la **pista** donde se corrió, con los datos del coche: se escribe al guardar el stint y se cambia con **Editar datos del coche**. Al guardar, la pista viene propuesta con la del último stint. Los stints de antes no tienen pista: se le puede poner editándolos.
- **Copiar setup del último stint.** Al guardar un stint, un botón rellena los datos del coche con los del último stint de esa pista (o del último de todos, si en esa pista aún no hay ninguno).
- **Filtro por pista y mejores setups.** En **Entrenamientos**, arriba salen las pistas: al elegir una se ven solo sus stints y los **3 setups que mejor han ido en ella**, por mejor vuelta y, a igualdad, por mejor media (de los stints de 5 vueltas o más). Los stints con los mismos datos del coche cuentan como el mismo setup, aunque cambien mayúsculas o espacios.

### Mejorado
- La ventana de datos del coche (al guardar y al editar un stint) se puede desplazar: con el teclado abierto ya no se sale de la pantalla en móviles pequeños.

## [2.5.0] — 2026-12-14

### Añadido
- **Resumen hablado al acabar la manga.** Detrás del aviso de fin («Fin de la manga, tercero») la voz resume tu manga: «Manga 3: 42 vueltas, mejor 7 81, media 7 96, has ganado una posición». La media sale con dos vueltas válidas o más (sin salidas ni el primer paso por meta), y las posiciones, si han cambiado y el cronómetro las da. Funciona con PitWall, TicTac y Radio; en la pole no. Se activa o desactiva con el chip **Resumen de manga** en *Voz y ajustes* y en Ajustes; viene activado.

## [2.4.4] — 2026-12-14

### Corregido
- **Seguimiento: una carrera individual de otro PitWall con el mismo número recuperaba el seguimiento de la anterior.** En las carreras individuales de PitWall el seguimiento lo acumula el móvil y se guarda por carrera para recuperarlo si la app se cierra a mitad. Se guardaba solo por el número, que cada PitWall pone a su manera: al conectar a la 7 del club después de la 7 de casa, la app podía recuperar las vueltas y los seguidos de la otra. Ahora lo guardado lleva la firma de la carrera (nombre y participantes) y solo se recupera si coincide. No se usa la hora de inicio, que no existe hasta que empieza la carrera y cambia al reabrirla. Lo guardado por versiones anteriores, sin firma, no se recupera.
- **Seguimiento por equipos: «PIN incorrecto» sin haber escrito nada.** Si el PIN que recordaba el móvil era de otra carrera con el mismo número, al cambiar los seguidos salía el aviso de PIN incorrecto. Ahora pide el PIN sin más, y el aviso sale solo si el PIN que acabas de escribir no vale.

## [2.4.3] — 2026-12-14

### Corregido
- **Histórico: una carrera de otro PitWall con el mismo número borraba la guardada.** Cada PitWall numera sus carreras, y la 5 del de casa no es la 5 del club, pero el histórico las guardaba por ese número: la segunda pisaba a la primera (y a su Excel y su página de resultados), y la lista del servidor escondía la del club si en el móvil había otra con su número. Ahora cada carrera se guarda con su propia clave, y la misma carrera (al cerrar cada tanda, o reabierta en PitWall Manager) se reconoce por número, nombre y hora o resultados, como al buscarla en el servidor. Las ya guardadas siguen igual.
- **Histórico: las carreras van en ficheros.** Iban todas en el almacén de ajustes de la app, que en Android tiene un tope de unos 6 MB: con muchas carreras con seguimiento dejaban de guardarse sin avisar. Ahora cada una va en su fichero (`historial/`), y las que ya estaban se pasan solas la primera vez que se abren.
- **Pantallas que se quedaban en «Cargando…» o «Conectando…» si el servidor no contestaba.** Elegir carrera, tanda, carril de entreno o pole, la conexión con PitWall y la reconexión esperaban sin límite: si el PC de la pista se apagaba o el WiFi se caía, más de un minuto en iPhone. Ahora se rinden a los 8 s y dicen «El servidor (IP) no responde». Con `pedirConEspera.ts`.
- **Resultados: la lista ya no espera al servidor.** Sale al momento con lo guardado en el móvil, y las carreras del último PitWall se añaden cuando contesta (5 s como máximo). Antes, con el servidor recordado apagado, la lista se quedaba en «Cargando…».
- **El último PitWall se recuerda con su puerto.** Solo se guardaba la IP y el histórico y los entrenos de competición le hablaban siempre al puerto 3000. Ahora usan el puerto con el que se conectó (el 3000 si es de antes).

## [2.4.2] — 2026-12-14

### Corregido
- **No encontraba el servidor justo después de actualizar la app (iPhone).** Tras una actualización, iOS tarda un rato en volver a dejar que la app use la red local, y la búsqueda de PitWall se rendía antes y pedía la IP a mano. Ahora, si no lo encuentra, vuelve a probar la última IP conocida un par de veces (cada 1,5 s) antes de pedirla.

## [2.4.1] — 2026-12-14

### Mejorado
- **Resultados en horizontal.** En **Ver resultados** se puede girar el móvil: la página se pone en horizontal y caben mejor las tablas y los gráficos. El resto de la app sigue en vertical, y al salir de los resultados vuelve a vertical.

## [2.4.0] — 2026-12-14

### Añadido
- **Página de resultados dentro de la app.** En **Histórico** → la carrera → **Ver resultados** se abre la página de resultados de PitWall Manager (la de «Exportar para GitHub»: clasificación, gráficos y datos), descargada al móvil y sin necesidad de conexión. Se guarda sola al terminar la carrera, junto con el Excel y el seguimiento; si no estaba, se busca como el Excel (su servidor o el PitWall de la red). Hace falta PitWall Manager 1.77.0 o posterior.

### Mejorado
- **El histórico reconoce una carrera aunque se haya reabierto.** Reabrir una carrera terminada en PitWall Manager le cambia las horas de inicio y fin, y la app dejaba de reconocerla al buscarla en el servidor («no tiene esta carrera»). Ahora, si el nombre coincide pero las horas no, se comparan los resultados: los mismos participantes y ninguno con menos vueltas. Otra edición con el mismo nombre no se confunde.

## [2.3.2] — 2026-12-14

### Mejorado
- **El Excel del histórico se busca en el PitWall de la red.** Si no se llega al servidor guardado con la carrera (p. ej. el mismo portátil, pero en otra WiFi y con otra IP), al pulsar el botón del Excel la app busca un PitWall en la red («Buscando servidor…») y, si tiene esa carrera, se lo descarga de ahí y lo recuerda para la próxima vez. La carrera se reconoce por su nombre y su hora, no por el número, que cada servidor pone a su manera. Si el PitWall de la red no la tiene, lo dice. También se comprueba en el servidor guardado, por si en esa IP hay ahora otro PitWall.

## [2.3.1] — 2026-12-14

### Corregido
- **«Abriendo…» durante minutos al abrir el Excel de una carrera guardada en otro servidor.** Si la carrera se corrió con el PitWall de la pista y desde aquí no se llega a él, la app se quedaba esperando a la descarga (hasta un par de minutos) y acababa diciendo «Conéctate a PitWall» aunque estuvieras conectado a otro. Ahora comprueba primero, en 5 s como máximo, si ese servidor responde, y lo dice claro: «No se llega al servidor donde se corrió esta carrera (IP)». Si responde pero no da el Excel, avisa de que hace falta PitWall Manager 1.76.0 o posterior.

## [2.3.0] — 2026-12-14

### Añadido
- **El seguimiento se guarda al terminar la carrera.** Si al acabar estás conectado a la carrera con tu equipo o piloto elegido, la app descarga sola el **seguimiento** (tus tablas por carril y las de los rivales que sigues) junto con la clasificación y el Excel. En **Histórico** → la carrera → **Ver seguimiento** se consulta en casa sin conexión, con la diferencia de vueltas final con cada seguido. Funciona en carreras por equipos e individuales de PitWall y con TicTac.

### Corregido
- **«Excel no disponible» estando conectado.** El Excel comparativa se pedía a una ruta de la web de PitWall Manager que su control de acceso por IP cierra al móvil. Ahora se baja por la API móvil (PitWall Manager ≥ 1.76.0); con servidores anteriores se sigue probando la ruta de siempre. Vale también para las carreras que ya estaban en el histórico.

## [2.2.0] — 2026-12-13

### Añadido
- **Ayuda al tocar una etiqueta.** En **Mi turno** y en **Seguimiento**, las etiquetas de los datos llevan una ⓘ: al tocarlas sale un globo con una explicación breve de qué es ese dato (restante, vueltas estimadas, última vuelta y sus colores, media para subir, diferencia «ahora» / «al final», media limpia…). Se cierra tocando en cualquier sitio. En todos los idiomas.
- **Aviso de conexión perdida.** Si se pierde la conexión con el cronómetro más de 5 s, **Mi turno** y la pantalla de **pole** lo indican en rojo («Sin conexión con el cronómetro · reconectando…») y la voz dice «Conexión perdida» y, al volver, «Conexión recuperada». También en descanso: sin conexión no llegaría el aviso de tu turno. Los cortes de un par de segundos no se avisan.

### Mejorado
- **Reconexión tras un corte de WiFi.**
  - **PitWall**: al volver la conexión se relee la carrera y, si mientras tanto terminó una manga y empezó otra, la app pasa sola a tu turno o a descanso (antes seguía con la manga vieja hasta la siguiente). Los reintentos van cada 1–3 s (antes hasta 5 s), y si el servidor cierra la conexión (p. ej. al reiniciar PitWall Manager) la app vuelve a conectar (antes se quedaba desconectada).
  - **TicTac antiguo**: si dejan de llegar paquetes, la app vuelve a sondear al TicTac para que la registre de nuevo, también con la IP nueva si el móvil cambió de IP al volver al WiFi. Antes, tras un corte, no volvía a llegar nada hasta salir y volver a conectar.
  - **TicTac nuevo en iPhone**: la conexión se comprueba cada 15 s (ping), como ya se hacía en Android; una conexión muerta por un corte de WiFi se detecta y se rehace en segundos, en lugar de quedarse colgada.
  - Al volver el WiFi o la app a primer plano se reintenta al momento, sin esperar al siguiente reintento programado.

## [2.1.0] — 2026-11-18

### Añadido
- **Vueltas estimadas de la manga.** En **Mi turno**, junto al tiempo restante, sale cuántas vueltas completarás en la manga en curso si mantienes tu media: vueltas hechas + tiempo restante ÷ media de la manga. La parte entera son las vueltas que caerán y el decimal pequeño, la coma con la que acabarías (p. ej. **≈ 71**,4). Aparece a partir de la 3.ª vuelta, para que la media ya sea fiable. Con PitWall siempre; con TicTac, si tienes configurada la duración de la manga.
- **Seguimiento: diferencia de vueltas con cada seguido.** En la tarjeta de cada rival que sigues sale cuántas vueltas te saca o le sacas **ahora** (con la manga en curso) y **al final** de la carrera según la proyección, en rojo si va por delante de ti y en verde si va por detrás. Así se ve de un vistazo si quedará delante o detrás. Sin proyección (TicTac sin duración de manga), la de ahora sale de las mangas terminadas.

### Mejorado
- **Seguimiento de rivales también en carreras individuales de PitWall.** Antes solo estaba en las carreras por equipos, cuyo seguimiento da el servidor. En las individuales lo calcula el móvil carril a carril con las vueltas que recibe, como con TicTac: cuenta desde que se conecta, la lista de seguidos se guarda en el móvil y, si la app se cierra a mitad de carrera, lo recupera al volver. Una manga cancelada no cuenta.

## [2.0.2] — 2026-11-18

### Corregido
- **Radio: si una conexión de voz se cae, se rehace sola.** En una sala cada pareja de móviles tiene su propia conexión de voz y, si se cortaba (cobertura, móvil bloqueado, cambio de red), se quedaba muerta hasta pulsar «reiniciar voz»: había participantes dentro de la sala a los que no se oía. Ahora la app lo revisa cada segundo y, si una conexión falla, lleva más de 5 s cortada o no termina de conectar en 15 s, la rehace sola, con esperas crecientes entre intentos. El diagnóstico de voz cuenta las conexiones recuperadas (`recuperadas=`).

## [2.0.1] — 2026-11-18

### Corregido
- **TicTac antiguo: con más pilotos que carriles, la app sigue al piloto y no al carril.** El TicTac antiguo no dice quién corre cada manga y la app se quedaba en el carril del piloto: mientras descansaba, cantaba como suyas las vueltas del que entraba en su lugar, y si volvía al mismo carril no avisaba de su turno y mezclaba sus vueltas con las del otro. Ahora, si aparece otro nombre en su carril, pasa a descanso y se calla; cuando su nombre vuelve a cualquier carril (también el mismo), dice «tu turno, carril N» y empieza la manga de cero.

## [2.0.0] — 2026-11-09

### Mejorado
- **Dos líneas de versiones con el mismo código.** La versión pública pasa a la **2.x** y no trae Radio por internet: Radio funciona por WiFi local, con salas de carrera y de entrenos. Los builds compilados con `EXPO_PUBLIC_RADIO_RELAY_URL` siguen en la **1.x** (2.0.0 → 1.25.0, 2.1.0 → 1.26.0), con Radio por internet; en Android no avisan de la 2.x de la web como actualización. Cada línea va en TestFlight a sus grupos externos (`scripts/testflight-grupos.json`).

## [1.24.2] — 2026-11-09

### Mejorado
- **Radio por internet, solo en builds de prueba.** La dirección del relé ya no va en el código: se pasa al compilar con `EXPO_PUBLIC_RADIO_RELAY_URL`. Sin ella, la app no enseña «Crear sala por internet» ni «Entrar por internet», y Radio funciona solo por WiFi local (carrera y entrenos). Con ella, `npm run ios:testflight` sube el build solo a internos y `npm run apk` no lo copia a la web.

## [1.24.1] — 2026-11-09

### Corregido
- **Android: lo último de cada pantalla ya no queda tapado por la barra de navegación.** Con la app en modo borde a borde, el contenido se dibujaba bajo la barra de botones de Android, y en el detalle de un entreno el botón **Borrar stint** quedaba escondido debajo. Ahora todas las pantallas dejan abajo el margen del sistema (en iPhone, el de la barra de inicio).
- **Entrenamientos: los datos del coche, «Editar» y «Borrar stint» van antes de la tabla vuelta a vuelta.** Con una tanda larga quedaban muy abajo, y parecía que no había botón de borrar.

## [1.24.0] — 2026-11-09

### Añadido
- **Entrenamientos: tabla vuelta a vuelta.** En el detalle de un stint grabado, debajo del gráfico, salen todas las vueltas en orden con su tiempo y la diferencia con la mejor del stint. Cada vuelta va en color según cuánto se aleja de la mejor del stint: morado la mejor (★), verde rápida (hasta +2 %), amarillo regular (hasta +5 %), naranja lenta (hasta +10 %) y rojo muy lenta (salidas, toques), con leyenda encima. Los umbrales están calibrados con una carrera real capturada, en la que las vueltas limpias quedan a menos de un 5 % de la mejor y las salidas pasan del +15 %. Al comparar varios stints, van lado a lado, una columna por stint con su color del gráfico. Vale también para los stints ya guardados: los tiempos ya se guardaban, solo faltaba enseñarlos.

## [1.23.1] — 2026-11-08

### Corregido
- **Android: la app sigue viva con la pantalla apagada, como en iPhone.** Al apagar la pantalla, Android dormía la app y el WiFi: se dejaban de recibir vueltas (grabar entreno guardaba 4 de 20 vueltas que contaba PitWall Manager) y no se locutaba nada. Ahora, mientras hay conexión con la pista, corre un servicio en primer plano (como Spotify con la música), con notificación fija y el procesador y el WiFi despiertos. Es el mismo servicio que ya usaba Radio, ahora `ServicioPrimerPlano`, que sigue activo mientras quede la pista o Radio.
- **Android: la conexión con la pista va siempre por el WiFi, aunque no tenga internet.** En casi todas las pistas el WiFi no tiene internet. Con los datos móviles activos, Android podía mandar el tráfico por los datos y la IP del PC de la pista dejaba de ser alcanzable, sobre todo al alejarse del WiFi y volver: la app no se reconectaba. Ahora las conexiones a IPs locales (PitWall Manager y TicTac nuevo) se atan al WiFi, y el resto sigue por donde decida Android, así que Radio por internet sigue saliendo por los datos. Está en `modules/infolapws/android/.../RedLocal.kt`. El UDP (TicTac antiguo y búsqueda automática) aún no está cubierto.
- **Grabar entreno: se recuperan las vueltas perdidas en un corte.** Si se corta la conexión, la siguiente vuelta trae el contador y el historial del carril (`pace`, hasta 120 vueltas) y la app rellena las que faltaban. Se ignoran las vueltas repetidas y las anteriores al GO. Mientras se graba, la pantalla no se apaga.

## [1.23.0] — 2026-11-03

### Añadido
- **Radio: salas de entrenos.** Al crear la sala se elige **Carrera** o **Entrenos**. Carrera funciona como hasta ahora (piloto, asistente con cronómetro y seguidores). En entrenos no hay papeles: todos entran igual, hablan y escuchan, con un botón grande de **Silenciar micro / Activar micro** en la sala y en el botón flotante. Máximo 6 personas por sala de entrenos, contando a quien la crea. El tipo se fija al crearla y la búsqueda de salas lo muestra. Al entrar con IP o por internet, la app pregunta el tipo a la sala antes de enseñar los papeles. En una de entrenos no se pide papel. Sin asistente no hay cronómetro manual ni mensajes al piloto: cada uno oye sus tiempos desde su conexión a la pista.

## [1.22.11] — 2026-11-02

### Mejorado
- **Radio: los avisos de equipo (Box, Push, Gomas…) suenan más alto en iPhone.** Con la voz activa, el procesado de voz del sistema atenúa todo el audio que no es la llamada, también la locución, y los avisos apenas se oían. Ahora, dentro de Radio, la frase se sintetiza a memoria, se normaliza y se comprime (≈ +8 dB en las partes flojas, sin saturar) y suena amplificada. Vale también para los tiempos que se locutan durante Radio. Fuera de Radio la locución no cambia.

## [1.22.10] — 2026-10-26

### Corregido
- **TicTac nuevo: la primera manga sin `CONFIG` ya tiene reloj.** Las versiones demo y beta no mandan `CONFIG` en la primera manga, aunque se conecte antes del GO, y la app se quedaba sin tiempo restante, sin avisos de mitad/último minuto/30 s y sin nº de manga. Ahora la manga empieza con la primera salida.
- **TicTac nuevo: pausas.** El TicTac no avisa de la pausa, pero alarga la manga lo que dure; la app seguía contando y adelantaba los avisos y el fin de manga. Ahora detecta la pausa por el silencio (como con el antiguo), congela el reloj y descuenta lo parado, medido desde el cruce anterior del mismo coche. Con más de 12 s sin cruces, los avisos de tiempo esperan, para no decir «30 segundos» con la manga parada.
- **TicTac nuevo: el fin de manga lo marca el TicTac.** El reloj de la app solo lo da por acabado si el cierre no llega en 60 s (antes 10 s, y una pausa lo adelantaba). Si el cierre real llega después, se anuncia igual, con la posición final.

## [1.22.9] — 2026-10-26

### Mejorado
- **TicTac antiguo: posición oficial del cronómetro.** El paquete de estado trae la posición de cada coche al cruzar meta (bytes 40–42), descifrada con una simulación real cruzada con la pantalla del TicTac. Ahora la app usa esa posición en vez de la que calculaba en el móvil, que solo era exacta conectando antes de la salida; la calculada queda para vecinos y gaps.
- **Vuelta rápida según el TicTac (antiguo y nuevo).** Se avisa cuando el cronómetro marca la vuelta como mejor personal de la carrera (`F` en el antiguo, `isFastLap` en el nuevo), salvo la primera vuelta que se ve de cada piloto, que siempre lo es.

### Corregido
- **TicTac antiguo: la salida ya no se canta como vuelta.** El cruce de salida (byte 44 = `1`, que se leía como «vuelta nueva») trae un tiempo basura de 1–3 s que se locutaba y entraba en la media. Ahora cuenta solo en el seguimiento y arranca el reloj de la manga. Tampoco se pierde la primera vuelta de un carril que antes mandaba «sin vuelta».
- **TicTac antiguo: descubrimiento sin ids.** El Gestor a veces responde `OK piloto1;piloto3;…;` sin los `#00N` y la app se quedaba sin lista de pilotos; ahora se numeran por orden.
- **TicTac antiguo: nombres de más de 20 caracteres completos.** «SLOTMANIA PALMARES GT» salía cortado: el nombre invade los espacios de detrás y ahora se leen.

## [1.22.8] — 2026-10-24

### Corregido
- **Gaps con PitWall Manager: sin rival falso si vas primero (o último) en la clasificación estimada.** Al no haber nadie delante en la proyección, la app caía al orden de la manga y mostraba y locutaba un «delante a X vueltas» del que te precede en la manga, aunque fueras líder de la carrera. Ahora, si estás en la estimada y no hay nadie delante (o detrás), ese gap queda vacío; el orden de manga solo se usa cuando la proyección no da valor. Lógica en `vecinosGap`.

## [1.22.7] — 2026-10-22

### Mejorado
- **Carreras de pitwall.es: filtros como en la web.** Además del buscador, tres botones **País**, **Tipo** y **Campeonato** abren la lista de valores que aparecen en las carreras próximas (los mismos desplegables que `carreras.html`) y se combinan con la búsqueda; «Quitar filtros» los borra de golpe. «Seleccionar todas» actúa solo sobre lo filtrado. El buscador también encuentra por el nombre del país.

## [1.22.6] — 2026-10-21

### Corregido
- **Carrera: la selección de piloto/equipo sale con el color del carril.** Al entrar en una tanda, cada fila llevaba el color del equipo (o gris en individual) en vez del del carril en el que corre, como sí pasaba en entrenos. Ahora usa el carril de la manga en curso (o el de su primera manga de la tanda) y los colores de carril del circuito que manda PitWall Manager (`race.laneColors`, ≥ v1.64.2); con un servidor anterior, la paleta de fábrica.

## [1.22.5] — 2026-10-21

### Corregido
- **TicTac: nombres con tildes rotos.** El Gestor manda los nombres en UTF-8 y la app los leía como ASCII: «ESQUADRÓ DIABÒLIC» salía como «ESQUADRC DIABCLIC» en la lista de pilotos, y podía fallar el emparejamiento de tu piloto con su carril. Ahora se leen en UTF-8 (y en Latin-1 si no lo son), también en el nombre de 20 bytes del paquete de estado aunque el corte parta la última letra.
- **TicTac nuevo: al elegir piloto se perdía el protocolo** detectado y los avisos de clasificación podían quedarse desactivados (1.22.4).

## [1.22.4] — 2026-10-21

### Corregido
- **TicTac nuevo tratado como antiguo.** Si al conectar el WSS del TicTac nuevo no respondía a tiempo (o aún no estaba levantado), la app se quedaba toda la sesión en modo antiguo (UDP): sin la clasificación del TicTac y, desde la 1.22.3, con Media de carrera, Gaps y Media para subir desactivados. Ahora, en modo antiguo, se vuelve a probar el WSS cada 10 s y, en cuanto abre, se pasa al TicTac nuevo. El protocolo va en el estado en vivo (`protocoloTicTac`), así que los botones y la voz cambian solos.

## [1.22.3] — 2026-10-21

### Mejorado
- **TicTac antiguo: los avisos que no se pueden dar salen desactivados.** Con el TicTac antiguo, **Media de carrera**, **Gaps** y **Media para subir** aparecen apagados y no se pueden activar, con una nota que explica por qué (el cronómetro no manda la clasificación). Antes se podían encender aunque desde la 1.22.0 no decían nada. Tampoco cuentan en el resumen de avisos.

## [1.22.2] — 2026-10-21

### Corregido
- **La posición se canta una vez, con la última.** Con el TicTac llega una clasificación por cada cruce, y si te pasaban varios seguidos se oía «tercero, cuarto, quinto, sexto». Ahora la voz espera a que la posición se quede quieta 3 s (6 s como mucho) y dice solo «sexto»; si vuelves a donde estabas, no dice nada (`crearAgrupadorPosicion` en `src/voice/avisos.ts`).

## [1.22.1] — 2026-10-21

### Mejorado
- **Nombres más claros en los botones de avisos de voz.** «Media manga» pasa a **Mitad carrera**, «30 s» a **Últimos 30 s**; en los periódicos, «Media manga» pasa a **Media de carril** y «P/Subir» a **Media para subir**.

## [1.22.0] — 2026-10-20

### Añadido
- **Radio, oculta mientras está en pruebas.** La baldosa **Radio** 🎧 ya no sale en el menú hasta que se desbloquea en **Ajustes → Radio (en pruebas)** con una contraseña. Se puede volver a ocultar con el interruptor; si ya hay una sala abierta, la baldosa sigue visible para poder volver a ella. En el código solo va el SHA-256 de la contraseña (`src/radio/desbloqueo.ts`).
- **Una sola versión para todos.** Esta versión junta la línea de Radio con la de `main`: llegan aquí las mejoras del TicTac nuevo de la 1.12.0 (fin de manga marcado por el TicTac, duración detectada, «Manga X de Y», última manga y vista FINAL) y la 1.12.1.

### Corregido
- **TicTac nuevo: el reloj de manga podía congelarse con la manga en marcha** (1.21.2). La detección de pausas (20 s sin vueltas) queda solo para el TicTac antiguo: el nuevo cierra él la manga, y con pocas vueltas un silencio largo no es una pausa.

## [1.21.2] — 2026-10-20

### Mejorado
- **TicTac antiguo: solo se locuta lo que da el cronómetro.** Con el TicTac antiguo (UDP) ya no se dicen la **media de carrera**, los **gaps** ni la **media para subir**: salían de una clasificación que reconstruye el móvil. Se siguen diciendo las vueltas, la posición, la vuelta rápida, la media de carril, mitad de manga, último minuto y últimos 30 s. Con el TicTac nuevo y con PitWall Manager no cambia nada.
- **TicTac: el reloj de manga se para con la manga.** Si ningún carril cruza meta en 20 s, la manga está parada: el reloj se congela y, al reanudarse, descuenta lo parado. Antes seguía corriendo y los avisos (mitad, último minuto, 30 s, fin) se adelantaban.

### Corregido
- **TicTac antiguo: el reloj de manga arrancaba antes de tiempo.** El Gestor repite en bucle la última vuelta de cada carril, y esa repetición contaba como vuelta nueva al conectar y al cambiar de manga. Ahora el primer paquete de cada carril sirve solo de referencia; si al conectar la manga ya está en marcha, el reloj espera a la siguiente (como dice el texto de ayuda).
- **TicTac antiguo: la manga nueva solo se detectaba si rotaba tu piloto.** Ahora basta con que cambie el piloto de cualquier carril: el reloj se reinicia y la manga anterior se guarda aunque estés descansando o no hayas elegido piloto.

## [1.21.1] — 2026-10-20

### Mejorado
- **Radio: los mensajes rápidos y los tiempos se oyen más claros.** Mientras la app locuta, la voz que llega de los demás baja al 25 % y luego vuelve. En Android, con Radio activa, la locución va por el **canal de llamada** (mismo volumen y misma salida que la voz; la tecla de volumen regula las dos) en vez del de música, que en modo llamada sonaba más bajo. En iPhone la locución va siempre a volumen máximo.

## [1.21.0] — 2026-10-19

### Corregido
- **Radio: al pulsar «Vuelta», el asistente (iPhone) dejaba de oírse para siempre.** Su propio móvil locuta el tiempo y, durante la locución, el micro abierto se silencia; pero iOS no siempre avisaba del fin de la locución (se comprobaba `isSpeaking` en el mismo instante en que iOS aún decía que sí) y el micro no volvía. Ahora se cuentan las frases empezadas y terminadas, y además hay un seguro: sin aviso de fin, la locución se da por terminada a los 10 s. La sesión de audio tampoco se reconfigura en cada locución si no ha cambiado nada (podía interrumpir el micro de WebRTC).
- **Radio: con el móvil en reposo (pantalla bloqueada) la voz se cortaba o iba a trozos.**
  - **iPhone:** al quedarse sin fuente de datos, el módulo de audio desactivaba la sesión y iOS suspendía la app. Con Radio activa la sesión ya no se libera y el bucle silencioso la mantiene viva.
  - **Micro:** cada reinicio o reconexión de la voz volvía a pedir el micrófono y alternaba la sesión de audio, y iOS no deja abrir el micro en segundo plano. Ahora el micro se abre una vez al entrar y se conserva; la sesión de Radio se activa al entrar en la sala y se restaura solo al salir.
  - **Android:** nuevo **servicio en primer plano** («PitWall Radio activa», con notificación) mientras se está en una sala. Sin él, Android corta el micrófono en segundo plano desde Android 11.

### Añadido
- **Radio por internet.** Al crear la sala se elige **«WiFi local»** (como hasta ahora, sin internet) o **«por internet»**: cada uno con su conexión (datos móviles o cualquier WiFi) y **solo con el código**, sin búsqueda en la red ni IP. Para entrar, «Entrar por internet» + código.
- **Relé en Cloudflare** (`relay/`: Worker + un Durable Object por sala). Reenvía los mensajes de la sala entre el anfitrión y los invitados sin entender el protocolo, que sigue en la app (transporte nuevo `transporteRelay.ts`, misma interfaz que el TCP local). Si el anfitrión pierde la conexión con el relé, vuelve a conectar solo; los invitados se reconectan con la reconexión automática.
- **Voz por internet con TURN de Cloudflare**: credenciales temporales que da el relé (`/turn`). La clave nunca va dentro de la app y el audio sigue cifrado de extremo a extremo.

## [1.20.0] — 2026-10-18

### Mejorado
- **Radio: voz en malla. Ahora todos oyen a quien habla, esté en el móvil que esté.** Antes toda la voz pasaba por el móvil que creó la sala: los seguidores no oían al piloto y, si el asistente estaba en otro móvil, su voz solo llegaba a quien creó la sala, no al piloto. Ahora cada pareja de participantes tiene su propia conexión de voz si al menos uno habla (piloto o asistente); dos seguidores no se conectan entre sí. El hub solo reenvía la señalización (campo `para`, con el emisor real puesto por el hub).
- Las conexiones se ajustan solas cuando alguien entra, sale o cambia de papel. Al reiniciar la voz, se pide a los demás que rehagan su conexión con nosotros.

## [1.19.0] — 2026-10-18

### Añadido
- **Radio: mensajes rápidos del asistente al piloto**: **Box, Cambio de gomas, Media manga, Último minuto, Push y Sigue así**. Se locutan con la voz de la app (más claros que la voz con ruido de pista) y se oyen también antes de la primera vuelta.
- **Vuelta objetivo**: el asistente la escribe (p. ej. «7,85») o usa la mejor vuelta. Tras cada vuelta se locuta la diferencia («0 12 sobre objetivo» / «bajo objetivo»).
- **Reconexión automática**: si se cae la conexión con la sala, el participante reintenta entrar durante ~1 min sin salir de la pantalla («Reconectando con la sala…»). El asistente reconoce que es el mismo (mismo nombre y papel) y le devuelve su papel aunque aún no hubiera notado la caída.
- **Indicador de calidad de la conexión de voz** (buena, regular o mala) bajo la cabecera de la sala, a partir de la latencia, la pérdida de paquetes y el jitter.
- **El piloto (y el asistente en micro abierto) puede elegir altavoz** sin cascos; el aviso de ponérselos sigue saliendo.

### Mejorado
- **Si el micrófono no se puede abrir** (permiso denegado o en uso por otra app), se avisa en pantalla en vez de quedarse en «Conectando voz…».

## [1.18.1] — 2026-10-18

### Corregido
- **Radio: al conectar o desconectar cascos con la voz en marcha, la voz se quedaba muda (iPhone).** Ahora la voz se **reinicia sola** (micro y conexiones nuevos) cuando se conecta o desconecta un dispositivo. No se reinicia por los cambios de configuración que hace cada locución. Si quien reinicia es el asistente, pide a los demás que renegocien (mensaje `renegociar`).
- **El asistente reutilizaba la conexión de voz vieja** cuando un participante volvía a conectar su voz, y no se recuperaba. Ahora la sustituye por una nueva.

### Añadido
- **Radio: botón «Reiniciar voz» y «Diagnóstico»** en la tarjeta «Sonido». El diagnóstico muestra la sesión de audio (categoría, modo, micro y salida en uso, frecuencia, modo de micro de iOS) y, por cada conexión, estado, bytes enviados y recibidos, nivel del micro y nivel entrante.

## [1.18.0] — 2026-10-18

### Añadido
- **Radio: control de acoples y de por dónde sale el sonido (fase B).** Nueva tarjeta **«Sonido»** con la salida actual (cascos, auricular o altavoz), según el papel:
  - **Micro abierto** (piloto, o asistente en modo abierto): **nunca por el altavoz**. Sin cascos sale por el auricular del móvil y aparece el aviso **«Ponte cascos»**.
  - **Asistente en walkie**: elige **Auricular / Altavoz** (se guarda por papel). Con altavoz y sin cascos, **mientras pulsa «Hablar» se silencia lo que llega** (semidúplex), para que su micro no capte el altavoz.
  - **Seguidor**: altavoz por defecto (no tiene micro, no hay acople posible).
- El módulo nativo `backgroundtts` gana **parte Android** (Kotlin): modo comunicación de Android (cancelador de eco del hardware), altavoz sí/no y aviso al conectar o desconectar cascos. En iOS, las mismas funciones sobre la sesión de audio de Radio.

## [1.17.0] — 2026-10-18

### Añadido
- **Radio: el asistente elige cómo habla: «Walkie» o «Micro abierto»** (se recuerda). En walkie, como hasta ahora, mantiene «Hablar». En micro abierto funciona como el piloto: puerta de voz con su sensibilidad, micro silenciado mientras la app locuta, medidor con la marca y, en iPhone, el acceso al Aislamiento de voz.

### Corregido
- **Radio: con la puerta de voz en Normal o Estricta, el piloto no se oía nunca (iPhone).** Para cerrar la puerta se detenía el envío del audio, y el nivel del micro que la abre sale de ese envío: dejaba de actualizarse y la puerta se quedaba cerrada para siempre («En espera» aunque se hablara). Ahora se silencia la pista, que sigue midiendo el nivel, y si la medida se congela más de 3 s la puerta se abre sola.

### Mejorado
- **Radio: el Android no encontraba las salas creadas en un iPhone** (en el mismo router; al revés sí funcionaba). Ahora Android busca con las **dos implementaciones de mDNS a la vez** (NSD del sistema y DNSSD embebido), porque con algunos routers una no ve los anuncios del iPhone.
- **Quien crea la sala ve si quedó anunciada en la red** («Sala visible en la red ✓» o el error del sistema). Antes, si el anuncio fallaba, no se avisaba.
- **Diagnóstico en la búsqueda**: salas oídas y cuántas con IP, más el último error. Distingue «no se oye nada» de «se oye pero sin IP» y, en ese caso, recomienda «Entrar con IP».

## [1.16.0] — 2026-10-18

### Añadido
- **Radio: control de ruido y eco (fase A).**
  - **Puerta de voz** en el micro abierto del piloto: solo transmite cuando hablas por encima de la marca del medidor, con tres sensibilidades (*Apagada / Normal / Estricta*, se guarda) y un indicador «Transmitiendo / En espera». Cierra con retardo para no cortar el final de las frases.
  - **El micro del piloto se silencia mientras la app locuta**: el asistente ya no oye de vuelta los tiempos que se le cantan al piloto (la locución no pasa por WebRTC y su cancelación de eco no la quitaba).
  - **Filtros de WebRTC forzados** en Android: cancelación de eco, supresión de ruido, ganancia automática y filtro de graves.
  - **Opus ajustado**: mono, sin envío en silencio (DTX) y corrección de pérdidas (FEC) para que la voz no se entrecorte en el WiFi.
  - **iPhone: botón «Aislamiento de voz»**, que abre el selector de modo de micro de iOS.

### Corregido
- **iPhone: la primera locución con Radio activa cortaba el micro.** El módulo de voz devolvía la sesión de audio a solo reproducción (`.playback`) en cada tiempo. Con la radio activa ahora usa `playAndRecord` + `voiceChat` (procesado de voz del sistema) y, sin cascos, el sonido sale por el auricular del móvil y no por el altavoz, para evitar acoples.

## [1.15.7] — 2026-10-17

### Añadido
- **Radio: entrar en una sala por IP.** El asistente ve su IP bajo el código de la sala, y en «Unirse» hay un bloque **«Entrar con IP»** (IP + código) para cuando la búsqueda automática no encuentra la sala, algo habitual porque el anuncio mDNS se pierde sin dar error. Con la zona WiFi de un iPhone la IP es `172.20.10.1`.

### Corregido
- **Radio: la voz no conectaba nunca con un Android («Conectando voz…» en los dos móviles).** El APK salía **sin permiso de micrófono**: el `AndroidManifest.xml` generado llevaba `RECORD_AUDIO` con `tools:node="remove"`, así que `getUserMedia` fallaba, el Android no enviaba su oferta WebRTC y el asistente esperaba para siempre. `plugins/withWebrtcPermissions.js` quita esa marca y declara el permiso.
- **Radio: los botones «Vuelta», «Deshacer» y «Terminar» no hacían nada en un asistente remoto** (el asistente en un móvil distinto del que creó la sala). El hub recibía el `pulso`, pero el oyente de mensajes se registraba al crear la sala, antes de saber que era el hub, y se quedaba congelado con `esHub = false`: descartaba los pulsos. Ahora se suscribe un puente estable que llama siempre a la versión actual del manejador.

## [1.15.6] — 2026-10-17

### Corregido
- **Radio: la voz se quedaba en «Conectando voz…» y no llegaba audio.** Los candidatos ICE (las direcciones con las que los dos móviles se encuentran) llegan en ráfaga justo detrás de la oferta/respuesta, y se aplicaban antes de que WebRTC terminara de fijar la descripción remota: se rechazaban en silencio y la conexión de audio nunca se establecía. En el asistente, además, los candidatos que llegaban mientras se pedía el permiso de micro se descartaban. Ahora cada peer procesa la señalización en orden y guarda los candidatos hasta tener la descripción remota (`crearColaSenales`, con tests).

## [1.15.5] — 2026-10-17

### Corregido
- **Radio: el participante no podía entrar en la sala (p. ej. Android uniéndose a un iPhone).** El canal TCP convertía los bytes recibidos con `Buffer`, que en Hermes no es un global: la conversión fallaba en silencio y **cada mensaje llegaba vacío**, así que el asistente nunca veía el `unirse` y el participante acababa en «timeout esperando la respuesta de la sala». Ahora el socket entrega texto UTF-8 (`setEncoding('utf8')`) y hay test del canal (`src/radio/tcp.test.ts`).

## [1.15.4] — 2026-10-17

### Corregido
- **El asistente (iPhone) aceptaba la conexión TCP de Radio pero no respondía al saludo `unirse`**: el participante se quedaba en «timeout esperando la respuesta de la sala» con ambos móviles en la misma WiFi. La sala escuchaba en el puerto 7080 y se anunciaba por mDNS, pero los eventos asíncronos del servidor (`connection`/`data`) no llegaban al JS: `react-native-tcp-socket` es un módulo de arquitectura antigua y, con `newArchEnabled: true`, sus eventos de sockets entrantes se pierden. Se desactiva la Nueva Arquitectura (`newArchEnabled: false`), con la que funcionan de forma nativa los módulos nativos del proyecto (`tcp-socket`, `zeroconf`, `webrtc`, `udp`, `tts`).
- **Al compilar con `newArchEnabled: false`, el build de iOS fallaba en `fmt`.** React Native pasa a compilar `folly`/`fmt`/`glog` desde fuente, y `fmt` 11.0.2 activa una optimización `consteval` rota en el clang de Xcode 26/27 (`call to consteval function … is not a constant expression`). Se añade el config plugin `plugins/withFmtConstevalFix.js`, que fuerza `FMT_USE_CONSTEVAL 0` en el header de `fmt` tras cada `pod install`.

## [1.15.3] — 2026-10-17

### Mejorado
- **Diagnóstico al fallar la entrada a una sala de Radio.** La lista de salas muestra ahora la **IP:puerto** resuelta y, si no se puede entrar, se muestra debajo del error el detalle técnico (destino, tu IP y la causa). Sirve para acotar problemas de red (permiso de red local, aislamiento de clientes, subred distinta).

## [1.15.2] — 2026-10-17

### Corregido
- **En Android, una sala de Radio se encontraba pero no se podía entrar** (error «No se pudo entrar en la sala» con los dos móviles en la misma WiFi). El descubrimiento usaba la implementación por defecto de Android (`NsdManager`), poco fiable: resuelve el anuncio con el host vacío o un hostname `.local` que no resuelve. Ahora Radio usa la implementación **DNSSD** embebida, que entrega la IPv4 numérica del asistente, igual que ya hace el descubrimiento de PitWall (`src/radio/red.ts`).

## [1.15.1] — 2026-10-17

### Corregido
- **Al unirse a una sala de Radio, la app ya no se queda colgada en «Entrando…».** Si el móvil no puede conectarse al asistente (permiso de **red local** sin conceder, móviles en redes distintas o un fallo de red), ahora se muestra **«No se pudo entrar en la sala…»** en vez de quedarse esperando sin fin. Se añade un **timeout** a la conexión TCP y a la respuesta del asistente (`src/radio/tcp.ts`, `src/radio/protocolo.ts`).

## [1.15.0] — 2026-10-17

### Añadido
- **Radio y pista conviven: «la pista manda».** Si ya hay un cronómetro conectado (**PitWall** o **TicTac**), Radio deja de instalar su cronómetro propio y queda como **solo voz**: la sala muestra **«La pista está cronometrando»** con un botón para ir a **Mi turno**, y el botón «Vuelta» del asistente solo aparece cuando no hay pista. La voz (escuchar y el walkie del asistente) sigue activa en cualquier pantalla.
- **Chip flotante «sala viva»** visible en toda la app mientras haya una sala de Radio abierta: muestra el código y, al tocarlo, vuelve a la sala. El **asistente** tiene además un **walkie flotante (pulsar-para-hablar)** para hablar sin volver a la sala.
- **La voz entrante ya no se corta al salir de la sala.** El `RTCView` que reproduce la voz se monta a nivel de app (`src/radio/OverlayRadio.tsx`) en vez de dentro de `RadioSalaScreen`, así se sigue oyendo al equipo desde cualquier pantalla.

## [1.14.0] — 2026-10-17

### Añadido
- **Radio: cambio de rol en vivo para cualquiera de la sala.** El papel ya no se fija al entrar: cada persona (el creador incluido) puede pasar entre **piloto** (micro abierto), **asistente** (walkie + botón «Vuelta») y **seguidor** (solo escucha) desde un selector en la propia sala, con **máximo un piloto y un asistente** a la vez. El **cronómetro sigue al rol asistente**: si el asistente es un remoto, manda `pulso`/`deshacerPulso`/`terminarPulso` y el creador (que siempre aloja el reloj) difunde el resultado a todos.
- **El creador de la sala es un participante más** (`id asistente`, rol cambiable) en la lista de conectados, y la sala se refleja igual en todos los móviles (`cambiarRol`/`participantes` en `src/radio/`).

### Corregido
- **Salir hacia atrás de la sala ya no la deshace.** Antes el gesto atrás cerraba el servidor TCP y la voz; ahora la sala (servidor + WebRTC + participantes) vive en el `RadioProvider` global y solo la cierra el botón **«Salir»** (o que el creador la cierre / se pierda la conexión). Las tres pantallas de rol se unifican en una sola `RadioSalaScreen`.
- **Tablas de tiempos sin desbordarse en iPhone.** En `Seguimiento` (hasta 5 columnas por carril), las cifras ahora se recortan y encogen (`numberOfLines` + `adjustsFontSizeToFit`) en vez de salirse por el lateral en pantallas estrechas.

## [1.13.0] — 2026-10-16

### Añadido
- **Radio: voz por WebRTC entre el asistente y su equipo (inicio de la Fase 2).** La sala ya no es solo datos: el **asistente** habla con el **piloto** y los **seguidores** con un **walkie (pulsar-para-hablar)**, el **piloto** lleva el **micro abierto** para que el asistente le oiga en pista, y los **seguidores** solo escuchan. Topología en estrella (cada participante abre un peer con el asistente), señalización SDP/ICE por el TCP de la sala y un **medidor de nivel de micro** para calibrar la puerta de voz.
- Motor WebRTC en `src/radio/voz.ts` (sobre `react-native-webrtc`, solo audio) y ciclo de vida por rol en `src/radio/useVozRadio.ts`. El permiso de micrófono ya no se borra en el build (`expo-audio`/`expo-image-picker` con texto de uso) y se añaden los permisos Android de red y Bluetooth en `plugins/withWebrtcPermissions.js`.

## [1.12.1] — 2026-10-20

### Mejorado
- **TicTac antiguo: solo se locuta lo que da el cronómetro.** Con el TicTac antiguo (UDP) ya no se dicen la **media de carrera**, los **gaps** ni la **media para subir**: salían de una clasificación que reconstruye el móvil. Se siguen diciendo las vueltas, la posición, la vuelta rápida, la media de carril, mitad de manga, último minuto y últimos 30 s. Con el TicTac nuevo y con PitWall Manager no cambia nada.
- **TicTac antiguo: el reloj de manga se para con la manga.** Si ningún carril cruza meta en 20 s, la manga está parada: el reloj se congela y, al reanudarse, descuenta lo parado. Antes seguía corriendo y los avisos (mitad, último minuto, 30 s, fin) se adelantaban.

### Corregido
- **TicTac antiguo: el reloj de manga arrancaba antes de tiempo.** El Gestor repite en bucle la última vuelta de cada carril, y esa repetición contaba como vuelta nueva al conectar y al cambiar de manga. Ahora el primer paquete de cada carril sirve solo de referencia; si al conectar la manga ya está en marcha, el reloj espera a la siguiente (como dice el texto de ayuda).
- **TicTac antiguo: la manga nueva solo se detectaba si rotaba tu piloto.** Ahora basta con que cambie el piloto de cualquier carril: el reloj se reinicia y la manga anterior se guarda aunque estés descansando o no hayas elegido piloto.

## [1.12.0] — 2026-10-16

### Añadido
- **Radio: voz y tiempos entre el piloto y su equipo, sin WiFi ni cronómetro.** Nueva área **Radio** (🎧) en el menú. El **asistente** crea una sala (servidor TCP + anuncio mDNS) y es su centro: pulsa **«Vuelta»** en cada cruce y cronometra; el **piloto** se une y **escucha los tiempos locutados**; el **seguidor** solo mira. Sin servidor propio: la sala vive en la zona WiFi que monta el asistente. Tres perfiles y un código corto para que entre quien toca.
- Fuente de datos **`AsistenteSource`** (`src/data/types.ts`, `src/data/AsistenteSource.ts`): los tiempos que manda el asistente llegan como `LiveState`/`SourceEvent`, así que la locución reutiliza el motor de voz (`useVoice`) y, al terminar, la tanda se guarda en el **histórico** igual que una sesión de TicTac.
- Protocolo y reglas de sala en `src/radio/` (puro y testeado): un solo piloto y un solo asistente, seguidores hasta el límite de la zona WiFi, transporte TCP con framing JSON y descubrimiento por Bonjour (`_pitwall-radio._tcp`). El audio por WebRTC llega en la fase siguiente.
- **TicTac nuevo: fin de manga marcado por el propio TicTac.** Al agotarse el tiempo, el TicTac manda la clasificación cerrada sin vuelta detrás (`RIVALS_UPDATE` suelto); la app lo usa para avisar **«Fin de la manga, segundo»** con tu posición final, guardar el histórico y cerrar la manga en el seguimiento de rivales. El reloj de la app solo da la manga por acabada si ese cierre no llega en 10 s.
- **TicTac nuevo: duración de manga detectada sola.** Si no la configuras, se deduce al cerrarse la primera manga vista (lo que tarda el TicTac desde el `CONFIG`, redondeado al minuto por debajo) y aparece como «1 min (detectada)». A partir de la siguiente manga hay tiempo restante, avisos, proyección y media para subir. El reloj descuenta el semáforo (~3 s) medido. Si la configurada no coincide con la del TicTac, se avisa en el ajuste.
- **TicTac nuevo: última manga y fin de carrera.** Si la app ve empezar la carrera (clasificación a cero en el `CONFIG` o justo antes), sabe el total de mangas por la rotación (tantas como carriles) y muestra **«Manga 3 de 6»**. Al empezar la última avisa **«Tu turno, carril 4, última manga»**, y al acabarla **«Fin de carrera, primero»** y pasa a la vista **FINAL**. Si te conectas con la carrera ya empezada no se puede saber cuántas van, y no se anuncia.

### Mejorado
- **TicTac nuevo: reinicio de carrera más fiable.** Además de mirar si se repiten pilotos y carriles, se usa la clasificación que acompaña al `CONFIG`: si viene a cero es una carrera nueva, y si trae datos de mangas anteriores la carrera sigue.
- **TicTac nuevo: sin aviso de posición duplicado al acabar la manga.** El cambio de posición del cierre va dentro del aviso de fin.

## [1.11.0] — 2026-10-12

### Añadido
- **Calendario → «Carreras de pitwall.es».** Muestra las **próximas carreras publicadas en [pitwall.es/carreras](https://pitwall.es/carreras.html)** (las verificadas y las encontradas por la búsqueda automática, mezcladas con las mismas reglas que la web), agrupadas por mes, con buscador por nombre, campeonato, club, ciudad, país o tipo. Se añaden **de una en una** con ＋ o **por lote**: se marcan (o «Seleccionar todas») y «Añadir (n)». Cada carrera entra a las **9:00 del primer día** con los avisos de siempre (1 día y 1 hora antes), el lugar y unas notas con campeonato, categoría, día de fin y web; luego se edita como cualquier otra.
- Las que ya están en el calendario salen como **Añadida** y no se duplican: el evento guarda el id de la web (`webId`), que se conserva al editarlo (`carrerasWeb.ts`, `CarrerasWebScreen`).

## [1.10.1] — 2026-10-12

### Corregido
- **Sin red, el aviso de actualización ya no se «da por hecho».** Al volver a la app, la comprobación solo se anota si la web respondió; si no había internet, se reintenta la próxima vez que se vuelve a la app, en vez de esperar 6 horas.
- **«Buscar actualizaciones» de Ajustes ya no puede quedarse colgado:** hacía una segunda consulta sin límite de tiempo. Ahora es una sola, con el mismo límite de 6 segundos (`comprobarActualizacion` devuelve *nueva*, *al día* o *error*).

### Mejorado
- **La descarga del APK se puede cancelar y no se atasca.** Muestra el **porcentaje**, tiene un botón **Cancelar** y se corta sola si pasan **30 segundos sin recibir datos** o **10 minutos** en total (`iniciarDescarga`); entonces avisa del error y deja volver a intentarlo.

## [1.10.0] — 2026-10-12

### Mejorado
- **El aviso de versión nueva en Android se comprueba más veces.** Además de al abrir la app, ahora también **al volver a ella** si han pasado **más de 6 horas** desde la última consulta (`debeComprobar`, `AvisoActualizacion`): quien deja la app en segundo plano ya no tiene que cerrarla del todo para enterarse.
- **Ajustes → Aplicación (solo Android): «Buscar actualizaciones».** Muestra la versión instalada y comprueba a mano; si hay una nueva, enseña la misma tarjeta con **Actualizar**; si no, «Estás al día», y si no hay red, lo dice.
- La tarjeta de actualización se ha separado en `TarjetaActualizacion`, reutilizada por el menú y por Ajustes.

## [1.9.0] — 2026-10-11

### Añadido
- **Aviso de versión nueva en Android** (`AvisoActualizacion`, `actualizacionAndroid.ts`). Al abrir la app, consulta `https://www.pitwall.es/software/pitwall-lap/version.json`; si la versión publicada es posterior a la instalada, el menú muestra una tarjeta con el botón **Actualizar**, que **descarga el APK** y abre el instalador de Android (la primera vez Android pide permitir a la app «instalar aplicaciones»; luego se vuelve a pulsar). Comprueba que la descarga llegue completa antes de instalar y, si no hay red o la web no responde, no molesta. **Más tarde** la descarta hasta la próxima vez que se abre. En iPhone no aplica: actualiza TestFlight.
- `npm run apk` deja ahora también el APK y su `version.json` (versión, tamaño, sha256) en la carpeta de la web (`PitWall Landing/software/pitwall-lap/`); falta desplegarla con su `deploy.sh`. Permiso nuevo en Android: `REQUEST_INSTALL_PACKAGES`.
- Para que una actualización se instale **encima** de la app ya instalada, el APK nuevo tiene que ir firmado con la misma clave que el anterior (la del proyecto, `android/app/debug.keystore`).
- Esta versión es la primera que lleva el aviso: las instaladas antes hay que actualizarlas a mano una vez.

### Corregido
- **iOS: el build ya no falla por «Push Notifications».** `expo-notifications` añadía sola la capacidad Push al hacer `expo prebuild` aunque la app solo usa avisos locales, y la firma fallaba (cuenta gratuita) o fallaría (TestFlight, con un identificador sin Push). El config plugin `plugins/withoutPush.js` la quita siempre.

## [1.8.0] — 2026-10-11

### Añadido
- **Importar carreras al calendario desde un Excel** (`calendarioImport.ts`, `calendarioImportarArchivo.ts`). En *Calendario*, **Importar desde Excel** abre un `.xlsx`/`.xls`, enseña una **vista previa** (carreras que se importarán, las que ya estaban y las filas con error, con su número de fila) y, al confirmar, las guarda con sus avisos. Las repetidas (mismo nombre y mismo instante, ya en el calendario o dentro del propio archivo) se omiten. Añadir una carrera a mano sigue igual.
- **Plantilla Excel descargable desde la app** (botón **Descargar plantilla**, abre el menú de compartir de iOS/Android: *Guardar en Archivos*, AirDrop, correo…): una hoja *Carreras* con las columnas Nombre, Fecha, Hora, Lugar, Notas y Avisos y dos filas de ejemplo con fechas futuras (la segunda sin lugar ni notas, que son opcionales), y una hoja *Instrucciones*. Sale en el idioma de la app. El importador entiende las cabeceras en cualquiera de los 8 idiomas y otros nombres habituales (*Carrera*, *Date*, *Circuito*…), en cualquier orden y con filas previas.
- Fecha como fecha de Excel o texto (`dd/mm/aaaa`, `aaaa-mm-dd`); hora como hora de Excel o `hh:mm` (si falta la columna Hora vale la hora de la propia fecha). **Avisos** opcionales, separados por comas: `hora`, `30min`, `1h`, `1d`, `1sem`; vacío = 1 día y 1 hora antes.
- Dependencia nueva: SheetJS `xlsx` 0.20.3 (de su web oficial; la de npm es la 0.18.5, anterior a sus correcciones de seguridad).

## [1.7.0] — 2026-10-11

### Añadido
- **Ajustes** en el menú principal (`AjustesScreen`), una franja bajo las cuatro áreas, con:
  - **Idioma de la app** (el selector de siempre; el enlace del idioma sale de la pantalla inicial).
  - **Opciones de Lap:** interruptor de la **estrategia de neumáticos** (apagada no se calcula ni se ofrece su acceso en Lap; `AjustesProvider`, `useAjustes`) y los **avisos de voz** con sus intervalos periódicos (media de carril y de carrera, gaps, media para subir), con el mismo panel que Lap (`VoiceControls`, ahora un componente compartido).
  - Lo que se fija aquí es **con lo que arranca cada sesión**: se guarda en el móvil y Lap lo carga solo. Desde Lap el piloto puede seguir cambiando los avisos sobre la marcha, como hasta ahora.

## [1.6.3] — 2026-10-11

### Añadido
- **Botón «Actualizar» en «Elige actividad»** (`RacePickerScreen`), y también al tirar de la lista hacia abajo: vuelve a pedir al servidor las carreras y el entrenamiento activos sin salir y volver a entrar. Está también en las pantallas de «Sin actividad» y de error. Desde ahí, si al actualizar aparece una sola actividad, se entra directo en ella, como al abrir la pantalla; desde una lista con actividades solo se refresca, para no cambiarte de pantalla.

## [1.6.2] — 2026-10-11

### Mejorado
- **La app adopta los colores de PitWall:** rojo del logo, blanco y fondo oscuro. El **rojo** sustituye al amarillo como color de acento (selecciones, números clave, enlaces, bordes y avisos), los **títulos de pantalla pasan a blanco** (como el «PIT» del logo) para que no se confundan con los mensajes de error, y los **rellenos** (botones principales, tarjetas, insignias) usan un rojo algo más profundo, `colors.accentFill`, con texto blanco encima: llega a 4,6:1 de contraste, frente a 3,7:1 del rojo de marca a secas. Todo vive en `src/ui/theme.ts` (`colors.accent`, `colors.accentFill`, `colors.onAccent`) y las pantallas lo toman de ahí.
- El amarillo queda solo como cuarto color de las series de las gráficas de entrenamiento. El azul de TicTac y los colores de ritmo de vuelta (morado, verde, ámbar) no cambian.

## [1.6.1] — 2026-10-11

### Corregido
- **En el entreno de competición la app sigue a tu equipo, no al carril.** Los equipos rotan de carril en cada heat y la app se quedaba fija en el carril elegido, así que tras el primer heat se oían los tiempos del equipo que pasaba a ocuparlo. Ahora se elige al equipo o piloto (también si descansa en ese heat) y la app lo sigue al carril nuevo, avisa de "Tu turno, carril N" al empezar cada heat y muestra "Descansas" cuando no corre. El entreno libre sigue fijado al carril. Hace falta **PitWall Manager 1.56.1** o posterior.

## [1.6.0] — 2026-10-11

### Añadido
- **Entrenos de competición en el móvil.** Nuevo botón del menú, **Entrenos de competición** (`EntrenosCompeticionScreen`): lista los entrenos de competición que el servidor PitWall ha guardado y los que ya están descargados. Al tocar uno del servidor se **descarga al móvil** y se abre; también hay **Descargar todos**. Una vez descargados se consultan **sin conexión**: clasificación de la sesión (más vueltas; a igualdad, mejor vuelta) y, heat a heat, vueltas, mejor y media de cada carril (`EntrenoCompeticionScreen`). Se pueden quitar del móvil sin tocar el servidor. Hace falta **PitWall Manager 1.56.0** o posterior.

### Mejorado
- El menú principal pasa a tener cuatro botones cuadrados además de Lap.

## [1.5.0] — 2026-10-11

### Añadido
- **Menú principal** al abrir la app, con el logo de PitWall arriba y cuatro áreas en cuadrícula: **Lap** (ancho completo, destacada) y tres botones cuadrados, **Calendario**, **Entrenamientos** y **Resultados** (`HomeScreen`). *Lap* es la conexión de siempre con PitWall o TicTac para escuchar los tiempos; ya no cuelgan de ella los enlaces a carreras pasadas y entrenamientos, que ahora son entradas del menú.
- **Calendario de carreras** (`CalendarioScreen`, `EventoScreen`): se dan de alta carreras con nombre, fecha, hora, lugar y notas, y la app **avisa con notificaciones locales** a la hora de inicio, 30 minutos, 1 hora, 1 día o 1 semana antes, a elegir. Al editar o borrar una carrera se reprograman o cancelan sus avisos. Pide permiso de notificaciones al guardar la primera.
- **Resultados con archivos propios:** además de las carreras de PitWall, se pueden subir a mano un **Excel, un PDF o una foto** (de la galería o hecha con la cámara). Se copian a la app, se pueden renombrar, abrir/compartir y borrar (`ArchivoResultadoScreen`). Las fotos se ven en pantalla.

### Corregido
- **El entreno de competición ya aparece al conectarse a PitWall.** Antes la lista solo ofrecía el entreno libre y, con un entreno de competición en marcha, decía que no había actividad. Hace falta **PitWall Manager 1.55.2** o posterior. En la lista de carriles sale el nombre de quien rueda en cada uno.

### Mejorado
- **Lap** muestra solo el botón de volver y dos tarjetas grandes, **PitWall** (rojo y blanco de la marca) y **TicTac** (sobria, en gris oscuro para que destaque la propia app), sin logo ni textos de más.
- La antigua pantalla *Histórico* pasa a llamarse **Resultados** y lista juntas las carreras de PitWall y los archivos subidos.

## [1.4.0] — 2026-10-06

### Añadido
- **La app es multidioma:** castellano, catalán, euskera, inglés, italiano, francés, portugués y neerlandés. Al abrirla **detecta el idioma del móvil**; si no es ninguno de estos, se pone en **inglés**. Se puede cambiar a mano desde el enlace del idioma en la pantalla inicial (`IdiomaScreen`), con la opción **Automático** para volver a seguir al móvil.
- **La voz también se locuta en el idioma elegido**, con frases y ordinales propios de cada idioma (`src/i18n/textos/`) y la voz del sistema correspondiente. El euskera no tiene voz de sistema en iOS: se usa la de castellano como reserva (`vozPara` en `BackgroundTtsModule.swift`).
- Las fechas del histórico y de los entrenamientos se formatean con el idioma elegido.

### Mejorado
- El consejo de posición de *Estrategia* deja de ser un texto fijo y pasa a ser un dato (`kind` + `rival`), que la pantalla compone en cada idioma.
- *Novedades* sigue en castellano en todos los idiomas, con un aviso.

## [1.3.0] — 2026-10-05

### Añadido
- **Voz: aviso de media de carrera.** Nuevo chip **Media carrera** en *Voz y ajustes* (cada 1, 2, 3 o 5 min, como los demás periódicos): tu media con todas las vueltas de todas tus mangas. Con PitWall la calcula el servidor (`raceAvgLapMs`); con TicTac, el móvil, desde que se conectó. El chip **Media** pasa a llamarse **Media manga** (tu carril en la manga en curso). Sustituye al aviso fijo de media de carrera del TicTac antiguo, que desde la v1.1.0 ya no sonaba.

### Mejorado
- **Mi turno, rediseñada para mirarla de reojo en pista.** Tarjeta principal con el carril, el tiempo restante y la **última vuelta en grande, coloreada frente a tu mejor**: morado si es tu mejor vuelta, verde si estás a menos de un 2 % y ámbar si vas más lento, con el **delta** debajo (`+0.23 vs mejor`). Las cifras tienen ancho fijo y ya no bailan al cambiar.
- **Carrera agrupada:** posición (`P3 / 8`), gaps delante y detrás **con el nombre del rival** y media para subir en una sola tarjeta.
- **Voz:** el interruptor general queda siempre a mano en la cabecera; el resto de avisos y la duración de manga del TicTac pasan a **Voz y ajustes**, plegado durante tu manga (con un resumen, p. ej. *Voz ON · 5 avisos*) y abierto mientras esperas.
- **Estrategia** y **Seguimiento** pasan a filas de acceso, con el número de cambios de goma pendientes como insignia.
- Base de diseño común (`src/ui/theme.ts` y componentes `Button`, `Card`, `Stat`, `Chip`, `NavRow`, `Section`) y respuesta visual al pulsar los botones.

### Corregido
- **PitWall: la app no se enteraba de que la manga se pausaba o se paraba.** Ahora escucha `manga:paused`, `manga:resumed` y `manga:cancelled` (el **STOP** de PitWall Manager, que anula la manga y la repite desde cero). *Mi turno* muestra un aviso (**Manga en pausa** / **Manga detenida** / **Manga terminada**) y la voz lo locuta; con la manga parada no suenan los avisos periódicos. Al terminar una manga, la pantalla conserva los datos finales y te dice tu próxima manga y carril, en vez de saltar a la siguiente antes de que arranque (`cicloManga.ts`).
- **Voz: una vuelta de centésimas exactas se locutaba en segundos.** Una vuelta de 10,00 se decía «diez segundos»; ahora se dice «diez cero cero», como el resto de tiempos (también en las medias y en «para subir»).
- **Voz: la «Media de carril» se anunciaba justo tras la primera vuelta buena**, con el mismo tiempo que esa vuelta. Ahora no se locuta hasta tener al menos **dos vueltas válidas** en la manga, sin contar salidas ni el primer paso por meta (`avisos.ts`). El valor no cambia: sigue siendo la media que da el cronometrador.

## [1.2.0] — 2026-10-02

### Añadido
- **Seguimiento de rivales.** Pantalla nueva **Seguimiento** (botón en *Mi turno*, junto a *Estrategia de neumáticos*): tu equipo o piloto, marcado «Tú», y hasta 5 rivales que elijas, cada uno con una tabla por carril (**Carril · Vueltas · Rápida · Media** y fila **Total**). Solo cuentan las mangas terminadas: la manga en curso entra al cerrarse.
- **Con PitWall Manager** (carreras por equipos, v1.37.0 o posterior): datos y lista de seguidos salen del servidor y se comparten con el Lap web del box; añade la columna **Limpia** (sin salidas). Cambiar la lista pide el PIN de 4 cifras del equipo si la carrera lo exige, y se guarda en el móvil. Se refresca al cambiar la lista, al acabar cada manga y cada minuto.
- **Con TicTac** (nuevo y antiguo): todo se calcula y guarda en este móvil (`laneTracking.ts`), solo con **Media** (el TicTac no marca salidas). La manga se cierra con el `CONFIG` de la siguiente (TicTac nuevo), con la rotación de carriles (antiguo), al acabar el reloj de manga o tras 90 s sin vueltas; si vuelven las vueltas sin manga nueva, se reabre. El acumulado sobrevive a cerrar la app durante una hora, y la pantalla tiene **Reiniciar datos**.

## [1.1.0] — 2026-10-02

### Añadido
- **TicTac antiguo (UDP): posición, gaps y todo lo del TicTac nuevo.** El TicTac antiguo solo manda el tiempo de vuelta de cada carril, así que la clasificación se calcula en el móvil (`clasificacionLocal`): por vueltas y, a igualdad, por tiempo acumulado, con el gap en meta respecto al líder. Con ella funcionan los avisos de posición, gaps en tiempo y en vueltas, tiempo restante (con la duración de manga configurada), proyección, media para subir e histórico. Es exacta si la app se conecta antes de la salida; el tramo de salida no está cronometrado y no cuenta. El reloj de manga arranca con la primera vuelta y se reinicia al detectar la rotación de carriles.

### Corregido
- **TicTac nuevo: una carrera reiniciada en el mismo milisegundo** que la anterior podía reutilizar su entrada del histórico.

## [1.0.3] — 2026-10-02

### Corregido
- **TicTac nuevo: las vueltas de tanda libre se mezclaban con la carrera.** Aparecían pilotos falsos ("Carril 1"…) en la proyección y el histórico, y la carrera empezaba anunciada como manga 2 o 3. Ahora se usa el campo `isRace` del TicTac: en tanda libre las vueltas se siguen cantando, pero no cuentan para la carrera.
- **TicTac nuevo: el `CONFIG` duplicado al arrancar contaba como una manga más.** Ahora se ignora (solo reajusta el reloj de manga al momento real de la salida).
- **TicTac nuevo: una carrera reiniciada se sumaba como manga nueva.** Si llega un `CONFIG` con los mismos pilotos en los mismos carriles tras haber corrido, se guarda lo corrido y la carrera empieza de cero como una nueva en el histórico.

## [1.0.2] — 2026-10-02

### Corregido
- **La app se cerraba al conectar con un TicTac antiguo (UDP)** cuando el puerto `12543` no se podía bindear: `react-native-udp` llama al callback de `bind` también en caso de error y `setBroadcast` lanzaba `EBADF` sin capturar. Ahora el fallo se trata como error de conexión, y el socket se crea con `reusePort` para que un reintento rápido no choque con el socket anterior.
- **No se podía volver a conectar al TicTac antiguo tras volver atrás** sin cerrar la app: la conexión anterior seguía con el puerto UDP cogido y se quedaba las respuestas. Ahora cada búsqueda o conexión manual libera antes la fuente activa, y los resultados de una búsqueda abandonada se desconectan.
- **IP local mal detectada con el iPhone conectado por cable al Mac** (`169.254.x.x`): ya no se usa para el ID del probe; se prueban todos los IDs contra la IP recordada.

## [1.0.1] — 2026-10-01

### Corregido
- **La app se cerraba al abrirla en iOS 27** al compilar con Xcode 27: ahora adopta el ciclo de vida de UIScene (`SceneDelegate`) mediante el config plugin `plugins/withSceneLifecycle.js`, que además sube a iOS 15.1 el deployment target de los pods que Xcode 27 ya no acepta.

## [1.0.0] — 2026-09-29

### Añadido
- **Primera versión de PitWall Lap.** App móvil (objetivo principal iOS) para pilotos de slot racing: se conecta al cronometrador por WiFi y locuta los tiempos de vuelta en castellano, incluso con la pantalla bloqueada.
- **Soporte de tres protocolos de cronometraje**: PitWall Manager (DS-300, socket.io + REST), Tic Tac Slot / InfoLap antiguo (UDP) y TicTac nuevo (WebSocket sobre TLS, `wss://<pc>:12543`).
- **Auto-discovery** del servidor en la WiFi local (mDNS `_pitwall-manager._tcp`, UDP broadcast para InfoLap) con fallback a IP manual.
- **Selector multi-carrera y multi-tanda** cuando el servidor tiene varias preparadas, más **modo entrenamiento** (elegir carril) y **modo pole**.
- **Cronometraje en vivo**: última vuelta, vuelta rápida, contador, posición, gaps en tiempo y vueltas, media de carril, salidas, pits y proyección final; vista de descanso con la próxima manga y su carril.
- **Voz en castellano** con TTS nativo: vueltas, vuelta rápida, cambios de posición, media manga, último minuto y 30 segundos, cambio de turno y vueltas fantasma ("vuelta ignorada" / "vuelta asignada"); modo avanzado con medias, gaps y "media para subir" cada N minutos. Funciona con la pantalla bloqueada (módulo nativo `BackgroundTts`).
- **Estrategia de neumáticos**: momento óptimo de cambio con degradación normalizada por carril, plan pautado cuando no hay degradación medible, capa de posición (adelantar/defender), modelado de la goma de los rivales y control de neumáticos del servidor (dotación y cambios reales).
- **Entrenamientos**: botón "Entreno GO" que graba stints completos (vueltas + setup de coche/motor/rueda) con comparador y gráfica.
- **Histórico offline**: dossier completo cuando termina la carrera, con Excel de resultados descargable para abrirlo sin conexión.
- **Toggles de voz** persistentes, activables en vivo desde la pantalla de carrera.
- **Control de versionado y pantalla Novedades.** La versión vive en `app.json` y se muestra en la pantalla inicial y en Novedades; este `CHANGELOG.md` es el historial único (embebido en la app) con tests que guardan la sincronía y el lockstep de versiones.
