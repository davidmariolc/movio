# Tasks

## 1. Entornos y dependencias

- [x] 1.1 Inicializar el proyecto uv en `apps/api/`, con Python 3.13, los grupos de dependencias del [diseño](design.md) y `uv.lock`. Verificar que `uv sync --locked` funciona desde `apps/api/` y que el punto de entrada y las pruebas respetan la estructura por funcionalidades.
- [x] 1.2 Inicializar el workspace pnpm en la raíz con `apps/web` y `tests/e2e`, fijar Node y pnpm, crear la base React con Vite y generar el lockfile. Verificar `pnpm install --frozen-lockfile` desde `apps/web` y la compilación con la estructura por funcionalidades prevista.

## 2. API, PostgreSQL y migración inicial

- [x] 2.1 Crear el punto de entrada FastAPI y `GET /api/v1/health`. Añadir pruebas Pytest con HTTPX que comprueben `200` con `{"status":"ok"}` y `404` JSON para una ruta API desconocida. Verificar Ruff, formato de Ruff, Pyright y Pytest desde `apps/api/`.
- [x] 2.2 Configurar PostgreSQL 17 en Docker Compose y la carga de `DATABASE_URL` con Pydantic Settings. Documentar `.env.example` y el arranque de `db` en el README. Comprobar que `db` queda disponible, que las variables del proceso tienen precedencia y que `.env` queda excluido de Git y del contexto Docker.
- [x] 2.3 Configurar Alembic y la revisión inicial. Añadir la comprobación de integración y documentar los comandos en el README. Verificar en una base vacía y desechable `upgrade head`, `current`, repetición de `upgrade head` y `downgrade base`, y comprobar que la revisión se limita al historial de migraciones.

## 3. Web y calidad de código

- [x] 3.1 Crear la página inicial de Movio en español y configurar el proxy `/api` de Vite. Añadir una prueba de componente con Vitest y React Testing Library. Documentar el arranque de Vite y FastAPI en el README y verificar que la página abre y la API responde a través del origen de Vite.
- [x] 3.2 Configurar Ultracite para React con Oxlint y Oxfmt, `strict: true` y los scripts `check`, `fix` y `typecheck`. Documentar los tres comandos y verificar en archivos temporales que lint y formato incorrectos hacen fallar `check`, que `fix` aplica una corrección segura y que un error de tipos hace fallar `typecheck`.
- [x] 3.3 Preparar los ajustes y la recomendación de Oxc en VS Code según la arquitectura. Comprobar que guardar un TSX en `apps/web` coincide con el resultado de `fix` y retirar los archivos temporales de la verificación.

## 4. Imagen y CI

- [x] 4.1 Crear el Dockerfile multietapa y documentar cómo construir y ejecutar la imagen. Verificar que escucha en el `PORT` configurado y sirve `/`, los recursos de Vite y `/api/v1/health` desde un solo origen.
- [x] 4.2 Añadir la prueba de arranque Playwright en `tests/e2e/` y ejecutarla contra el contenedor. Verificar los tres escenarios del [contrato HTTP](specs/application-runtime/spec.md), incluida la respuesta JSON de una ruta API desconocida y la carga del encabezado «Movio» en el navegador.
- [x] 4.3 Configurar CI en pull requests y pushes a `main` con instalación bloqueada, comprobaciones de API y web, migración sobre PostgreSQL 17 y prueba de la imagen. Verificar la estructura del workflow y la ejecución de sus comandos. Registrar el resultado remoto cuando el repositorio esté conectado a GitHub.

## 5. Verificación de conjunto

- [x] 5.1 Reproducir el recorrido desde una copia limpia aplicando las instrucciones del README. Guardar evidencia del arranque local, migración, comprobaciones de calidad y prueba de la imagen, con el resultado de cada verificación pendiente o ejecutada.

## Evidencia de verificación

- Copia limpia. Las dependencias se instalaron con los lockfiles, PostgreSQL 17 alcanzó el estado saludable y `alembic current` devolvió `20261201_01 (head)`.
- API. Ruff, formato y Pyright pasaron. Pytest pasó 5 pruebas, incluida la repetición y reversión de la migración en un esquema aislado.
- Web. Pasaron Ultracite, TypeScript, la prueba de componente y la compilación. Las pruebas negativas detectaron infracciones de lint, formato y tipos. Guardar un TSX en VS Code produjo el mismo resultado que `ultracite fix`.
- Integración. Chromium abrió la página a través de Vite y recibió `{"status":"ok"}` desde el proxy. Playwright pasó los 3 escenarios contra la imagen Docker con `PORT=8080`.
- CI. `actionlint` pasó y se ejecutaron localmente las comprobaciones del workflow. La ejecución remota queda pendiente de conectar el repositorio a GitHub.
