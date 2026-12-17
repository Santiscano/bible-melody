# ADR-0002: Tech stack — Next.js web + Python (FastAPI) API and content pipeline

- **Status:** Superseded by ADR-0008
- **Date:** 2026-12-16
- **Deciders:** Owner

## Context
Owner wants a Next.js web app; is fluent in Python, TypeScript and Java and prefers Python for the backend.
The hardest technical work (forced audio alignment, batch translation, FSRS) has the best tooling in Python.

## Options considered
- **A — Next.js full-stack only (route handlers + TS).** One language; weak audio-alignment ecosystem.
- **B — Next.js + Python FastAPI + Python pipeline.** Two runtimes; best ecosystem for alignment/ML; owner preference.
- **C — Next.js + Java Spring.** Strong backend; poor fit for alignment/ML tasks.

## Decision
Option B.
- Web: Next.js (App Router), TypeScript strict, Tailwind, pnpm, Vitest, Playwright.
- API: Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, uv, ruff, mypy, pytest.
- Pipeline: Python package in the same monorepo sharing models with the API.
- DB: PostgreSQL (SQLite allowed locally).
- API contract: FastAPI OpenAPI → generated TS client (`packages/api-client`).

## Consequences
- Contract-first between web and API; changes to the schema regenerate the client in the same PR.
- Two toolchains in CI.

## Verification
S-001 scaffold runs both apps locally with one command and CI green.
