# Bible Melody

App web gratuita y de código abierto para aprender inglés (A1→B1) escuchando la Biblia y canciones de adoración
en inglés, con texto sincronizado en inglés y español, y repaso espaciado por frases con
desvanecimiento progresivo de apoyos (audio+EN+ES → audio+EN → solo audio).

Este repositorio se construye con **Agent-Driven Development (ADD)** usando Claude Code.

**Stack:** una sola app en Next.js (frontend y backend) + MongoDB Atlas (clúster gratuito). Ver `docs/adr/0008-nextjs-fullstack-mongodb.md`.

## Usar la app en tu computador

Necesitas Node 24 (`.nvmrc`) y pnpm. La app solo acepta conexiones de tu propio equipo.

```powershell
nvm use 24.24.0
corepack enable pnpm
pnpm install
Copy-Item .env.example .env.local   # solo la primera vez, si no existe
```

Deja la base de datos abierta en una terminal (los datos quedan en `.data/`):

```powershell
pnpm db:local
```

Y la app en otra; después abre http://localhost:3000:

```powershell
pnpm build
pnpm start
```

### Publicar el contenido

Los textos, audios y traducciones no están en el repositorio. Capítulos disponibles: `JHN.1` a `JHN.21` (el Evangelio completo).

Un libro entero, o parte de él, con un solo comando:

```powershell
pnpm content book MRK          # todo Marcos
pnpm content book PSA 1-10     # Salmos 1 a 10
```

Hace todos los pasos de cada capítulo, salta los que ya están hechos y no publica un capítulo con
problemas. Al final escribe en `scripts/content/data/reports/MRK.md` qué conviene revisar y cuánto
costó traducir. Los libros usan los códigos de tres letras (`GEN`, `PSA`, `MAT`, `1CO`…).

La traducción usa la API de Claude (`claude-opus-5-5`) y se paga por uso. Necesita
`ANTHROPIC_API_KEY` en `.env.local`. Una traducción que sigue sin pasar las reglas tras un segundo
intento queda fuera y se informa, para traducirla a mano.

Los pasos sueltos de un capítulo:

```powershell
pnpm content ingest-text JHN.1    # texto BSB, dominio público
pnpm content ingest-audio JHN.1   # grabación BSB, dominio público
pnpm content align JHN.1          # sincroniza en tu equipo; tarda unos minutos
pnpm content translate JHN.1      # API de Claude; no reemplaza una traducción existente
pnpm content check JHN.1          # valida traducción y tiempos
pnpm content publish JHN.1
```

### Una canción

Necesitas el enlace de YouTube y el número de la letra sincronizada en LRCLIB (lrclib.net).
Las letras tienen derechos de autor: se guardan solo en `scripts/content/data/songs/` (ignorado por git)
y en tu base de datos privada.

```bash
pnpm content song-ingest "https://www.youtube.com/watch?v=30M5uTsY04k" 33264183
pnpm content song-translate 30M5uTsY04k   # API de Claude
pnpm content song-check 30M5uTsY04k
pnpm content song-publish 30M5uTsY04k
```

Abre la app como `http://localhost:3000`: YouTube no reproduce videos insertados en páginas
abiertas como `http://127.0.0.1`.

### Comprobar cambios

`pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm e2e` (la primera vez: `pnpm exec playwright install chromium`)

## Cómo arrancar el ecosistema

1. Instala Claude Code y ábrelo en la raíz del repo (`claude`). Leerá `CLAUDE.md` automáticamente.
2. Instala las skills oficiales de YouVersion Platform (verifica el comando actual en
   https://platform.youversion.com antes de ejecutarlo; el paquete publicado es `youversion/platform-skills`):
   ```bash
   npx skills add youversion/platform-skills --agent claude-code   # requiere Node 22.20+
   ```
3. Crea cuentas/llaves (no se suben al repo; van en `.env.local`):
   - `YOUVERSION_APP_KEY` — https://platform.youversion.com
   - `BIBLE_BRAIN_API_KEY` — https://www.faithcomesbyhearing.com/bible-brain (si se usa como fuente de audio)
   - `ANTHROPIC_API_KEY` (traducción con LLM) y/u opcional `DEEPL_API_KEY`
   - `MONGODB_URI` y `MONGODB_DB` — clúster gratuito de MongoDB Atlas
4. Ejecuta la primera historia, que es un *spike* de validación de fuentes:
   ```
   /plan-story S-000
   ```

## Flujo de trabajo diario

| Comando | Qué hace | Tu aprobación |
|---|---|---|
| `/new-story <idea>` | El product-owner y el learning-designer redactan la historia con criterios de aceptación | Gate 1 |
| `/plan-story S-XXX` | El arquitecto hace el plan técnico, ADRs y revisión de licencias | Gate 2 |
| `/implement-story S-XXX` | QA escribe pruebas primero; los devs implementan | — |
| `/review-story S-XXX` | Revisión de código, QA y licencias | Gate 3 (merge del PR) |
| `/close-story S-XXX` | Cierra la historia y actualiza el backlog | — |
| `/adr <tema>` | Propone una decisión de arquitectura | Aceptar/rechazar |

al inicio mientras se sacan del backlog se puede utilizar el siguiente comando:
**/new-story Desarrolla la semilla S-001 del backlog (conserva el ID S-001)**

## Mapa de documentación

- `CLAUDE.md` — constitución del proyecto (reglas para todos los agentes)
- `docs/vision.md` — visión y alcance
- `docs/learning-method.md` — metodología de aprendizaje y escalera de 3 etapas
- `docs/architecture.md` — arquitectura y modelo de datos
- `docs/workflow-add.md` — cómo funciona ADD aquí
- `docs/adr/` — decisiones de arquitectura
- `docs/stories/` — backlog e historias
- `.claude/agents/` — agentes especializados
- `.claude/skills/` — conocimiento reutilizable
- `.claude/commands/` — comandos del flujo

> Nota sobre idioma: las instrucciones de agentes y la documentación técnica están en inglés
> porque los modelos siguen instrucciones técnicas con más precisión en ese idioma y porque el
> código estará en inglés. La interfaz para el estudiante estará en español.
