# Bible English (nombre provisional)

App web personal para aprender inglés (A1→B1) escuchando la Biblia y canciones de adoración
en inglés, con texto sincronizado en inglés y español, y repaso espaciado por frases con
desvanecimiento progresivo de apoyos (audio+EN+ES → audio+EN → solo audio).

Este repositorio se construye con **Agent-Driven Development (ADD)** usando Claude Code.

**Stack:** una sola app en Next.js (frontend y backend) + MongoDB Atlas (clúster gratuito). Ver `docs/adr/0008-nextjs-fullstack-mongodb.md`.

## Cómo arrancar el ecosistema

1. Instala Claude Code y ábrelo en la raíz del repo (`claude`). Leerá `CLAUDE.md` automáticamente.
2. Instala las skills oficiales de YouVersion Platform (verifica el comando actual en
   https://platform.youversion.com antes de ejecutarlo; el paquete publicado es `youversion/platform-skills`):
   ```bash
   npx skills add youversion/platform-skills --agent claude-code
   ```
3. Crea cuentas/llaves (no se suben al repo; van en `.env`):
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


This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
