# Arquitectura técnica de Movio

Movio es una aplicación web responsive en español para gestionar tareas personales en un tablero Kanban privado. Cada cuenta verificada tiene un tablero con tres columnas fijas, en este orden: **Pendiente**, **En progreso** y **Finalizada**. El primer despliegue admitirá registro público.

El [PRD](../PRD.md) define los requisitos y criterios de aceptación. Este documento recoge las decisiones técnicas aprobadas y desarrolla el diseño de referencia del [plan de implementación](IMPLEMENTATION_PLAN.md).

## Stack tecnológico

### Backend

| Área | Herramientas |
|---|---|
| Lenguaje y framework | Python 3.13 y FastAPI. API REST bajo `/api/v1` con OpenAPI generado por FastAPI. |
| Dependencias y calidad | uv para gestionar paquetes, Ruff para lint y formato, y Pyright para comprobar tipos. |
| Validación y configuración | Pydantic v2 para validar datos y Pydantic Settings para cargar la configuración desde variables de entorno y `.env` en desarrollo local. |
| Persistencia | PostgreSQL con psycopg 3 y SQLAlchemy 2.0 síncrono. Alembic para las migraciones. |
| Identidad | FastAPI y PostgreSQL gestionarán cuentas y sesiones. `pwdlib` con Argon2id protegerá las contraseñas. |
| Pruebas | Pytest para pruebas unitarias y de integración. HTTPX para probar la API. |
| Contenedores | Docker para empaquetar el servicio. |

### Frontend

| Área | Herramientas |
|---|---|
| Lenguaje y framework | TypeScript en modo estricto y React. |
| Compilación y dependencias | Vite para desarrollo y compilación, y pnpm para gestionar paquetes. |
| Calidad | Ultracite con Oxlint para lint y Oxfmt para formato. El compilador de TypeScript comprueba los tipos en modo estricto. |
| Interfaz | Tailwind CSS para estilos, shadcn/ui para componentes, Lucide React para iconos y `@dnd-kit/react` para arrastrar y reordenar tarjetas. |
| Navegación | React Router. |
| Estado del servidor y formularios | TanStack Query para los datos del servidor, React Hook Form para el estado de los formularios y Zod para validar sus datos. |
| Pruebas | Vitest para pruebas unitarias, React Testing Library para componentes y Playwright para pruebas de extremo a extremo. |

TanStack Query mantendrá en memoria el tablero confirmado por la API. La vista conservará el orden provisional durante el reordenamiento y React Hook Form conservará los borradores abiertos. Las escrituras fallidas se reintentarán por acción del usuario para respetar la estrategia de conectividad e idempotencia.

### Calidad del frontend

Cuando exista `apps/web/package.json`, se inicializará Ultracite desde `apps/web` con `pnpm dlx ultracite@VERSION init --linter oxlint --pm pnpm --frameworks react`, sustituyendo `VERSION` por la versión fijada. `ultracite`, `oxlint` y `oxfmt` serán dependencias de desarrollo sujetas al lockfile de pnpm. Desarrollo y CI usarán la misma versión de Node 24, a partir de 24.15. [Configuración inicial de Ultracite](https://www.ultracite.ai/docs/setup)

Cada motor tendrá un solo archivo de configuración. Si la plantilla de Vite incorpora dependencias, scripts o configuraciones de ESLint o Prettier, se retirarán del frontend al preparar la base. [Compatibilidad con otros linters y formateadores](https://www.ultracite.ai/docs/faq)

| Archivo previsto | Configuración |
|---|---|
| `apps/web/oxlint.config.ts` | Extiende `ultracite/oxlint/core` y `ultracite/oxlint/react`, en ese orden, y conserva las exclusiones del preset base. |
| `apps/web/oxfmt.config.ts` | Aplica `ultracite/oxfmt`. Si se usa un tema personalizado de Tailwind CSS v4, `sortTailwindcss.stylesheet` apunta a la hoja de estilos y se verifica el orden de las clases. |
| `apps/web/tsconfig.*.json` | Conserva `strict: true` en las configuraciones efectivas de la aplicación y las herramientas de Vite. La comprobación de tipos queda a cargo de `tsc`. El lint tipado opcional de Oxlint queda desactivado inicialmente. |

Los scripts vivirán en `apps/web/package.json`. Desde la raíz del proyecto se ejecutarán con `pnpm -C apps/web run <script>`. [Configuración de presets](https://www.ultracite.ai/docs/configuration) · [Uso de la CLI](https://www.ultracite.ai/docs/usage)

| Script | Comando | Función |
|---|---|---|
| `check` | `ultracite check` | Comprueba lint y formato sin reescribir archivos. |
| `fix` | `ultracite fix` | Aplica el formato y las correcciones automáticas seguras. |
| `typecheck` | `tsc -b` | Comprueba los tipos de los proyectos TypeScript referenciados. |

VS Code será el editor de referencia. Al abrir `apps/web` como carpeta de trabajo, `apps/web/.vscode/extensions.json` recomendará `oxc.oxc-vscode`. `apps/web/.vscode/settings.json` activará el formato con Oxfmt al guardar archivos TS y TSX y usará `source.fixAll.oxc: "explicit"` para aplicar correcciones seguras al guardar manualmente. El editor usará los paquetes y presets locales. Las reglas del agente se recogen en [AGENTS.md](../AGENTS.md#ultracite-en-el-frontend). [Integración oficial con VS Code](https://www.ultracite.ai/editors/vscode)

## Despliegue

Render alojará un servicio Docker gestionado y siempre activo, con PostgreSQL gestionado en la misma región y entornos de pruebas y producción separados. Resend enviará el correo transaccional en español desde un dominio verificado.

FastAPI servirá la compilación de Vite y la API bajo un mismo origen. Durante el desarrollo, Vite redirigirá `/api` a FastAPI. El origen compartido simplifica las cookies, la protección CSRF y las pruebas integradas. Desplegar la web por separado permitiría distribuir los recursos desde una CDN y publicar cada parte de forma independiente, a cambio de coordinar dominios, cookies y despliegues.

El servicio procesará la cola de correo con una reserva temporal por envío y una clave de idempotencia del proveedor. La cola permite contestar las solicitudes de recuperación sin esperar al proveedor y reintentar fallos transitorios. La elección de plataforma delega en Render la operación básica del servicio y de PostgreSQL e implica un coste recurrente.

## Estructura por funcionalidades

La API y la web organizan su código por funcionalidad. Cada funcionalidad reúne los archivos que necesita para entregar su comportamiento.

| Ruta | Responsabilidad |
|---|---|
| `apps/api/app/features/auth/` | Rutas, esquemas y lógica de cuenta, sesiones y correo de verificación y recuperación. |
| `apps/api/app/features/tasks/` | Rutas, esquemas y lógica de consulta del tablero, gestión de tareas y orden. |
| `apps/web/src/features/auth/` | Pantallas, formularios y llamadas a la API para el registro, el acceso y la recuperación de cuenta. |
| `apps/web/src/features/board/` | Columnas, tarjetas, formularios de tareas, estado del tablero y llamadas a su API. |
| `tests/e2e/` | Escenarios de aceptación ejecutados con Playwright. |
| Raíz y `docs/` | PRD, documentación técnica y operativa, y futura configuración compartida de Docker y CI. |

Los puntos de entrada y la infraestructura común, como la conexión a PostgreSQL o el cliente HTTP base de la web, viven fuera de `features/`. Las migraciones se organizan en `apps/api/`. Las pruebas de componentes acompañan a su funcionalidad en la web y las pruebas de integración de la API se agrupan por funcionalidad en `apps/api/tests/`.

La web presenta datos y orquesta las interacciones. La API valida las entradas, autoriza las operaciones y aplica las reglas de negocio. PostgreSQL hace cumplir las restricciones de unicidad y persistencia.

## Modelo de datos

| Entidad | Datos e invariantes |
|---|---|
| `users` | UUID, correo normalizado y único, hash de contraseña y fecha de verificación. El tablero se deriva del usuario y de sus tareas. |
| `sessions` | Usuario, digest del token, inicio y última actividad. Permite sesiones simultáneas y revocación por sesión o por usuario. |
| `email_tokens` | Usuario, propósito, digest, expiración y consumo. Los tokens de verificación y recuperación son de un solo uso. |
| `tasks` | UUID, propietario, título, descripción opcional, estado y posición. Restricción única diferible sobre propietario, estado y posición. |
| `task_creation_requests` | Propietario, clave de idempotencia, huella de los datos e ID resultante. El registro sobrevive al borrado de la tarjeta para impedir que un reintento tardío la recree. |
| `email_jobs` | Envíos y estado de procesamiento. El contenido sensible se cifra y se purga al terminar. |
| `rate_limits` | Contadores compartidos de intentos y envíos con vencimiento. |

Los contadores de las columnas se derivan de las tareas devueltas. La API recorta el título y valida que tenga entre 1 y 100 caracteres. La descripción admite hasta 1.000 caracteres y se permiten títulos duplicados.

## Identidad y contratos de la API

- **Cuenta y sesión.** La API cubrirá registro, verificación y reenvío, inicio y cierre de sesión, recuperación y restablecimiento. Comprobará en el servidor la sesión y el correo verificado en cada petición privada. La cookie de sesión opaca será persistente, `HttpOnly`, `Secure` y `SameSite=Lax` en producción. Las escrituras validarán el origen de la petición.
- **Vigencia y revocación.** La sesión caduca a los 7 días de inactividad o 30 días desde el inicio, lo que ocurra primero. Solo cuentan las peticiones privadas iniciadas por el usuario. Cerrar sesión invalida la sesión actual. El restablecimiento consume el enlace, cambia la contraseña y revoca las sesiones anteriores en una transacción. Consultar la sesión en PostgreSQL añade una lectura por petición privada y permite aplicar los plazos y la revocación en el servidor.
- **Enlaces y respuestas.** Verificación y recuperación caducan en 24 horas y 30 minutos, respectivamente. Cualquier enlace de verificación vigente puede ser el primero en verificar la cuenta. Su consumo y la invalidación de los demás ocurren en una transacción. Las solicitudes válidas de recuperación reciben una respuesta equivalente para correos registrados y desconocidos. Los registros operativos excluyen credenciales y enlaces sensibles.
- **Lectura y escritura.** `GET /api/v1/board` devuelve las columnas ordenadas y tarjetas resumidas. `GET /api/v1/tasks/{id}` devuelve el detalle, incluida la descripción. Crear, editar, borrar y mover son operaciones separadas. La API obtiene el propietario de la sesión y devuelve `404` para tareas ajenas o eliminadas. El tablero resumido de una mutación solo se entrega tras confirmar la transacción.
- **Idempotencia.** Crear exige `Idempotency-Key`. Repetir una creación con la misma clave y los mismos datos devuelve el resultado existente. Reutilizar la clave con datos distintos devuelve `409`. El registro de idempotencia y la tarjeta se guardan en la misma transacción.

## Orden, concurrencia y conectividad

- **Posición.** Crear añade la tarjeta al final de Pendiente. El selector añade al final de la columna de destino y conserva la posición al elegir el estado actual. El arrastre y los botones de reordenamiento indican la tarjeta que quedará inmediatamente después y usan una referencia nula para el final. Editar conserva estado y posición. Borrar conserva el orden relativo de las demás tarjetas.
- **Escrituras concurrentes.** Un bloqueo de fila por usuario serializa las escrituras del tablero. El estado y las posiciones enteras de las columnas afectadas se guardan en una transacción. Las posiciones enteras pueden requerir actualizar varias filas y son sencillas de verificar a escala de referencia de 500 tareas. Las posiciones fraccionarias reducen escrituras y añaden reglas de desempate y compactación.
- **Referencias desactualizadas.** Si la tarjeta de referencia ya no está en la columna de destino, la API devuelve `409`. La web recupera el último estado y orden confirmados, informa el conflicto y permite actualizar el tablero y repetir el movimiento. Para cambios incompatibles prevalece el último guardado correctamente. Una edición posterior al borrado devuelve `404` y la tarea permanece eliminada.
- **Red intermitente.** La web conserva el tablero confirmado y los formularios abiertos en memoria. En desconexión deshabilita las operaciones que requieren red. Al reconectar, actualiza el tablero sin sobrescribir el borrador. El usuario inicia cada reintento con la clave original si la creación quedó sin confirmación. El reordenamiento muestra la posición provisional de inmediato y vuelve al estado confirmado si falla el guardado.
