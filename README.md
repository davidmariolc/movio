# Movio

Movio es un proyecto educativo para practicar el ciclo completo de desarrollo de software asistido por IA. El producto será una aplicación web responsive en español para organizar tareas personales en un tablero Kanban privado.

Cada cuenta verificada tendrá un tablero con tres columnas: **Pendiente**, **En progreso** y **Finalizada**. El MVP incluirá registro y recuperación de contraseña, creación, consulta, edición y eliminación de tareas, cambio de estado y reordenamiento persistente. El tablero se podrá usar en escritorio y móvil, con controles accesibles mediante teclado.

## Estado del proyecto

La base técnica incluye la API, la página inicial, PostgreSQL local, las comprobaciones de código y una imagen Docker. Los flujos de cuenta y tablero se desarrollarán en los siguientes incrementos del plan.

## Stack previsto

- **Backend.** Python, FastAPI, PostgreSQL y SQLAlchemy 2.0. uv para dependencias, Ruff y Pyright para calidad, y Pytest con HTTPX para pruebas.
- **Frontend.** React, TypeScript en modo estricto y Vite. pnpm para dependencias, [Ultracite con Oxlint y Oxfmt](docs/ARCHITECTURE.md#calidad-del-frontend) para lint y formato, Tailwind CSS y shadcn/ui para la interfaz, y Vitest, React Testing Library y Playwright para pruebas.

## Desarrollo local

Requisitos. Python 3.13, uv, Node 24.15.0, pnpm 12.21.0 y Docker con Compose. Desde la raíz:

```sh
test -f .env || cp .env.example .env
docker compose up -d --wait db
(cd apps/api && uv sync --locked && uv run --locked alembic upgrade head)
pnpm -C apps/web install --frozen-lockfile
```

Docker Compose lee `POSTGRES_DB`, `POSTGRES_USER` y `POSTGRES_PASSWORD` desde `.env`. Usa los valores correspondientes en `DATABASE_URL` para conectar la API y Alembic. Si el puerto 5432 está ocupado, define `MOVIO_POSTGRES_PORT` y usa el mismo puerto en `DATABASE_URL`. La revisión inicial se comprueba con `cd apps/api && uv run --locked alembic current`.

Abre dos terminales en la raíz y ejecuta un comando en cada una:

```sh
(cd apps/api && uv run --locked uvicorn app.main:app --reload --port 8000)
pnpm -C apps/web run dev
```

La web estará en `http://localhost:5173`. Su proxy redirige `/api` a FastAPI. `GET /api/v1/health` confirma que la API responde por HTTP. Para comprobar PostgreSQL, ejecuta las migraciones o la prueba de integración.

## Verificaciones

Desde `apps/api`, ejecuta las comprobaciones de Python. `TEST_DATABASE_URL` habilita la prueba de migración, que crea y elimina un esquema aislado en la base de pruebas.

```sh
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pyright
TEST_DATABASE_URL=postgresql://movio:movio_local@127.0.0.1:5432/movio uv run --locked pytest
```

Desde la raíz, ejecuta `pnpm -C apps/web run check`, `pnpm -C apps/web run typecheck`, `pnpm -C apps/web run test` y `pnpm -C apps/web run build`. Usa `pnpm -C apps/web run fix` para aplicar correcciones seguras. En VS Code, abre `apps/web` y activa la extensión recomendada de Oxc para aplicar los mismos presets al guardar.

### Imagen Docker

Desde la raíz, construye y ejecuta la imagen. En este ejemplo, FastAPI sirve la web y la API en el puerto publicado `18000`.

```sh
docker build --tag movio:local .
docker run --rm --env PORT=8080 --publish 127.0.0.1:18000:8080 movio:local
```

Con el contenedor activo, ejecuta la comprobación desde otra terminal.

```sh
pnpm -C tests/e2e exec playwright install chromium
MOVIO_BASE_URL=http://127.0.0.1:18000 pnpm -C tests/e2e run test
```

## Documentación

| Documento | Contenido |
|---|---|
| [PRD](PRD.md) | Alcance, reglas de negocio, requisitos y escenarios de aceptación del MVP. |
| [Arquitectura técnica](docs/ARCHITECTURE.md) | Stack, estructura, modelo de datos y contratos entre la web, la API y la persistencia. |
| [Plan de implementación](docs/IMPLEMENTATION_PLAN.md) | Secuencia de tareas, criterios de aceptación, estrategia de pruebas y publicación. |
| [Guía para Codex](AGENTS.md) | Convenciones de desarrollo, restricciones y reglas de verificación. |
