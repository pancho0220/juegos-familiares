# Juegos de Fin de Año 2027

Aplicación web local **100% offline** pensada para reuniones familiares multigeneracionales (desde niños de 6 años hasta adultos mayores), diseñada para operarse desde macOS hacia un proyector (como Samsung Freestyle) o TV por HDMI.

Incluye tres juegos clásicos adaptados para pantalla grande con tema festivo **Fin de Año 2027** (fondo negro de alto contraste, acentos dorados, marca de agua `2027`, fuegos artificiales en márgenes y margen de seguridad contra *overscan*), diccionarios editables y audio completamente local sin depender de internet durante el evento.

---

## Juegos incluidos

### 1. Adivina la palabra
El participante se coloca de espaldas a la pantalla mientras el resto le da pistas para adivinar tantas palabras o frases como pueda antes de que termine el reloj.

- **Modos de dificultad**: `Niño` (vocabulario infantil + bono automático de `+20 s`) y `Adulto` (dichos mexicanos, cultura general y frases populares).
- **Cuenta regresiva previa**: aviso *"¡Dale vuelta!"* configurable (por defecto `5 s`) con botón **"¡Empezar ya!"** para iniciar de inmediato.
- **Operación por teclado o mouse**:
  - **Fallo / Pasar**: tecla `X` (o `←`) y banner lateral izquierdo.
  - **Acierto**: tecla `B` (o `→`) y banner lateral derecho.
  - Protección antirrebote compartida (`500 ms` por defecto) y atajos aislados al estado activo del turno.
- **Mezcla de diccionarios**: combinación determinista entre palabras **Familiares** y **Generales** (por defecto `25%` / `75%`, configurable).
- **Reglas de no repetición**: cero repeticiones dentro del mismo turno; opción adicional en Configuración para no repetir en las últimas 24 h (desactivada por defecto).
- **Cierre y puntajes**: revisión/ajuste manual del puntaje al terminar el turno y tabla histórica con fecha y hora por turno (purga automática tras 7 días).

### 2. Adivina la película *(teléfono descompuesto con mímica)*
Juego por equipos donde solo el primer integrante ve la película en pantalla y debe actuarla en cadena hasta el último participante, quien intenta adivinarla.

- **Equipos, integrantes y rondas**: de `2` a `10` equipos con nombre y **cantidad de personas por equipo** (`2`–`20`, editable al inicio o durante la ronda), de `1` a `10` intentos por equipo (default `3`) y rotación *round-robin*.
- **Modo por turno**: selección de `Niño` o `Adulto` en cada turno (con ícono de edición rápida por si pasa un niño o un adulto).
- **Cortina antiespoilers**: cada película inicia siempre en estado **OCULTO**, se revela solo al primer jugador con animación dorada y vuelve a ocultarse al comenzar la actuación.
- **Cambio de película**: ventana configurable de `1 min` y límite de **máximo 2 cambios por turno** si el primer participante no conoce la película.
- **Temporizador por relevos + melodía M1 progresiva**:
  - **1.ª persona** (piensa y actúa): `X` segundos (default `25 s`, configurable).
  - **Personas intermedias** (pasan la mímica): `Y` segundos cada una (default `15 s`, configurable).
  - **Última persona** (adivina): `Z` segundos (default `25 s`, configurable).
  - Indicador visual **`Van # / #`** con pasos numerados y botón manual **"Siguiente persona"** para avanzar antes si terminan rápido.
  - Melodía de fondo **M1 (Concurso Clásico)** sintetizada en Web Audio que **acelera progresivamente en los últimos 5 segundos** y suena la campana doble al llegar a `0` (con botón de silenciar en pantalla y opción en Configuración).
- **Reglas y recuperación**: recordatorio visible *"Sin emitir palabras ni sonidos"*, cero repeticiones en toda la ronda, marcador e integrantes editables y recuperación segura tras recarga (`REVEALED → HIDDEN`, reloj en pausa listo para continuar).

### 3. Bingo
Sorteo numérico tradicional proyectado en pantalla con voz en español de México pre-generada.

- **Configuración al iniciar**: rango numérico de `1` hasta `N` (`10`–`100`, por defecto `90`, sin letras `B-I-N-G-O`) e intervalo de pausa entre números (`1`–`15 s`, por defecto `4 s`).
- **Audio local `es-MX-DaliaNeural`**: los 100 números (`001.mp3`–`100.mp3`) vienen pre-generados en el repositorio para funcionar sin conexión.
- **Motor de audio robusto**: `AudioContext` único, precarga deslizante de los próximos 5 números, breve tono de despertar HDMI (~260 ms) para evitar cortes iniciales y temporizador contado **después** de terminar la voz.
- **Controles y verificación**: botones **Iniciar / Pausar / Reanudar**, **Repetir último audio** (en pausa o al terminar), **Nuevo juego** con confirmación, franja de últimos 5 números y cuadrícula ordenada `1..N` para verificar cartones.
- **Persistencia ante recargas**: al recargar la página el tablero se conserva y degrada automáticamente `RUNNING → PAUSED`.

---

## Diccionarios y Configuración

- **Contenido inicial incluido** (adaptado al español de México y apto para toda la familia):
  - **500 palabras/frases generales** (`200 Niño`, `300 Adulto`).
  - **12 entradas familiares** de ejemplo editables.
  - **108 películas** (`40 Niño`, `68 Adulto`).
- **Editor de diccionarios**: permite agregar entradas una por una o en bloque (una por línea), deduplicación insensible a acentos/mayúsculas y **lista oculta por defecto** (*"Mostrar lista"*) para evitar spoilers frente al proyector.
- **Módulo de Configuración**: parámetros separados por juego, bloque de **Estado del sistema** (conteos por diccionario y verificación de `100/100` audios de Bingo), botón **Probar sonido**, y limpieza manual con confirmación para **Limpiar marcadores** y **Borrar historial 24 h**.

---

## Arquitectura y Stack

```text
juegos-familiares/
├── client/                     # React 18 + Vite + TypeScript (SPA 100% offline)
│   └── src/
│       ├── engines/            # Motores: wordDeck, movieRound, bingoDeck y Web Audio
│       ├── pages/              # Inicio, Adivina palabra, Adivina película, Bingo, Diccionarios, Config
│       └── styles/             # Tokens CSS de alto contraste y animaciones
├── server/                     # Node.js + Express 4 + TypeScript ESM
│   ├── assets/audio/bingo/     # 100 MP3s locales (001.mp3–100.mp3, es-MX-DaliaNeural)
│   ├── defaults/               # Semillas de solo lectura para auto-recuperación
│   ├── data/                   # Estado mutable local en JSON (ignorado por git)
│   └── src/                    # API REST CRUD y JsonStore con escritura atómica (.tmp + rename)
├── shared/                     # Contratos TypeScript compartidos (shared/types.ts)
├── scripts/                    # start.sh (caffeinate -di), deploy-cloud-run.sh y generate-bingo-audio.py
├── Dockerfile                  # Imagen multi-stage Node 22 para Cloud Run
├── .env.example                # Plantilla opcional de variables de entorno
└── docs/designs/               # Documento de diseño aprobado (juegos-fin-anio-2027.md)
```

### Decisiones técnicas clave
- **Persistencia atómica**: cinco archivos locales en `server/data/` (`dictionaries.json`, `settings.json`, `history.json`, `scores.json`, `active_state.json`) escritos mediante archivo temporal + `rename` y cola serializada. Si un JSON se daña, se respalda como `.bak` y se restaura automáticamente desde `server/defaults/`.
- **Cero dependencias externas en tiempo de ejecución**: sin CDNs, fuentes externas ni peticiones a internet durante el evento.
- **Audio sintetizado en Web Audio**: cuenta regresiva, campana doble de fin de tiempo, tono suave de fallo y micro-clic discreto de interfaz sin archivos externos.

---

## Requisitos

- **Node.js** `>= 20` y **npm** `>= 10`.
- *(Opcional)* **Python 3.10+** únicamente si deseas regenerar los audios MP3 del Bingo (ya vienen incluidos en `server/assets/audio/bingo/`).

## Instalación y ejecución

```bash
npm install
npm run build
npm start
```

Abre `http://127.0.0.1:4027` en tu navegador.

### Modo desarrollo

```bash
npm run dev
```

### Pruebas y verificación

```bash
npm run typecheck
npm test
npm run build
```

### Regenerar audios del Bingo *(opcional — requiere internet solo al generar)*

Los 100 archivos MP3 ya están incluidos en el repositorio. Si quieres regenerarlos con `edge-tts`:

```bash
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
npm run generate:bingo-audio
```

---

## Variables de entorno (opcionales)

En local **no hace falta crear ningún archivo `.env`**: el servidor arranca automáticamente en `127.0.0.1:4027`, guarda datos en `server/data/` y no pide contraseña.

Si necesitas personalizarlo (en local copiando `.env.example` a `.env`, o en Cloud Run mediante variables de entorno):

| Variable | Default local | Uso |
|---|---|---|
| `HOST` | `127.0.0.1` | Interfaz de red (`0.0.0.0` en Docker / Cloud Run). |
| `PORT` | `4027` | Puerto HTTP (Cloud Run inyecta `8080` automáticamente). |
| `DATA_DIR` | `server/data` | Carpeta donde se guardan los JSON mutables (p. ej. `/mnt/data` con bucket GCS). |
| `ACCESS_USER` | `familia` | Usuario para el inicio de sesión. |
| `ACCESS_PASSWORD` | *(vacío)* | Si se define, muestra la pantalla de acceso 2027 y protege la API y audios con sesión **JWT** en cookie `HttpOnly; SameSite=Lax`. Si está vacío, queda desactivado (modo local). |
| `JWT_SECRET` | *(derivado)* | Semilla secreta para firmar los tokens JWT (`HS256`). Recomendado configurarla explícitamente en Cloud Run. |
| `JWT_TTL_HOURS` | `168` | Vigencia del token JWT en horas (default `168` = 7 días). |

---

## Despliegue en Google Cloud Run

### 1. Autenticación y proyecto (una sola vez)

Abre una nueva terminal (para cargar `gcloud` en el `PATH`) y ejecuta:

```bash
gcloud auth login
gcloud config set project TU_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com storage.googleapis.com
```

### 2. *(Opcional recomendado)* Crear bucket para persistir diccionarios y puntajes

Sin bucket, el disco de Cloud Run es efímero (al dormirse la instancia vuelve a los `defaults/`). Para conservar palabras familiares y marcadores entre reinicios:

```bash
gcloud storage buckets create gs://juegos-familiares-data-TU_PROYECTO --location=us-central1
```

### 3. Desplegar con el script incluido

Con sesión JWT y persistencia en bucket:

```bash
ACCESS_USER=familia \
ACCESS_PASSWORD="TU_CLAVE_FAMILIAR" \
JWT_SECRET="$(openssl rand -hex 32)" \
GCS_BUCKET="juegos-familiares-data-TU_PROYECTO" \
./scripts/deploy-cloud-run.sh
```

*(Si omites `GCS_BUCKET`, despliega con disco efímero; si omites `ACCESS_PASSWORD`, despliega sin contraseña. El script siempre fija `--max-instances=1` para evitar escrituras simultáneas sobre los JSON.)*

---

## Lista de verificación previa al evento (macOS)

1. Activa el modo **No molestar** (Focus) en macOS para evitar notificaciones en la proyección.
2. Conecta la Mac al proyector Samsung Freestyle o TV por HDMI en modo espejo.
3. Ejecuta `npm start` (envuelve el servidor con `caffeinate -di` para evitar suspensión de pantalla).
4. Abre `http://127.0.0.1:4027` y entra en **Pantalla completa**.
5. Entra a **Configuración**, confirma `Audios Bingo (DaliaNeural): 100/100` y pulsa **Probar sonido** para calibrar el volumen.
6. Si realizaste pruebas previas, usa **Limpiar marcadores** y **Borrar historial 24 h** en Configuración.
7. Apaga el Wi-Fi y realiza una prueba rápida de cada juego para confirmar operación 100% offline.
