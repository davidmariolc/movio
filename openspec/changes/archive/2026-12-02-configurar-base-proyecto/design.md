# Design

## Context

El repositorio contiene el PRD, las decisiones de arquitectura y el plan incremental. La tarea 1 fija la estructura por funcionalidades, las comprobaciones de calidad y el despliegue bajo un solo origen. El [contrato de ejecución HTTP](specs/application-runtime/spec.md) describe lo que se comprobará en la primera imagen.

## Goals / Non-Goals

**Objetivos.** Proporcionar un arranque local reproducible, una migración inicial verificable, comprobaciones automatizadas y una imagen ejecutable para validar el contrato HTTP.

**Fuera del alcance.** Cuentas, sesiones, correo, tablero, tareas, datos de ejemplo e infraestructura remota. Las entidades de producto y las dependencias de sus funcionalidades se incorporarán cuando las tareas correspondientes las usen.

## Decisions

### Organización y herramientas

- API en `apps/api/` con Python 3.13, uv y `uv.lock`, FastAPI, Pydantic Settings, SQLAlchemy 2.0 síncrono, psycopg 3 y Alembic. Configurar Ruff, Pyright, Pytest y HTTPX. Las funcionalidades crecerán en `apps/api/app/features/` y las pruebas de integración en `apps/api/tests/`.
- Web en `apps/web/` con Vite, React y TypeScript estricto. Las funcionalidades crecerán en `apps/web/src/features/`, con las pruebas unitarias y de componentes junto a su código. Configurar Vitest y React Testing Library. Usar Node 24 desde 24.15 y fijar la misma versión exacta para el desarrollo, CI y la etapa de compilación de Docker.
- Usar un workspace pnpm con `apps/web` y `tests/e2e`, un `pnpm-lock.yaml` en la raíz y una versión fijada de pnpm. Así Playwright puede vivir en `tests/e2e/` y declarar su dependencia en ese paquete sin un segundo lockfile. Python mantiene su proyecto uv propio. [Uso reproducible de uv](https://docs.astral.sh/uv/concepts/projects/sync/)

### Desarrollo local y migraciones

- Ejecutar Vite en el puerto `5173` y la API en `8000` en el equipo anfitrión. Vite redirigirá `/api` a la API. Docker Compose levantará PostgreSQL 17 como servicio `db`, con volumen local y comprobación de disponibilidad. Mantener la misma versión mayor en el servicio PostgreSQL de CI. Ejecutar ambas aplicaciones en el anfitrión simplifica la recarga y la depuración. Contenerizar también las aplicaciones haría más uniforme el entorno a cambio de gestionar montajes y recarga dentro de Docker. [Versiones de PostgreSQL disponibles en Render](https://render.com/docs/postgresql-creating-connecting)
- Documentar `DATABASE_URL` en `.env.example` con valores de desarrollo. Pydantic Settings leerá el `.env` local de la raíz y las variables de entorno tendrán precedencia. Mantener `.env` fuera de Git y del contexto de Docker. Alembic usará la misma configuración y exigirá una URL válida antes de conectar. El endpoint de disponibilidad comprueba el proceso HTTP y la migración comprueba PostgreSQL por separado.
- Mantener la carpeta de migraciones en `apps/api/` con una revisión inicial sin tablas de negocio. `uv run --locked alembic upgrade head`, ejecutado desde `apps/api`, registrará la revisión en una base vacía y se podrá repetir. La revisión inicial permite comprobar que la conexión, los permisos y el historial funcionan antes de crear las tablas de la primera funcionalidad. [Tutorial de Alembic](https://alembic.sqlalchemy.org/en/latest/tutorial.html)

### Calidad del frontend

- Usar `apps/web/oxlint.config.ts` con los presets `ultracite/oxlint/core` y `ultracite/oxlint/react` y `apps/web/oxfmt.config.ts` con `ultracite/oxfmt`. Usar un archivo por motor, mantener `strict: true` en las configuraciones efectivas de TypeScript y retirar las configuraciones separadas de ESLint o Prettier que traiga la plantilla. El lint tipado opcional de Oxlint se deja para una decisión posterior. [Arquitectura aprobada](../../../../docs/ARCHITECTURE.md#calidad-del-frontend)
- Exponer `check`, `fix` y `typecheck`, con `ultracite check`, `ultracite fix` y `tsc -b`, respectivamente. VS Code, abierto en `apps/web`, recomendará `oxc.oxc-vscode` y utilizará Oxfmt al guardar TS/TSX y `source.fixAll.oxc: "explicit"`. Mantener una sola configuración para que el editor y CI coincidan. Reservar `fix` para el trabajo local. [Reglas para Codex](../../../../AGENTS.md#ultracite-en-el-frontend)

### Imagen y CI

- Construir una imagen multietapa desde la raíz. La etapa Node compila Vite y la etapa Python instala las dependencias de ejecución y copia los recursos compilados. FastAPI servirá `/` y los recursos estáticos compilados, y reservará `/api/v1` para respuestas de API. El proceso escuchará en `0.0.0.0` y usará `PORT`, con `8000` como valor local por defecto. La imagen única conserva el origen aprobado y evita un servicio web adicional. [Recursos estáticos en FastAPI](https://fastapi.tiangolo.com/tutorial/static-files/)
- Usar GitHub Actions como opción base de CI. Configurar checks en pull requests y pushes a `main`, prevista como rama vinculada a Render. La API instalará con `uv sync --locked` y ejecutará Ruff, Pyright, Pytest y la prueba de migración contra PostgreSQL. La web instalará con `pnpm install --frozen-lockfile` y ejecutará `check`, `typecheck`, pruebas y compilación. Un job construirá la imagen y ejecutará la prueba Playwright de arranque y el contrato HTTP. Separar los checks de ambas aplicaciones facilita localizar fallos. La conexión del servicio de Render y la condición **After CI Checks Pass** se aplicarán en la tarea de publicación. [Integración de Render con CI](https://render.com/docs/deploys#integrating-with-ci)

## Risks / Trade-offs

- Fallback de la web captura rutas de API → Registrar `/` y los recursos estáticos de forma que una ruta API desconocida conserve el `404` JSON. Probar ambos resultados en la imagen construida.
- Diferencias entre el editor y CI → Usar las dependencias locales fijadas y comprobar que guardar un TSX y ejecutar `fix` producen el mismo resultado.
- La instalación local funciona con dependencias distintas → Usar los lockfiles en las instrucciones locales, CI y las etapas de compilación. Verificar desde una copia limpia y una base desechable.
- La comprobación del proceso se toma como estado de PostgreSQL → Documentar su alcance HTTP y verificar la base de datos ejecutando la migración en CI.

## Migration Plan

Validar primero en un servicio local y en CI. Aplicar la revisión inicial a una base PostgreSQL vacía de prueba y comprobar `alembic current` y la repetición de `upgrade head`. La comprobación de reversión con `downgrade base` se limita a una base desechable. La imagen se ejecuta localmente antes de su futura publicación en Render.
