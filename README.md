# Movio

Movio es un proyecto educativo para practicar el ciclo completo de desarrollo de software asistido por IA. El producto será una aplicación web responsive en español para organizar tareas personales en un tablero Kanban privado.

Cada cuenta verificada tendrá un tablero con tres columnas: **Pendiente**, **En progreso** y **Finalizada**. El MVP incluirá registro y recuperación de contraseña, creación, consulta, edición y eliminación de tareas, cambio de estado y reordenamiento persistente. El tablero se podrá usar en escritorio y móvil, con controles accesibles mediante teclado.

## Estado del proyecto

La aplicación incluye registro, verificación y reenvío de correo, inicio y cierre de sesión, recuperación de contraseña y una entrada privada al tablero. La gestión de tareas corresponde al siguiente incremento del plan.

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

### Probar el registro con Mailpit

Desde la raíz, copia a tu `.env` el bloque de registro de `.env.example` si ya tenías un archivo local. Genera una clave una sola vez después de sincronizar las dependencias de la API. El comando escribe la variable en el archivo local.

```sh
if ! grep -q '^EMAIL_QUEUE_KEY=' .env; then
  (cd apps/api && uv run --locked python -c 'from cryptography.fernet import Fernet; print("\nEMAIL_QUEUE_KEY=" + Fernet.generate_key().decode())') >> .env
fi
docker compose --profile mail up -d --wait db mailpit
```

Reinicia la API para cargar las variables. Abre `http://localhost:5173/registro` y usa una dirección sintética como `cuenta@example.com`. Abre la bandeja en `http://127.0.0.1:8025`, sigue el enlace recibido y pulsa **Verificar correo**. Después puedes iniciar sesión y abrir `/tablero`. Conserva la clave de cifrado mientras haya correos pendientes en la cola.

Para probar la recuperación, selecciona **Olvidé mi contraseña** en el inicio de sesión e introduce el correo de la cuenta de prueba. Abre el enlace recibido en Mailpit antes de que pasen 30 minutos, guarda una contraseña nueva y vuelve a iniciar sesión. Las sesiones anteriores pierden el acceso tras el cambio.

Para habilitar el transporte de producción, configura `APP_ORIGIN` con el origen HTTPS exacto y sin barra final, `MAIL_TRANSPORT=resend`, `MAIL_FROM` con una dirección de un dominio verificado, y los secretos `RESEND_API_KEY` y `EMAIL_QUEUE_KEY` en el servicio. Desactiva el seguimiento de clics en Resend y aplica las migraciones antes de habilitar el registro.

## Verificaciones

Desde `apps/api`, ejecuta las comprobaciones de Python. `TEST_DATABASE_URL` habilita las pruebas de migración y acceso, que crean y eliminan esquemas aislados en la base de pruebas.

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

Para incluir el recorrido de cuenta en Playwright, ejecuta la imagen con las variables de registro y con acceso a PostgreSQL y Mailpit, aplica la migración y define `MOVIO_MAILPIT_URL` con la URL de la bandeja. CI configura los dos servicios con datos efímeros y ejecuta ese recorrido con Chromium.

## Documentación

| Documento | Contenido |
|---|---|
| [PRD](PRD.md) | Alcance, reglas de negocio, requisitos y escenarios de aceptación del MVP. |
| [Arquitectura técnica](docs/ARCHITECTURE.md) | Stack, estructura, modelo de datos y contratos entre la web, la API y la persistencia. |
| [Plan de implementación](docs/IMPLEMENTATION_PLAN.md) | Secuencia de tareas, criterios de aceptación, estrategia de pruebas y publicación. |
| [Guía para Codex](AGENTS.md) | Convenciones de desarrollo, restricciones y reglas de verificación. |
