# Proposal

## Why

Movio parte de un repositorio documental. La primera tarea del plan necesita una base reproducible para que el equipo pueda iniciar el proyecto, comprobar su calidad y validar el empaquetado antes de construir las funcionalidades del MVP.

## What Changes

- Preparar la API FastAPI y la web React con Vite, con estructura por funcionalidades, versiones y dependencias reproducibles y comandos de desarrollo documentados.
- Levantar PostgreSQL local y establecer el punto de partida de Alembic para que una base vacía pueda quedar en la revisión inicial.
- Incorporar las comprobaciones acordadas para Python y TypeScript, incluida la integración de Ultracite con Oxlint, Oxfmt y VS Code.
- Configurar CI para comprobar ambas aplicaciones y probar una imagen Docker que sirva la página inicial y la API bajo un único origen.

## Capabilities

### New Capabilities

- `application-runtime` — Servir la página base de Movio y ofrecer una comprobación HTTP de la API accesible desde el mismo origen que la web.

### Modified Capabilities

## Impact

- La implementación afectará `apps/api/`, `apps/web/`, `tests/e2e/`, la configuración compartida de Docker y CI y las instrucciones de arranque del README.
- Las siguientes tareas del plan entregarán identidad, correo, tablero y gestión de tareas. La publicación en Render corresponde a la fase de despliegue.
- La referencia de alcance es la tarea 1 del plan. [PRD](../../../../PRD.md) · [Plan](../../../../docs/IMPLEMENTATION_PLAN.md) · [Arquitectura](../../../../docs/ARCHITECTURE.md) · [AGENTS.md](../../../../AGENTS.md) · [README](../../../../README.md)
