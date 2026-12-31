# Juegos de Fin de Año 2027

* **Author:** pancho0220
* **Status:** Approved
* **Date:** 2026-12-30

---

## Overview

**Juegos de Fin de Año 2027** es una aplicación web local con frontend y backend separados (Node.js con API CRUD y persistencia en archivos JSON locales), diseñada para conducir tres juegos familiares durante la reunión de fin de año del **31 de diciembre de 2026**. Un moderador opera la aplicación desde una laptop macOS conectada en modo espejo a un proyector Samsung Freestyle o una TV por HDMI, sin conexión a internet durante el evento.

La interfaz está en español, utiliza un solo tema visual de Fin de Año 2027 con alto contraste para lectura a 3–4 metros y presenta un menú inicial de tarjetas para tres juegos aptos desde 6 años hasta adultos mayores, entregados en **3 fases incrementales** (cada fase incluye su frontend, backend y persistencia):

1. **Fase 1 — Base + *Adivina la palabra*** (dejando las tarjetas de *Adivina la película* y *Bingo* visibles como inactivas / "En construcción"): juego cronometrado de pistas verbales con aviso previo de 10 s ("dale vuelta", para que quien adivina se coloque de espaldas a la pantalla), dificultad seleccionable por turno, mezcla configurable de diccionario familiar y general (25%/75%), calificación rápida por teclado (`X` = Pasar / `B` = ¡Bien!) y banners laterales, corrección de puntaje al cierre del turno y tabla histórica por turno.
2. **Fase 2 — *Adivina la película***: mímica por equipos (2 a 10) estilo teléfono descompuesto (solo el primer integrante lee el título y lo transmite por mímica al resto), sin reloj de actuación, dificultad elegible por turno, revelar/ocultar con ventana de 1 minuto para cambiar películas desconocidas y marcador editable por equipo.
3. **Fase 3 — *Bingo***: sorteo numérico (sin letras `B-I-N-G-O`) para cartones físicos de papel, con audios del 1 al 100 pre-generados para uso local (`es-MX-DaliaNeural`), precarga de los próximos 5 números, velocidad/rango configurables y pantalla de pausa con verificación ordenada.

## The Problem

En reuniones familiares multiedad (niños de 6 años, adultos y adultos mayores), conducir juegos grupales con papelitos, cronómetros de celular o aplicaciones genéricas de internet presenta cuatro fallas operativas:

1. **Dependencia de internet y audio poco fiable**: Las apps en línea o la síntesis de voz del navegador fallan con Wi-Fi inestable, presentan entonación sintética poco natural o se cortan por políticas de reproducción automática y suspensión de audio HDMI en proyectores.
2. **Vocabulario desajustado y sin identidad familiar**: Los bancos genéricos mezclan modismos ajenos al español de México, palabras demasiado difíciles para niños de 6 años y no permiten guardar frases ni chistes internos de la familia en archivos propios que sobrevivan reinicios.
3. **Riesgo de filtraciones y pérdida de partida en pantalla compartida**: Al proyectar en modo espejo, abrir listas completas al editar palabras o perder un Bingo de 45 bolas por una recarga accidental (`Cmd+R` o gesto de trackpad) interrumpe el juego en vivo.
4. **Plazo menor a 48 horas**: Construir tres juegos, persistencia en disco, audio pre-generado y animaciones en una entrega monolítica arriesga llegar al 31 de diciembre con tres juegos incompletos en lugar de entregas funcionales verificadas una por una.

La solución separa el frontend del backend local en Node.js con almacenamiento atómico en archivos JSON, distingue los parámetros de configuración de las decisiones por turno/ronda y construye estrictamente por fase vertical (Fase 1 -> Fase 2 -> Fase 3).

## Goals

- **Operación sin internet en macOS**: Una vez pre-generados los audios del Bingo e instaladas las dependencias durante la preparación, la aplicación inicia y se ejecuta sin red (verificada con Wi-Fi apagado), proyectada en Samsung Freestyle o TV HDMI sin suspensión de pantalla ni notificaciones (usando `caffeinate -di` y modo "No molestar" en macOS).
- **Entrega incremental estricta en 3 fases**: Cerrar primero infraestructura + *Adivina la palabra* (Fase 1), después habilitar *Adivina la película* (Fase 2) y por último *Bingo* (Fase 3), manteniendo siempre una versión utilizable antes del 31 de diciembre.
- **Frontend y Backend CRUD separados sobre JSON locales**: API local con escritura atómica (`.tmp` + `rename`) y recuperación automática desde archivos por defecto para diccionarios editables (General, Familiar, Películas), configuración, historial opcional de 24 h, estado activo de partidas y puntajes con purga automática a los 7 días al arrancar el servidor.
- **Jugabilidad multiedad (6 años hasta adultos mayores)**:
  - Interfaz en español, margen seguro contra overscan (4.5%), tipografía grande de alto contraste sobre tarjeta oscura con acentos dorados (usando mayúsculas y minúsculas sin forzar todo a mayúsculas para facilitar la lectura infantil) y scroll permitido en listas largas.
  - Diccionarios iniciales seleccionados y revisados para audiencia de México en 3 niveles (`Fácil`, `Medio`, `Difícil`), con selector de dificultad por turno en *Adivina la palabra* (`+20 s` en `Fácil`) y en *Adivina la película*.
  - Animaciones seleccionadas para el tema Fin de Año 2027: `1C` (neón + sacudida/salto en botones `X`/`B`), `2A` (píldora deslizante en controles), `3C` (destello boleto VIP en tarjetas), `4B` (aparición elástica + aro dorado en palabras y números) y `5A` (chispas sutiles en márgenes + estallido en festejos).
- **No repetición dentro de cada partida/turno (mientras existan elementos disponibles) y recuperación ante recargas**:
  - *Adivina la palabra*: sin repeticiones en el turno activo (mezcla configurable 25% familiar / 75% general, respaldo automático entre diccionarios y reciclado por antigüedad solo si ambos se agotan; opción de 24 h en disco desactivada por defecto), corrección manual de puntaje al cierre del turno y tabla de puntajes con una fila por turno + fecha/hora.
  - *Adivina la película*: sin repeticiones en toda la ronda entre 2–10 equipos, ventana de 1 min para cambiar película desconocida, sin reloj de actuación y botón **Editar** en el marcador de equipos.
  - *Bingo*: solo números con voces `es-MX-DaliaNeural` pre-generadas (1–100) y precarga de los próximos 5 números, bucle encadenado al fin del audio (`ended`) + intervalo configurable, pausa con cuadrícula ordenada `1..N` + últimos 5 números, y recuperación del tablero activo tras `Cmd+R`.

## Non-Goals

- **Despliegue en Google Cloud o acceso desde celulares de invitados** en la versión del 31 de diciembre de 2026.
- **Motor de múltiples temas** (solo se implementa el tema Fin de Año 2027 usando variables CSS centralizadas para facilitar temas futuros).
- **Regla de no-repetición cruzada entre *Adivina la palabra* y *Adivina la película*** (la no-repetición es independiente dentro de cada juego).
- **Botón de Pausa o Deshacer en vivo** durante el reloj de *Adivina la palabra* (sustituido por corrección de puntaje al cierre del turno).
- **Botón "Sacar siguiente manual"**, modalidad estadounidense con letras `B-I-N-G-O` o generación/impresión de cartones en *Bingo*.
- **Síntesis de voz en tiempo real contra APIs en la nube** durante la fiesta.
- **Segunda pantalla privada de moderador o autenticación de usuarios**.

## Open Questions

Sin preguntas abiertas. Las decisiones de producto, animaciones, stack (**Vite + React + TypeScript** en frontend; **Node.js + Express** en backend) y persistencia (**5 archivos JSON separados**) quedaron cerradas según [concepts_brief.md](../../concepts_brief.md) y la revisión consolidada.

## Critical User Journeys (CUJs)

### CUJ 1: Turno de *Adivina la palabra* con dificultad infantil y ajuste de puntaje

- **Given**: El servidor local está en ejecución sin internet en la Mac conectada al proyector; existen palabras cargadas en los diccionarios General y Familiar para nivel `Fácil`; la configuración base es 60 s, +20 s en `Fácil`, mezcla 25% familiar / 75% general y enfriamiento de 500 ms.
- **When**: El operador abre *Adivina la palabra* desde el menú inicial, ingresa el nombre del jugador ("Mateo"), selecciona dificultad `Fácil` en la pantalla de inicio de turno (mostrando `80 s`), pulsa iniciar (cuenta regresiva "dale vuelta" de 10 s para que Mateo quede de espaldas a la pantalla), opcionalmente pulsa "¡Empezar ya!", califica palabras con `X` (izquierda = Pasar, `+0`) y `B` (derecha = ¡Bien!, `+1`) o mediante clic en los banners laterales animados hasta que el reloj llega a `0:00`, y en la pantalla de resumen ajusta el puntaje en `+1` antes de guardar.
- **Then**: Ninguna palabra se repite durante el turno mientras existan entradas disponibles en la dificultad elegida; si se agota el diccionario familiar de `Fácil`, continúa con el general sin detener el reloj; las teclas `X`/`B` comparten el enfriamiento de 500 ms con los clics e ignoran teclas mantenidas; al llegar a `0:00` suena la alarma final, se oculta y descarta la palabra en pantalla (sin contarla ni registrarla en el historial 24 h), se bloquean entradas y, tras confirmar el puntaje, se guarda una nueva fila en `scores.json` con nombre, dificultad, puntaje y fecha/hora de la sesión.

### CUJ 2: Ronda multiequipo de *Adivina la película* con cambio de película y edición de marcador

- **Given**: La Fase 2 está habilitada y existen películas cargadas en las 3 dificultades.
- **When**: El operador inicia una ronda configurando 3 equipos con nombres personalizados y 3 intentos por equipo (9 turnos en rotación por intento `E1-I1 -> E2-I1 -> E3-I1 -> E1-I2...`). En el turno del Equipo 1 elige dificultad `Fácil` porque actúa un niño de 6 años, verifica que la tarjeta inicia en estado `HIDDEN (oculto)` ("Película lista — que el equipo se voltee, solo mira Jugador 1"), pulsa revelar (animación `3C`), el niño no conoce el título dentro del primer minuto y el operador pulsa "Cambiar película", luego oculta el nuevo título para que el equipo actúe sin reloj, muestra la respuesta y asigna `+1`; más tarde usa el botón **Editar** en el marcador para corregir un puntaje.
- **Then**: Ninguna película (ni jugada ni cambiada) vuelve a salir en esa ronda mientras existan títulos disponibles; el botón "Cambiar película" se deshabilita al vencer el minuto sin interrumpir la mímica; el marcador y el estado de la ronda persisten en disco y, si ocurre `Cmd+R`, la pantalla se restaura siempre en estado `HIDDEN (oculto)` sin filtrar títulos.

### CUJ 3: Partida de *Bingo* con audio local, pausa para verificación y recarga accidental

- **Given**: La Fase 3 está habilitada y los 100 archivos `es-MX-DaliaNeural` (`001.mp3`–`100.mp3`) están en disco sin conexión a internet.
- **When**: El operador selecciona rango `1–90` e intervalo de `4 s`, pulsa **Iniciar**, se cantan 35 números sin superponerse con animación `4B`, alguien grita "¡Bingo!" y el operador pulsa **Pausa** (deteniendo el audio al instante), verifica los números en la cuadrícula ordenada `1–90` y la franja "Últimos 5 números", pulsa **Repetir último audio**, recarga accidentalmente la pestaña (`Cmd+R`) y luego pulsa **Reanudar** por falsa alarma.
- **Then**: Los siguientes 5 números del mazo barajado permanecen precargados en memoria; la campanilla previa mitiga el recorte inicial en HDMI (verificable con "Probar sonido"); tras `Cmd+R`, la aplicación recupera automáticamente los 35 números cantados en estado `PAUSED` con el rango bloqueado en `90`, permitiendo reanudar al pulsar el botón sin bloqueos de reproducción automática.

### CUJ 4: Administración de configuración, diccionarios seguros y limpieza pre-fiesta

- **Given**: El moderador realiza pruebas el 30 de diciembre en la Mac proyectada en modo espejo.
- **When**: Abre Configuración y Diccionarios, agrega frases familiares en el cuadro de alta rápida (manteniendo la lista existente oculta por defecto), revisa la tira "Estado del sistema", pulsa "Probar sonido" y ejecuta "Limpiar marcadores" y "Borrar historial 24 h" con confirmación antes de la reunión del 31 de diciembre.
- **Then**: Los cambios se guardan atómicamente en disco y se recargan en memoria sin exponer la lista en el proyector; "Probar sonido" verifica el audio del proyector; los puntajes de prueba quedan borrados y cualquier puntaje guardado por más de 7 días se purga automáticamente al arrancar el servidor.

---

## Technical Plan (Architecture)

### 1. Arquitectura general y despliegue local en macOS

La aplicación se organiza en tres directorios dentro del repositorio (`shared/`, `client/` y `server/`) servidos durante la reunión desde **un único proceso Node.js + Express** escuchando en `http://127.0.0.1:4027`:

- **Tipos compartidos (`shared/types.ts`)**: Único contrato TypeScript de modelos JSON, payloads REST y respuestas de salud importado por `server/` y `client/`.
- **Frontend (`client/`)**: SPA en **Vite + React 18 (TypeScript)**. En desarrollo se ejecuta con HMR y proxy a Express; para producción local se compila una vez (`npm run build`) a `client/dist/` sin enlaces externos ni CDNs.
- **Backend (`server/`)**: Servidor **Node.js + Express 4 (`"type": "module"`, TypeScript compilado a `server/dist/`)** que expone `/api/*`, sirve los MP3s de Bingo en `/audio/bingo/*` (con soporte `Range` / `206 Partial Content`) y sirve `client/dist/` como SPA tras excluir `/api/*` y `/audio/*` con respuestas `404`.
- **Arranque local (`scripts/start.sh`)**: Verifica `client/dist/index.html` y `server/dist/index.js`, envuelve `node server/dist/index.js` con `caffeinate -di` (evita que macOS suspenda la pantalla) y captura stdout/stderr hacia `logs/server.log` mediante `tee`.

```text
+-----------------------------------------------------------------------+
|  Navegador en macOS (modo espejo -> Samsung Freestyle / TV HDMI)      |
|  Vite + React 18 + TypeScript (SPA local, sin CDNs)                   |
|                                                                       |
|  +-----------------+   +----------------+   +----------------------+  |
|  | StageShell      |   | Juegos (Fases) |   | Administración       |  |
|  | tokens.css      |   | 1. Palabra     |   | - Configuración      |  |
|  | FireworksCanvas |   | 2. Película    |   | - Diccionarios       |  |
|  | AudioEngine     |   | 3. Bingo       |   | - Estado del sistema |  |
|  +-----------------+   +----------------+   +----------------------+  |
+------------------------------|-------------------------|--------------+
                               | HTTP REST (/api/*)      | Audio (/audio/bingo/*.mp3)
                               v                         v
+-----------------------------------------------------------------------+
|  Servidor local Node.js + Express (127.0.0.1:4027, caffeinate -di)    |
|                                                                       |
|  +--------------------+   +----------------------------------------+  |
|  | Rutas REST CRUD    |-->| JsonStore (memoria + cola por archivo  |  |
|  | contentRoutes.ts   |   | con aislamiento de errores + escritura |  |
|  | gameRoutes.ts      |   | atómica .tmp -> rename)                |  |
|  +--------------------+   +-------------------+--------------------+  |
|                                               |                       |
|  +--------------------+      +----------------+----------------+      |
|  | Purga al arranque  |      v                                 v      |
|  | scores > 7 días    |  server/data/ (mutable)    server/defaults/   |
|  | (recordedAt UTC)   |  - dictionaries.json       (solo lectura)     |
|  +--------------------+  - settings.json                              |
|                          - history.json            server/assets/     |
|                          - scores.json               audio/bingo/     |
|                          - active_state.json       001.mp3..100.mp3   |
+-----------------------------------------------------------------------+
```

### 2. Persistencia local en 5 archivos JSON y tolerancia a fallos

`JsonStore` mantiene el estado canónico en memoria y serializa escrituras por archivo mediante una cola de promesas con aislamiento de rechazos (`tail = tail.catch(() => undefined).then(op)`) y escritura atómica (`.tmp` en el mismo directorio -> `rename`), actualizando la copia en memoria únicamente tras `rename` exitoso. Todas las rutas de disco se resuelven respecto a `import.meta.url` (independientes del directorio actual de trabajo) y pueden inyectarse por constructor para pruebas aisladas.

Los 5 archivos en `server/data/` (con `schemaVersion: 1` uniforme y respaldos de solo lectura en `server/defaults/`):

1. `dictionaries.json`: `{ schemaVersion: 1, general: DictionaryItem[], family: DictionaryItem[], movies: DictionaryItem[] }` donde cada `DictionaryItem` es `{ id: string, text: string, difficulty: 'facil' | 'medio' | 'dificil' }` (sin campo `pool` redundante). En `init()`, si el archivo ya existe pero algún pool está vacío (p. ej. al habilitar Fase 2 y cargar `movies`), se rellena ese pool desde `server/defaults/dictionaries.json` sin tocar las frases familiares guardadas.
2. `settings.json`: `{ schemaVersion: 1, wordGuess: { baseDurationSec, easyBonusSec, debounceMs, familyRatioPct, noRepeat24h, defaultDifficulty }, movieGuess: { swapWindowSec, defaultAttempts, defaultDifficulty }, bingo: { defaultMaxNumber, defaultIntervalSec } }`. Al arrancar se fusiona superficialmente cada sección contra sus valores por defecto.
3. `history.json`: `{ schemaVersion: 1, wordGuess: Array<{ itemId: string, usedAt: number }> }` exclusivamente para el modo opcional de 24 h de *Adivina la palabra* (sin arreglo muerto para películas). Las entradas expiradas (`Date.now() - usedAt > 86_400_000`) se podan en disco al arrancar y en cada escritura.
4. `scores.json`: `{ schemaVersion: 1, wordGuess: Array<{ id, playerName, difficulty, score, recordedAt }>, movieGuess: Array<{ id, teamName, score, recordedAt }> }`. Al arrancar el servidor se purga cualquier entrada de **ambos** arreglos con `Date.now() - recordedAt > 604_800_000` (7 días exactos en milisegundos UTC, seguro al cruzar la medianoche del 31/12/2026 al 01/01/2027).
5. `active_state.json` (activado en Fase 2 para `movieGuess` y Fase 3 para `bingo`): `{ schemaVersion: 1, movieGuess: MovieActiveState | null, bingo: BingoActiveState | null }`. Durante una ronda activa de *Adivina la película*, `active_state.movieGuess.teams` es la **única fuente de verdad**; el backend sincroniza los puntajes de equipos a `scores.json` dentro de la misma operación de servidor al editar o cerrar ronda, eliminando dobles escrituras desde el cliente.

**Auto-recuperación**: Si falta un archivo en `server/data/`, se copia desde `server/defaults/`. Si falla `JSON.parse()`, el archivo dañado se renombra a `<archivo>.corrupt.<timestamp>.bak`, se restaura el default y se registra la advertencia en `GET /api/health` y en el log del servidor.

### 3. Contrato de API REST CRUD

Todas las rutas utilizan slugs en **`kebab-case`** validados por lista blanca (`:pool` ∈ `general | family | movies`; `:game` ∈ `word-guess | movie-guess | bingo`). Cualquier error devuelve el envoltorio JSON estándar `{ error: { code: string, message: string, details?: unknown } }`.

| Método y Ruta | Fase | Request / Validación | Response y Códigos HTTP |
| :--- | :---: | :--- | :--- |
| `GET /api/health` | 1 (MP3 en 3) | — | `200`: `{ ok, countsByPool, recoveryWarnings, lastWriteAt, bingoAudio?: { present, expected: 100, minBytes: 2048 } }` (conteo MP3 cacheado al arranque en Fase 3). |
| `GET /api/settings` | 1 | — | `200`: `SettingsFile`. |
| `PUT /api/settings` | 1 | Parche parcial profundo por sección validado contra rangos cerrados (ver tabla en Plan de Implementación). | `200`: `SettingsFile` actualizado; `400` si algún valor sale de rango o tipo. |
| `GET /api/dictionaries` | 1 | — | `200`: `DictionariesFile` + conteos por dificultad. |
| `POST /api/dictionaries/:pool/items` | 1 | `{ items: [{ text, difficulty }] }` (1 o más). Recorta espacios, descarta vacíos y deduplica en el `:pool` por texto normalizado (minúsculas sin acentos). | `201`: `{ added: DictionaryItem[], skippedDuplicates: number, skippedEmpty: number }`; `400` si `:pool` o payload inválidos. |
| `PUT /api/dictionaries/:pool/items/:id` | 1 | `{ text?, difficulty? }`. Valida duplicado contra otros ítems del mismo `:pool`. | `200`: `DictionaryItem`; `400` inválido; `404` id inexistente; `409` texto duplicado. |
| `DELETE /api/dictionaries/:pool/items/:id` | 1 | Permite borrar cualquier ítem existente (la advertencia si queda en `0` vive en UI). | `200`: `{ deletedId }`; `404` id inexistente. |
| `GET /api/scores` | 1 | — | `200`: `{ wordGuess` (`score DESC, recordedAt DESC`), `movieGuess` (`score DESC, recordedAt DESC`) `}`. |
| `POST /api/scores/word-guess` | 1 | `{ playerName, difficulty, score }` (`playerName` no vacío, `score` entero `>= 0`). | `201`: registro creado con `recordedAt: Date.now()`; `400` inválido. |
| `DELETE /api/scores/:game` | 1 | `:game` ∈ `word-guess | movie-guess`. Si es `movie-guess` y hay ronda activa, reinicia puntajes a `0` en `active_state`. | `200`: `{ cleared: game }`; `400` si `:game` inválido. |
| `GET /api/history/word-guess` | 1 | Filtra dinámicamente `Date.now() - usedAt <= 86_400_000`. | `200`: `{ items: [{ itemId, usedAt }] }`. |
| `POST /api/history/word-guess/mark` | 1 | `{ itemIds: string[] }` (palabras calificadas del turno). | `200`: `{ marked: number }`; `400` inválido. |
| `DELETE /api/history/word-guess` | 1 | — | `200`: `{ cleared: true }`. |
| `GET /api/active-state` | 2 / 3 | — | `200`: `ActiveStateFile`. |
| `PUT /api/active-state/:game` | 2 / 3 | `:game` ∈ `movie-guess | bingo`. En `movie-guess`, si viene `syncScores: true` (botón Editar o fin de ronda), actualiza `scores.movieGuess` con `recordedAt: Date.now()` en la misma operación del servidor. | `200`: estado guardado; `400` inválido. |
| `DELETE /api/active-state/:game` | 2 / 3 | `:game` ∈ `movie-guess | bingo`. | `200`: `{ cleared: game }`; `400` inválido. |

### 4. Superficies del Frontend, Navegación y Sistema Visual 2027

- **Navegación SPA sin librería externa**: `App.tsx` gestiona rutas URL reales (`/`, `/word-guess`, `/movie-guess`, `/bingo`, `/settings`, `/dictionaries`) mediante `window.history.pushState` y `popstate`, restringiendo rutas cuya fase no esté habilitada en `ENABLED_PHASES` (redirigiendo a `/`). Así, presionar `Cmd+R` recarga la misma pantalla y recupera la partida desde `GET /api/active-state`.
- **Base visual compartida (`StageShell` + `tokens.css`)**: Paleta de alto contraste Fin de Año 2027, margen seguro de 4.5% contra overscan, prevención de retroceso accidental en trackpad, protección `beforeunload` en partidas activas y en resumen sin guardar, botón de pantalla completa y lienzo `FireworksCanvas` (**animación `5A`**: chispas sutiles en márgenes durante reposo, pausadas durante lectura activa cuando no hay partículas y ráfagas doradas/blancas al festejar).
- **Controles y animaciones cerradas**:
  - `1C` (neón lateral + sacudida en `Pasar` / elevación en `¡Bien!`) en banners de *Adivina la palabra*.
  - `2A` (píldora dorada deslizante con inercia en `SegmentedDifficulty` y sliders `<input type="range">` estilizados con CSS).
  - `3C` (destello de boleto VIP con barrido diagonal dorado) al revelar/ocultar en *Adivina la película*.
  - `4B` (aparición elástica + aro expansivo dorado) al mostrar cada palabra nueva y cada bola de Bingo.
- **Separación de superficies**: Menú inicial con 3 tarjetas (en Fase 1, *Adivina la película* y *Bingo* muestran insignia "En construcción"), vistas de juego sin controles de administración visibles, módulo de **Configuración** (pestañas habilitadas por fase + tira "Estado del sistema" + botón "Probar sonido" + botón explícito "Guardar cambios") y **Diccionarios** (cuadro de alta rápida arriba y lista existente oculta tras botón *"Mostrar lista — que nadie mire la pantalla"*).

### 5. Motores de juego y máquinas de estado por fase

#### Fase 1 — *Adivina la palabra*
- **Máquina de estados**: `SETUP` (nombre + selector `2A` de dificultad mostrando duración `base` o `base + 20 s` + tabla de puntajes) -> `COUNTDOWN_10S` (aviso "Dale vuelta" de 10 s + botón **"¡Empezar ya!"**) -> `PLAYING` -> `SUMMARY` (resumen con ajuste manual `+1`/`-1` con piso en `0` antes de guardar).
- **Reglas de mazo y puntuación (`WordDeckEngine`)**:
  - Al iniciar el turno, si `family[diff] + general[diff] === 0`, se impide iniciar con aviso al operador.
  - Mezcla determinista por acumulador proporcional (`acc = 0`; por extracción `acc += familyRatioPct`; si `acc >= 100`, `acc -= 100` y extrae de `family`; en caso contrario extrae de `general`) sobre bolsas barajadas con Fisher-Yates.
  - Respaldo determinista en 3 niveles para evitar bloqueos con el filtro 24 h activo: (1) frescas con respaldo simétrico `family <-> general`, (2) usadas en las últimas 24 h ordenadas por `usedAt` más antiguo (LRU 24 h), (3) reciclado LRU del turno actual (mostrando aviso no bloqueante en `SUMMARY`).
  - Calificación: `B` (o `→`) suma `+1` (`¡Bien!`); `X` (o `←`) suma `0` (`Pasar`, sin penalización). Un único enfriamiento configurable (`500 ms` por defecto) protege tanto teclas como clics en banners.
  - Al llegar a `0:00`: se oculta y descarta la palabra actual (no suma punto ni se envía a `POST /api/history/word-guess/mark`), se bloquean entradas y suena la alarma final. Al confirmar en `SUMMARY`, se guarda la fila en `scores.json` y, solo si `noRepeat24h === true`, se marcan las palabras calificadas del turno.

#### Fase 2 — *Adivina la película*
- **Ronda y rotación**: Configuración inicial de 2–10 equipos editables y número de intentos por equipo (`1–10`). Rotación round-robin por intento (`E1-I1 -> E2-I1 -> ... -> E1-I2`). Los `PUT /api/active-state/movie-guess` se encadenan en una cola de promesas en el cliente sin bloquear la interfaz.
- **Máquina de estados**:
  1. `TURN_SETUP`: muestra equipo e intento actual y selector rápido `2A` de dificultad (`Fácil`/`Medio`/`Difícil`) según quien vaya a actuar primero.
  2. `HIDDEN (oculto)`: tarjeta cerrada sin montar el título en el DOM ("Película lista — que el equipo se voltee, solo mira Jugador 1"). Tras cualquier `Cmd+R`, la vista restaura siempre en `HIDDEN (oculto)`.
  3. `REVEALED`: ejecuta animación `3C`, muestra el título y habilita el botón **"Cambiar película"** durante `settings.movieGuess.swapWindowSec` (60 s por defecto, temporizador solo en memoria que se reinicia si se muestra una película nueva). La película cambiada entra en `usedMovieIds` (descartada toda la ronda). Si se agotan los títulos de la dificultad elegida, se respalda con otras dificultades no usadas en la ronda y se deshabilita "Cambiar película" si ya no quedan títulos disponibles.
  4. `ACTING_HIDDEN`: oculta el título con `3C`; actuación y adivinanza sin límite de tiempo.
  5. `ANSWER_AWARD`: muestra respuesta y botones **"Adivinó (+1)"** (con festejo `5A`) o **"No adivinó (0)"**. Al completar el último turno pasa a `ROUND_COMPLETE` y sincroniza el marcador final a `scores.json`.
- **Corrección de marcador**: Botón **Editar** en la tabla de equipos (ajuste con piso `0` y botón "Guardar") que envía un único `PUT /api/active-state/movie-guess` con `syncScores: true`.

#### Fase 3 — *Bingo*
- **Máquina de estados**: `IDLE` (elección de `maxNumber` en `10–100` con accesos `75`/`90`/`100` e `intervalSec` en `1–30 s`) -> `RUNNING` (`maxNumber` bloqueado) <-> `PAUSED` (cuadrícula ordenada `1..maxNumber` con scroll permitido + franja "Últimos 5 números" + **Repetir último audio**) -> `FINISHED` (al cantar la bola `maxNumber`, mantiene cuadrícula, **Repetir último audio** y **Nuevo juego**).
- **Tubería única de audio (`AudioEngine`)**: Al iniciar partida se baraja `deckOrder` y se guarda en `active_state.json`. Un precargador decodifica en memoria únicamente los **próximos 5 números** como `AudioBuffer` sobre el mismo `AudioContext` desbloqueado en el primer clic (sin `HTMLAudioElement`, evitando bloqueos de autoplay en Safari macOS). Antes de cada número se emite una campanilla suave breve (~250–300 ms) para despertar el canal HDMI y avisar a la sala, seguida del `AudioBufferSourceNode` de `DaliaNeural`. Un contador `playEpoch` monotónico descarta callbacks de eventos obsoletos al pulsar **Pausa**, **Repetir último audio** (disponible solo en `PAUSED`/`FINISHED`) o al vencer el temporizador de respaldo (`buffer.duration * 1000 + 500 ms`). Si un MP3 individual falla al cargarse o decodificarse, suena de inmediato una doble campana en Web Audio con aviso no bloqueante y continúa tras `intervalSec`.
- **Recuperación tras `Cmd+R`**: Al cargar `BingoPage` con `active_state.bingo` existente, cualquier estado `RUNNING` se degrada automáticamente a `PAUSED`, mostrando la cuadrícula de números ya cantados y el botón **Reanudar** (cuyo clic desbloquea `AudioContext`).

### 6. Contenido inicial para México (desde 6 años)

Se proveen semillas en `server/defaults/dictionaries.json` con UUID v4 estáticos versionados, sin duplicados por texto normalizado y vocabulario revisado para familias en México:
- **Fase 1 — General (`general`)**: `>= 45` entradas por dificultad (`135–150` totales: objetos/animales/comidas en `facil` para niños de 6 años; cultura mexicana, tradiciones y dichos sencillos en `medio`; refranes mexicanos y conceptos más retadores en `dificil`).
- **Fase 1 — Familiar (`family`)**: `>= 12` ejemplos editables repartidos en las 3 dificultades (`>= 4` por nivel).
- **Fase 2 — Películas (`movies`)**: `>= 30` títulos por dificultad (`90–120` totales: películas animadas y familiares muy reconocibles en México en `facil`, clásicos familiares en `medio` y mímica retadora apta para familia en `dificil`).

---

## Alternatives Considered

### Alternativa A: Arquitectura sin backend (archivos estáticos + `localStorage`)

- **Pros**: Elimina rutas CRUD y lógica de escritura a disco, reduciendo tiempo inicial con un servidor estático simple.
- **Cons**: Los diccionarios familiares editados y puntajes quedarían ligados al caché de un navegador específico (`localStorage`) en lugar de archivos JSON portables en disco, vulnerando el requisito de persistencia en archivos locales y separación frontend/backend acordado en [concepts_brief.md](../../concepts_brief.md).
- **Reason for Rejection**: Mayor fragilidad de los diccionarios familiares frente a limpieza de caché o cambio de navegador; el riesgo de plazo (<48 h) se mitiga mediante entregas verticales estrictas (Fase 1 -> Fase 2 -> Fase 3) en lugar de eliminar el backend.

### Alternativa B: Frontend en HTML/CSS/ES Modules nativos (con Express o `node:http` nativo)

- **Pros**: Omite el paso `vite build` y, con `node:http`, evita instalar paquetes `npm`.
- **Cons**: Exige sincronizar manualmente el DOM en pantallas con múltiples estados, formularios de configuración y listas editables; además, un servidor `node:http` manual requiere implementar correctamente cabeceras `Range` / `206 Partial Content` y manejo de estáticos.
- **Reason for Rejection**: Vite + React 18 (TypeScript) y Express 4 reducen errores de sincronización de estado en UI, comparten tipos con el servidor (`shared/types.ts`) y resuelven estáticos/API de forma directa.

### Alternativa C: Almacenamiento en 1 archivo (`db.json`) o 2 archivos (`content.json` + `runtime.json`)

- **Pros**: Menos archivos que administrar y atomicidad implícita entre dominios agrupados.
- **Cons**: Escrituras frecuentes en vivo (cada bola de Bingo o turno) reescribirían bloques ajenos, incluidos los diccionarios familiares, ampliando el radio de impacto ante un fallo o edición manual defectuosa.
- **Reason for Rejection**: Separar 5 archivos por dominio aísla los diccionarios y la configuración de las escrituras en partida, simplificando respaldos y recuperación por dominio.

### Alternativa D: Despliegue en Google Cloud y motor de múltiples temas en v1

- **Pros**: Acceso desde múltiples dispositivos y personalización visual para otras celebraciones.
- **Cons**: Introduce dependencia de Wi-Fi durante la fiesta, provisión en nube, autenticación y complejidad de temas que compiten con el plazo <48 h.
- **Reason for Rejection**: Incompatible con el requisito de operación local sin internet y entrega antes del 31 de diciembre; `tokens.css` y `StageShell` dejan preparada la futura extensión sin construir el motor ahora.

### Alternativa E: Voz del Bingo vía Web Speech API, macOS `say` (`Paulina`/`Mónica`), `Google TTS` o `JorgeNeural`

- **Pros**: Web Speech API y `say` no requieren descarga previa de MP3s.
- **Cons**: En pruebas de audio locales, `Paulina`, `Mónica` y `Google TTS` mostraron entonación más mecánica que `es-MX-DaliaNeural`, y Web Speech API varía según navegador y carece de control preciso de duración/parada.
- **Reason for Rejection**: Menor claridad y naturalidad en español de México frente a los 100 MP3s pre-generados de `es-MX-DaliaNeural` reproducidos sobre `AudioContext`.

### Alternativa F: Regla de no-repetición cruzada entre *Adivina la palabra* y *Adivina la película*

- **Pros**: Evitaría que un título visto como palabra vuelva a salir en mímica la misma noche.
- **Cons**: Acopla los pools e historiales de dos juegos con ciclos distintos (turno de 60–80 s vs. ronda completa de equipos) y obliga a reconciliar duplicados entre archivos en plazo <48 h.
- **Reason for Rejection**: Acoplamiento innecesario entre dominios de juego; mantener no-repetición independiente por juego simplifica el modelo y elimina código de cruce (acordado en [concepts_brief.md](../../concepts_brief.md)).

### Alternativa G: Atajos `Enter`/`Espacio`, pausa/deshacer en vivo en *Adivina la palabra*, `-1` permanente en *Adivina la película* y avance manual en *Bingo*

- **Pros**: Controles granulares adicionales durante el juego.
- **Cons**: `Enter` y `Espacio` disparan botones enfocados en HTML por accidente; controles extra durante rondas rápidas aumentan errores de operación en cuartos ruidosos.
- **Reason for Rejection**: Riesgo de disparos accidentales y fricción operativa; sustituidos por `X`/`B` con enfriamiento compartido, corrección de puntaje en `SUMMARY`, botón **Editar** en la tabla de equipos y control `Iniciar/Pausar/Reanudar/Repetir` en Bingo.

### Alternativa H: Otras variantes de animación (`1A/1B`, `2B`, `3A/3B`, `4A/4C`, `5B`)

- **Pros**: Estilos alternativos (giro 3D, telón lateral, deslizamiento de tarjetas, serpentinas continuas).
- **Cons**: Serpentinas continuas (`5B`) y desplazamientos laterales amplios (`4A`) añaden movimiento constante alrededor del área de lectura en proyector; giros 3D (`3A`) tienen mayor costo de composición GPU en pantallas espejo.
- **Reason for Rejection**: Las variantes elegidas (`1C`, `2A`, `3C`, `4B`, `5A`, registradas en [concepts_brief.md](../../concepts_brief.md)) concentran la animación en momentos de transición/festejo y mantienen el área central de lectura estática y legible a 3–4 metros.

---

## Risks & Limits

### Modos de fallo y mitigaciones

| Riesgo | Impacto | Mitigación |
| :--- | :--- | :--- |
| Caída o rate-limit de `edge-tts` al pre-generar 100 MP3s | Bingo sin voz `DaliaNeural` en Fase 3 | Ejecutar `npm run generate:bingo-audio` con antelación (pausa 400 ms, backoff exponencial, escritura atómica e idempotencia); si un MP3 falta en vivo, emitir doble campana Web Audio y continuar sin bloquear. |
| Puerto `4027` ocupado (`EADDRINUSE`) al arrancar | La aplicación no levanta antes de la fiesta | Detectar `EADDRINUSE` en `server/src/index.ts` e imprimir comando exacto para liberar el puerto o usar variable `PORT`. |
| Suspensión de audio HDMI o bloqueo de autoplay en Safari/Chrome | Primera sílaba cortada o silencio tras `Cmd+R` | Tubería única `AudioContext` + `AudioBuffer`, campanilla breve (~250–300 ms) previa al número, degradación forzada a `PAUSED` tras `Cmd+R` y botón "Probar sonido" previo al evento. |
| Agotamiento de diccionario en dificultad `Fácil` en vivo | Turno detenido o película sin opciones | Respaldo automático en 3 niveles en `WordDeckEngine` (`frescas -> LRU 24h -> LRU turno`) y respaldo a otras dificultades no usadas en *Adivina la película*. |
| Recarga accidental (`Cmd+R` / gesto trackpad) | Pérdida de 40+ bolas de Bingo o ronda de equipos | `overscroll-behavior-x: none`, confirmación `beforeunload`, rutas URL reales y persistencia inmediata en `active_state.json`. |
| Archivo JSON truncado por cierre abrupto | Error al reiniciar servidor | Escritura atómica `.tmp -> rename` con cola serializada aislada por `.catch()` y auto-recuperación desde `server/defaults/` moviendo el archivo dañado a `.corrupt.<ts>.bak`. |

### Seguridad local y límites de capacidad

- **Superficie local**: El servidor escucha exclusivamente en `127.0.0.1` (sin exposición a LAN/Wi-Fi ni autenticación de usuarios). Todos los parámetros de ruta (`:pool`, `:game`) se validan contra listas blancas y resuelven mediante un mapa estático `Record<Domain, string>` (impidiendo *path traversal*); Express limita cuerpos JSON a `1mb` y React escapa por defecto el texto ingresado en diccionarios y nombres.
- **Límites operativos**: Proceso Node.js único en memoria; pantalla única compartida en modo espejo (la edición de diccionarios oculta la lista por defecto); tope de `2–10` equipos en *Adivina la película* y rango `10–100` en *Bingo*; ventana de construcción menor a 48 horas protegida por entrega incremental en 3 fases.

---

## Non-Functional Requirements

- **Operación sin conexión (solo local)**: Cero peticiones a CDNs externos (pila de fuentes del sistema macOS, íconos SVG en línea, canvas de fuegos artificiales local y 100 MP3s en disco). La verificación final se ejecuta con el Wi-Fi de macOS apagado.
- **Legibilidad y proyección**: Margen seguro de 4.5% contra overscan en Samsung Freestyle / HDMI, contraste ≥14:1 en la tarjeta principal (`#FFF8E7` sobre superficie oscura), tipografía mixta escalada por longitud y scroll vertical permitido en listas largas (10 equipos, tabla de puntajes, diccionarios y cuadrícula de 100 números).
- **Integridad de datos y cruce de medianoche (`2026 -> 2027`)**: Todas las ventanas de 24 h (`86_400_000 ms`) y 7 días (`604_800_000 ms`) se calculan en milisegundos UTC (`Date.now()`).
- **Prevención de suspensión y temporizadores**: Lanzamiento con `caffeinate -di`, confirmación `beforeunload`, lista previa de activar "No molestar" en macOS y temporizadores calculados contra `performance.now()` para evitar deriva acumulada respecto al reloj del sistema.
- **Observabilidad local**: Salida estándar del servidor capturada a consola y `logs/server.log` desde `scripts/start.sh`, más tira "Estado del sistema" (`GET /api/health`) y botón "Probar sonido" en Configuración.

---

## Future Improvements

- **Despliegue en Google Cloud (Cloud Run + Firestore/GCS)**: Sustituir `JsonStore` detrás de su interfaz de almacenamiento para operar en la nube.
- **Motor de múltiples temas**: Aprovechar `tokens.css` y `StageShell` para intercambiar paletas de distintas celebraciones sin modificar los motores de juego.
- **Vista remota simplificada de moderador**: Interfaz en red local para editar diccionarios o controlar turnos desde un teléfono sin proyectar controles.

---

## Detailed Implementation Plan

La implementación sigue **3 fases verticales estrictas** para garantizar entregas verificables antes del 31 de diciembre:
- **Fase 1**: Infraestructura base + Configuración/Diccionarios (solo `general` y `family`) + ***Adivina la palabra*** (tarjetas de *Adivina la película* y *Bingo* marcadas "En construcción").
- **Fase 2**: `active_state.json` (`movieGuess`), pool `movies` y ***Adivina la película***.
- **Fase 3**: Script `edge-tts` (`es-MX-DaliaNeural`), 100 MP3s validados, `active_state.bingo` y ***Bingo***.

### Esquemas JSON exactos y tabla de validación

```ts
// shared/types.ts
export type Difficulty = 'facil' | 'medio' | 'dificil';
export type DictionaryPool = 'general' | 'family' | 'movies';
export type GameSlug = 'word-guess' | 'movie-guess' | 'bingo';

export interface DictionaryItem {
  id: string;
  text: string;
  difficulty: Difficulty;
}
export interface DictionariesFile {
  schemaVersion: 1;
  general: DictionaryItem[];
  family: DictionaryItem[];
  movies: DictionaryItem[];
}
export interface SettingsFile {
  schemaVersion: 1;
  wordGuess: {
    baseDurationSec: number;   // entero 15..300 (default 60)
    easyBonusSec: number;      // entero 0..120 (default 20)
    debounceMs: number;        // entero 100..2000 (default 500)
    familyRatioPct: number;    // entero 0..100 (default 25)
    noRepeat24h: boolean;      // default false
    defaultDifficulty: Difficulty; // default 'medio'
  };
  movieGuess: {
    swapWindowSec: number;     // entero 15..300 (default 60)
    defaultAttempts: number;   // entero 1..10 (default 3)
    defaultDifficulty: Difficulty; // default 'medio'
  };
  bingo: {
    defaultMaxNumber: number;  // entero 10..100 (default 90)
    defaultIntervalSec: number; // entero 1..30 (default 4)
  };
}
export interface HistoryFile {
  schemaVersion: 1;
  wordGuess: Array<{ itemId: string; usedAt: number }>;
}
export interface ScoresFile {
  schemaVersion: 1;
  wordGuess: Array<{ id: string; playerName: string; difficulty: Difficulty; score: number; recordedAt: number }>;
  movieGuess: Array<{ id: string; teamName: string; score: number; recordedAt: number }>;
}
export interface MovieActiveState {
  status: 'TURN_SETUP' | 'HIDDEN' | 'REVEALED' | 'ACTING_HIDDEN' | 'ANSWER_AWARD' | 'ROUND_COMPLETE';
  teams: Array<{ id: string; teamName: string; score: number }>;
  attemptsPerTeam: number;
  currentTeamIdx: number;
  currentAttempt: number;
  usedMovieIds: string[];
  currentMovieId: string | null;
  currentDifficulty: Difficulty;
}
export interface BingoActiveState {
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'FINISHED';
  maxNumber: number;
  intervalSec: number;
  deckOrder: number[];
  drawnNumbers: number[];
  updatedAt: number;
}
export interface ActiveStateFile {
  schemaVersion: 1;
  movieGuess: MovieActiveState | null;
  bingo: BingoActiveState | null;
}
export interface HealthStatus {
  ok: boolean;
  countsByPool: Record<DictionaryPool, Record<Difficulty, number>>;
  recoveryWarnings: string[];
  lastWriteAt: number | null;
  bingoAudio?: { present: number; expected: 100; minBytes: 2048 };
}
```

### Target Files to Create/Modify (Allowlist exacta)

#### A. Raíz, tipos compartidos y scripts operativos

1. `package.json` (**Create — Fase 1**): Workspaces `client` y `server`; `devDependencies`: `concurrently`; scripts: `dev` (`concurrently -n server,client "npm -w server run dev" "npm -w client run dev"`), `build` (`npm -w client run build && npm -w server run build`), `start` (`./scripts/start.sh`), `typecheck` (`npm -w client run typecheck && npm -w server run typecheck`), `test` (`npm -w server run test && npm -w client run test`), `generate:bingo-audio` (`.venv/bin/python scripts/generate-bingo-audio.py`).
2. `.gitignore` (**Create — Fase 1**): Ignorar `node_modules/`, `client/dist/`, `server/dist/`, `server/data/*.json`, `server/data/*.tmp`, `server/data/*.bak`, `logs/` y `.venv/`.
3. `shared/types.ts` (**Create — Fase 1**): Interfaces literales definidas arriba, importadas por `server/` y `client/`.
4. `scripts/start.sh` (**Create — Fase 1**): Permisos `+x`, `set -euo pipefail`, resolución de raíz vía `SCRIPT_DIR`, verifica `client/dist/index.html` y `server/dist/index.js` (saliendo con código `1` y comando `npm run build` si faltan), crea `logs/`, y ejecuta `exec caffeinate -di node server/dist/index.js 2>&1 | tee -a logs/server.log` (con fallback a `exec node ...` si no existe `caffeinate`).
5. `README.md` (**Create — Fase 1; Modify — Fases 2–3**): Instrucciones de instalación, `npm run build`, `npm start`, creación de `.venv` con `scripts/requirements.txt` y lista de verificación previa al evento en macOS (modo "No molestar", conexión Samsung Freestyle / HDMI, abrir `http://127.0.0.1:4027`, "Probar sonido", "Limpiar marcadores" y prueba con Wi-Fi apagado).
6. `scripts/requirements.txt` (**Create — Fase 3**): `edge-tts>=6.1.12`.
7. `scripts/generate-bingo-audio.py` (**Create — Fase 3**): Script Python de preparación previa (requiere internet al generar, para uso offline después). Usa `asyncio` y `edge_tts.Communicate(text, "es-MX-DaliaNeural")` con tabla explícita en español (`"uno"`..`"cien"`), crea `server/assets/audio/bingo/`, omite archivos existentes `> 2048 bytes` salvo `--force`, escribe a `.mp3.tmp` + `os.replace`, aplica pausa de `400 ms` y hasta 5 reintentos con backoff exponencial (`1 s, 2 s, 4 s, 8 s, 16 s`), y valida al final existencia y tamaño `> 2048 bytes` de los 100 archivos (código de salida `1` si falta alguno).
8. `server/assets/audio/bingo/*.mp3` (**Generated Output — Fase 3**): 100 archivos `001.mp3`–`100.mp3` producidos por `npm run generate:bingo-audio`.

#### B. Backend (`server/`)

9. `server/package.json` (**Create — Fase 1**): `"type": "module"`; `dependencies`: `express@^4.21.2`; `devDependencies`: `typescript`, `tsx`, `@types/express@^4.17.21`, `@types/node`, `vitest`, `supertest`, `@types/supertest`; scripts `dev` (`tsx watch src/index.ts`), `build` (`tsc -p tsconfig.json`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`).
10. `server/tsconfig.json` (**Create — Fase 1**): `strict: true`, `module: "NodeNext"`, `moduleResolution: "NodeNext"`, `outDir: "dist"`, `rootDir: ".."`, incluyendo `src/` y `../shared/types.ts` (imports relativos con extensión `.js`).
11. `server/vitest.config.ts` (**Create — Fase 1**): Configuración de entorno `node` para `server/tests/*.test.ts`.
12. `server/src/utils/normalize.ts` (**Create — Fase 1**): `normalizeText(input)` (trim, colapso de espacios, minúsculas, NFD sin diacríticos), `mergeSettingsDefaults(defaults, loaded)` (spread por sección) y `validateSettingsPatch(patch)` aplicando todas las cotas de la tabla de `SettingsFile` (enteros/enums/booleanos).
13. `server/src/storage/jsonStore.ts` (**Create — Fase 1; Modify — Fase 2/3**): Clase `JsonStore({ dataDir, defaultsDir })` con mapa estático `Record<Domain, string>` para los 5 archivos. En `init()`: crea `dataDir`, copia faltantes desde `defaultsDir`, mueve JSON dañados a `.corrupt.<ts>.bak` registrando `recoveryWarnings`, rellena pools vacíos de `dictionaries.json` desde `defaults/` (habilitando `movies` en Fase 2 sin pisar `family`), aplica `mergeSettingsDefaults`, poda `history.wordGuess` > 24 h y purga `scores.wordGuess` y `scores.movieGuess` con `Date.now() - recordedAt > 604_800_000`. En `save()`: cola por archivo protegida con `.catch(() => undefined)`, escritura `.tmp` + `fs.rename` y actualización en memoria solo tras `rename` exitoso.
14. `server/src/routes/contentRoutes.ts` (**Create — Fase 1; Modify — Fase 3**): Rutas `GET /api/health` (en Fase 3 incluye `bingoAudio` cacheado al arranque), `GET/PUT /api/settings`, `GET/POST/PUT/DELETE /api/dictionaries/*` (lista blanca de `:pool`, deduplicación por `normalizeText` con `409` en `PUT`, `200` en `DELETE`).
15. `server/src/routes/gameRoutes.ts` (**Create — Fase 1; Modify — Fase 2/3**): En Fase 1: `GET /api/scores`, `POST /api/scores/word-guess`, `DELETE /api/scores/:game`, `GET/POST/DELETE /api/history/word-guess`. En Fase 2–3: `GET/PUT/DELETE /api/active-state/:game` (en `movie-guess` con `syncScores: true`, sincroniza `scores.movieGuess` con `recordedAt: Date.now()` en la misma operación del servidor).
16. `server/src/app.ts` (**Create — Fase 1**): Fábrica `createApp({ store, audioDir, clientDistDir, bingoAudioStatus? })`: monta `express.json({ limit: '1mb' })`, `contentRoutes`, `gameRoutes`, `404` JSON para `/api/*`, `express.static(audioDir)` + `404` para `/audio/*`, `express.static(clientDistDir)` y middleware SPA `app.use` (sin `*`, solo `GET` que acepta HTML) hacia `index.html`, más manejador global de errores JSON.
17. `server/src/index.ts` (**Create — Fase 1**): Resuelve rutas desde `import.meta.url` (independiente del CWD), inicializa `JsonStore`, en Fase 3 escanea una vez `001.mp3`–`100.mp3` (>2048 B), levanta Express en `127.0.0.1` puerto `process.env.PORT ?? 4027` y muestra instrucción con código de salida `1` si ocurre `EADDRINUSE`.
18. `server/defaults/dictionaries.json` (**Create — Fase 1; Modify — Fase 2**): UUIDs v4 estáticos; Fase 1 carga `>= 45` entradas/dificultad en `general` y `>= 12` ejemplos en `family` (`movies: []`); Fase 2 agrega `>= 30` títulos/dificultad en `movies`.
19. `server/defaults/settings.json` (**Create — Fase 1**): JSON anidado exacto conforme a `SettingsFile`.
20. `server/defaults/history.json` (**Create — Fase 1**): `{ "schemaVersion": 1, "wordGuess": [] }`.
21. `server/defaults/scores.json` (**Create — Fase 1**): `{ "schemaVersion": 1, "wordGuess": [], "movieGuess": [] }`.
22. `server/defaults/active_state.json` (**Create — Fase 2**): `{ "schemaVersion": 1, "movieGuess": null, "bingo": null }`.

#### C. Frontend (`client/`)

23. `client/package.json` (**Create — Fase 1**): `dependencies`: `react@^18.3.1`, `react-dom@^18.3.1`; `devDependencies`: `vite`, `@vitejs/plugin-react`, `typescript`, `@types/react@^18.3.1`, `@types/react-dom@^18.3.1`, `vitest`; scripts `dev`, `build` (`vite build`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`).
24. `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/src/vite-env.d.ts` (**Create — Fase 1**): Proxy `/api` y `/audio` a `http://127.0.0.1:4027`, `index.html` con `lang="es"` sin enlaces externos, alias `@shared` hacia `../shared/types.ts`.
25. `client/src/config/phases.ts` (**Create — Fase 1; Modify — Fases 2–3**): Única fuente `ENABLED_PHASES` (`{ wordGuess: true, movieGuess: false, bingo: false }` en Fase 1, habilitando en Fases 2 y 3).
26. `client/src/styles/tokens.css` (**Create — Fase 1**): Variables CSS (`--bg: #08090e`, `--surface: #121420`, `--card: #171a29`, `--ink: #fff8e7`, `--gold: #e6be5a`, `--gold-bright: #ffe082`, `--ok: #2ecc71`, `--miss: #e74c3c`, `--safe-pad: 4.5%`), pila de fuentes local (`system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif`), `overscroll-behavior-x: none`, clases CSS de texto autoajustable en 4 tramos (`<= 12`, `13–24`, `25–40`, `> 40` caracteres con `clamp()`), sliders `<input type="range">` estilizados (`2A`) y scroll permitido en listas (equipos, puntajes, diccionarios, cuadrícula de Bingo).
27. `client/src/styles/animations.css` (**Create — Fase 1**): Clases para `1C` (neón + `microShake` en Pasar / elevación en ¡Bien!), `2A` (píldora deslizante), `3C` (destello boleto VIP) y `4B` (rebote elástico `pop-in` + aro dorado).
28. `client/src/api/client.ts` (**Create — Fase 1**): Cliente `fetch` tipado contra `/api/*` con cola de promesas de 4 líneas para `PUT /api/active-state/:game` (sin bloquear UI) y mensajes de error en español con estado HTTP y opción "Reintentar".
29. `client/src/engines/wordDeckEngine.ts` (**Create — Fase 1**): `createWordDeck({ familyItems, generalItems, difficulty, familyRatioPct, historyByItemId })` con Fisher-Yates, acumulador proporcional (`acc += familyRatioPct; acc >= 100`), cascada en 3 niveles (`frescas (family <-> general) -> LRU 24h -> LRU turno`) y bandera `recycled`.
30. `client/src/engines/movieRoundEngine.ts` (**Create — Fase 2**): Lógica pura de rotación round-robin (`E1-I1 -> E2-I1 -> ... -> E1-I2`), selección sin repetir en ronda y respaldo a otras dificultades si se agota la elegida.
31. `client/src/engines/bingoDeckEngine.ts` (**Create — Fase 3**): Lógica pura de barajado `1..maxNumber`, ventana deslizante de próximos 5 números (`getNextFive`) y transición a `FINISHED`.
32. `client/src/engines/audioEngine.ts` (**Create — Fase 1; Modify — Fase 3**): Fase 1: `AudioContext` desbloqueado en el primer clic, tonos Web Audio (cuenta 10 s, acierto/pasar, alarma `0:00`, `playTestSound()`). Fase 3: caché deslizante de 5 `AudioBuffer` decodificados con `decodeAudioData`, `playEpoch` monotónico, campanilla previa de ~250–300 ms para despertar HDMI, reproducción vía `AudioBufferSourceNode` con cota `buffer.duration * 1000 + 500 ms`, doble campana de respaldo ante fallo de MP3, `replayLast()` y `stopImmediate()`.
33. `client/src/hooks/useUnsavedGuard.ts` y `client/src/hooks/useWallClockTimer.ts` (**Create — Fase 1**): `useUnsavedGuard(active)` adjunta confirmación `beforeunload` en partidas activas y `SUMMARY` sin guardar. `useWallClockTimer` calcula tiempo restante contra `performance.now()` cada 100 ms con referencia de guardia asegurando una sola invocación de `onExpire`.
34. `client/src/components/StageShell.tsx`, `FireworksCanvas.tsx`, `SegmentedDifficulty.tsx`, `ConfirmModal.tsx` (**Create — Fase 1**): Marco seguro 4.5% con marca de agua `2027`, barra superior (Inicio, Pantalla completa, accesos a Configuración/Diccionarios ocultos durante juego activo), Canvas `5A` que pausa `requestAnimationFrame` cuando `particles.length === 0`, selector `2A` y modal de confirmación.
35. `client/src/pages/HomePage.tsx` (**Create — Fase 1; Modify — Fases 2–3**): 3 tarjetas principales gobernadas por `ENABLED_PHASES` + enlaces a Configuración y Diccionarios.
36. `client/src/pages/SettingsPage.tsx` (**Create — Fase 1; Modify — Fases 2–3**): Pestañas habilitadas por fase, botón explícito "Guardar cambios" con feedback, botones con `ConfirmModal` ("Limpiar marcadores", "Borrar historial 24 h"), botón "Probar sonido" y tira "Estado del sistema" desde `GET /api/health`.
37. `client/src/pages/DictionariesPage.tsx` (**Create — Fase 1; Modify — Fase 2**): Selector de diccionario (`General`, `Familiar`; agrega `Películas` en Fase 2), caja superior de alta rápida (1 línea o múltiples líneas pegadas) mostrando resumen post-alta (agregados, duplicados, vacíos), conteo por dificultad (alerta `<10` en `general` y `movies`, recordatorio informativo en `family`), y lista existente oculta/difuminada por defecto tras *"Mostrar lista — que nadie mire la pantalla"*, con `ConfirmModal` reforzado al borrar el último elemento de una dificultad.
38. `client/src/pages/WordGuessPage.tsx` (**Create — Fase 1**):
    - `SETUP`: campo de nombre (requerido), selector `2A` de dificultad mostrando duración (`base` o `base + 20 s`), validación de pool no vacío y tabla histórica (fila por turno con fecha/hora).
    - `COUNTDOWN_10S`: encabezado central "Dale vuelta" (10 s) + botón **"¡Empezar ya!"** (con `blur()`).
    - `PLAYING`: tarjeta central con texto escalado CSS + entrada `4B`, barra de progreso y alerta en últimos 10 s, banners laterales `PASAR` (izquierda, insignia `X`) y `¡BIEN!` (derecha, insignia `B`) con animación `1C`; escucha exclusiva en `PLAYING` para `KeyX`/`ArrowLeft` y `KeyB`/`ArrowRight` (ignorando `event.repeat`, modificadores y foco en `<input>`) compartiendo el enfriamiento `settings.wordGuess.debounceMs` con los clics.
    - `SUMMARY`: descarta y oculta la palabra activa al `0:00`, muestra aciertos, aviso si hubo reciclado, controles `+1`/`-1` (piso `0`) y botones "Guardar puntaje" (llama `POST /api/scores/word-guess` y, si `noRepeat24h`, `POST /api/history/word-guess/mark`) o "Descartar".
39. `client/src/pages/MovieGuessPage.tsx` (**Create — Fase 2**): Restauración desde `GET /api/active-state` siempre en `HIDDEN (oculto)` si había turno abierto; setup de 2–10 equipos e intentos; por turno: `TURN_SETUP` (selector `2A`) -> `HIDDEN` -> `REVEALED` (animación `3C` + temporizador en memoria de `swapWindowSec` solo para "Cambiar película") -> `ACTING_HIDDEN` (sin reloj) -> `ANSWER_AWARD` -> `ROUND_COMPLETE`; tabla de equipos con scroll y botón **Editar** (`PUT /api/active-state/movie-guess` con `syncScores: true`).
40. `client/src/pages/BingoPage.tsx` (**Create — Fase 3**): Restauración desde `GET /api/active-state` degradando `RUNNING` a `PAUSED`; setup de `maxNumber` (`10–100`) e `intervalSec` (`1–30 s`); número principal centrado con animación `4B`, franja "Últimos 5 números", controles **Iniciar / Pausar / Reanudar**, **Repetir último audio** (solo en `PAUSED`/`FINISHED`) y **Nuevo juego** (`ConfirmModal`); cuadrícula ordenada `1..maxNumber` con scroll al pausar.
41. `client/src/App.tsx` y `client/src/main.tsx` (**Create — Fase 1; Modify — Fases 2–3**): Navegación por `pushState`/`popstate` con guarda `ENABLED_PHASES` y `ErrorBoundary` en español con botón "Volver al inicio".

#### D. Pruebas automatizadas (`server/tests/` y `client/tests/`)

42. `server/tests/jsonStore.test.ts` (**Create — Fase 1**): Escritura atómica y cola concurrente (incluyendo aislamiento tras error), creación desde `defaults/`, recuperación de JSON corrupto con `.bak`, relleno de pool vacío entre fases, merge de `settings.json`, purga exacta >7 días en `wordGuess` y `movieGuess` cruzando `2026-12-31T23:59 -> 2027-01-01T00:01`.
43. `server/tests/api.test.ts` (**Create — Fase 1; Modify — Fases 2–3**): CRUD de diccionarios (`201`, deduplicación sin acentos, `409` en `PUT`, `404`, `200` en `DELETE`), validación `400` en `PUT /api/settings`, `404` JSON en `/api/inexistente` (sin devolver HTML), `Range` -> `206 Partial Content` en `/audio/bingo/001.mp3` (Fase 3), `GET /api/health` con conteo MP3 >2 KB, historial móvil 24 h, `scores` y sincronización atómica `active-state/movie-guess`.
44. `client/tests/engines.test.ts` (**Create — Fase 1; Modify — Fases 2–3**): Pruebas de lógica pura sin JSDOM: `wordDeckEngine` (proporción `25%/75%`, `0%`, `100%`, cero repeticiones en turno, cascada `frescas -> LRU 24h -> LRU turno`), `movieRoundEngine` (rotación round-robin, cero repeticiones en ronda 3×3 y respaldo al agotar dificultad) y `bingoDeckEngine` (barajado completo sin duplicados, ventana deslizante de 5 números y fin de mazo).

### Verification Plan

- **Checkpoints automatizados por fase**:
  - **Cierre Fase 1**: `npm run typecheck && npm run build && npm test` (pasan `jsonStore.test.ts`, bloque Fase 1 de `api.test.ts` y `wordDeckEngine` en `engines.test.ts`).
  - **Cierre Fase 2**: `npm run typecheck && npm run build && npm test` (incluye `active-state/movie-guess` y `movieRoundEngine`).
  - **Cierre Fase 3**: `npm run generate:bingo-audio` + `npm run typecheck && npm run build && npm test` + verificación `GET /api/health` confirmando `bingoAudio.present === 100`.
- **Verificación manual en hardware real (con Wi-Fi APAGADO)**:
  1. Arrancar con `./scripts/start.sh`, desconectar Wi-Fi en macOS, abrir `http://127.0.0.1:4027` y comprobar cero peticiones fallidas en Red y Consola de DevTools.
  2. Probar en `1280×720` y en el Samsung Freestyle / TV HDMI: validar margen seguro 4.5% (banners `X`/`B` completos), legibilidad de frases largas y números a 3–4 metros con iluminación de sala y botón "Probar sonido".
  3. Recorrer los 4 CUJs completos:
     - **CUJ 1 (Fase 1)**: turno de *Adivina la palabra* en `Fácil` (`80 s`), "¡Empezar ya!", `X`/`B` (manteniendo tecla presionada para confirmar bloqueo de repetición), descarte al `0:00`, ajuste manual de puntaje y fila con fecha/hora en tabla.
     - **CUJ 2 (Fase 2)**: ronda de *Adivina la película* (3 equipos × 3 intentos) cambiando dificultad por turno, cambio dentro del minuto y bloqueo al vencer, edición de marcador y `Cmd+R` restaurando cortina `HIDDEN`.
     - **CUJ 3 (Fase 3)**: partida de *Bingo* (`1–90`), campanilla + voz `DaliaNeural` sin recortes iniciales en HDMI, pausa con cuadrícula ordenada + últimos 5 números, "Repetir último audio" y `Cmd+R` restaurando en `PAUSED`.
     - **CUJ 4 (Administración)**: alta rápida en Diccionarios manteniendo la lista oculta, comprobación de "Estado del sistema", reinicio del servidor verificando persistencia y ejecución de "Limpiar marcadores" y "Borrar historial 24 h".


---

## Anexo de Actualizaciones Post-Aprobación (2026-12-31)

1. **Modos simplificados a 2 niveles y contenido ampliado**:
   - Los 3 niveles originales (`Fácil / Medio / Difícil`) se simplificaron a **`Niño`** (`+20 s` en *Adivina la palabra*) y **`Adulto`** con migración automática en `JsonStore.init()`.
   - Diccionario general ampliado a **500 palabras/frases** (`200 Niño`, `300 Adulto`) y catálogo de películas ampliado a **108 títulos** (`40 Niño`, `68 Adulto`).
   - Cuenta regresiva *"¡Dale vuelta!"* configurable con default `5 s`; en *Adivina la película*, límite de **2 cambios de película por turno** y recordatorio *"Sin emitir palabras ni sonidos"*.
2. **Temporizador por relevos en Adivina la película (`feature/movie-relay-timer`)**:
   - Cada equipo define su cantidad de integrantes (`2` a `20`, default `4`, editable al inicio y durante la ronda).
   - Al entrar a `ACTING_HIDDEN`, corre un temporizador por persona con valores configurables en `settings.movieGuess`:
     - **1.ª persona** (piensa y actúa): `firstActorSec` (default `25 s`).
     - **Personas intermedias** (relevo de mímica): `relayActorSec` (default `15 s`).
     - **Última persona** (adivina): `finalGuessSec` (default `25 s`).
   - Indicador visual **`Van # / #`** con pasos numerados y botón manual **"Siguiente persona"** para avanzar antes si el relevo fue rápido.
   - Melodía de fondo **M1 (Concurso Clásico)** sintetizada en Web Audio con **aceleración progresiva en los últimos 5 s** (126 → 170 BPM) y campana doble al llegar a `0`, con botón de silenciar en pantalla y preferencia `melodyEnabled`.
   - Retrocompatibilidad garantizada con `settings.json` y `active_state.json` existentes en Cloud Storage (`mergeSettingsDefaults` + `sanitizeRestoredMovieState`).
3. **Despliegue en Google Cloud Run y sesión con JWT**:
   - Configuración opcional por variables de entorno (`HOST`, `PORT`, `DATA_DIR`, `ACCESS_USER`, `ACCESS_PASSWORD`, `JWT_SECRET`, `JWT_TTL_HOURS`) sin afectar la operación local (`127.0.0.1:4027`, sin contraseña).
   - Cuando `ACCESS_PASSWORD` está definida, se activa una pantalla de acceso 2027 y sesión basada en **JWT HS256** (sin dependencias externas) con expiración `exp` almacenado en cookie `HttpOnly; SameSite=Lax` (`Secure` en HTTPS), protegiendo `/api/*` y `/audio/*`.
   - Persistencia en Cloud Run mediante volumen Cloud Storage FUSE (`DATA_DIR=/mnt/data`, `--max-instances=1`).
