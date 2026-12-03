# Design

## Context

FastAPI ya sirve la web compilada desde `/` y expone la API de disponibilidad. El proxy de Vite conserva el mismo origen en desarrollo. La migración inicial registra únicamente la revisión base y CI ya levanta PostgreSQL con credenciales temporales. El [contrato de acceso](specs/account-access/spec.md) añade el primer flujo privado sobre esa base.

## Goals / Non-Goals

**Objetivos.** Dejar una frontera de autorización reutilizable por las futuras rutas de tareas y entregar correos de verificación sin perder solicitudes aceptadas ante fallos transitorios.

**Fuera del alcance.** Gestión de sesiones desde la interfaz, cierre de sesión, recuperación de contraseña, columnas y tareas del tablero, y provisión de infraestructura de producción. El guard aplica desde ahora la vigencia necesaria para rechazar sesiones caducadas en RF-12.

## Decisions

### Cuenta y persistencia

- Añadir una revisión Alembic para `users`, `email_tokens`, `sessions`, `email_jobs` y `rate_limits`. Mantener el módulo de identidad bajo `apps/api/app/features/auth/` y compartir el registro de metadatos de SQLAlchemy con Alembic. La prueba existente de migración se actualizará para comprobar el esquema real y la vuelta a la revisión base. [Modelo de datos aprobado](../../../../docs/ARCHITECTURE.md#modelo-de-datos)
- Validar correo en el servidor y guardar la dirección de envío junto con su clave normalizada sin distinción de mayúsculas. Imponer unicidad en PostgreSQL para resolver solicitudes concurrentes. Conservar cada carácter de la contraseña al comprobar sus 15–128 caracteres Unicode y la igualdad con la confirmación. Usar `pwdlib` con Argon2id y efectuar la comparación contra un hash de referencia cuando el correo no exista. [Protección de contraseñas en FastAPI](https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/#password-hashing)
- Usar valores aleatorios opacos para los enlaces y las sesiones y guardar sus digests. Crear cuenta, token y trabajo de correo en una transacción. Para el reenvío y la verificación, bloquear primero la fila de la cuenta y volver a comprobar el estado del token y la cuenta antes de escribir. La confirmación marca el correo como verificado e invalida los demás enlaces en la misma transacción.

### Contrato HTTP y autorización

Las rutas cuelgan de `/api/v1/auth`. Las escrituras aceptan JSON y validan el encabezado `Origin` contra el origen configurado. Los errores de datos devuelven `422` con campos y mensajes en español, omitiendo los valores recibidos. Los límites devuelven `429` con `Retry-After`.

| Ruta | Solicitud y respuesta |
|---|---|
| `POST /register` | `email`, `password` y `password_confirmation`. Devuelve `202` y orientación de verificación para una solicitud admitida, incluido un duplicado. Solo el alta efectiva programa el correo inicial. |
| `POST /verification/resend` | `email`. Devuelve `202` con orientación genérica. Programa el envío si la cuenta está pendiente. |
| `POST /verification/confirm` | `token`. Devuelve `204` al consumirlo, o `400` con código y mensaje genéricos si el enlace es inválido, vencido o consumido. |
| `POST /login` | `email` y `password`. Devuelve `204` con la cookie en caso de éxito, `401` para credenciales inválidas y `403` con orientación de verificación cuando la contraseña de una cuenta pendiente es correcta. |
| `GET /session` | Valida la cookie y la cuenta en PostgreSQL. Devuelve `204` si el acceso está autorizado y `401` en los demás casos. Las respuestas llevan `Cache-Control: no-store`. |

- Emitir una cookie opaca persistente con `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure` en producción. Establecer `Max-Age` de 30 días y validar en servidor 7 días de inactividad y 30 días de duración absoluta. El guard comprueba caducidad y verificación antes de actualizar `last_activity_at` y devuelve la identidad verificada para futuras rutas. Usar la consulta de sesión al entrar a la vista privada y evitar refrescos automáticos de fondo. Las sesiones en base de datos permiten la futura revocación por sesión o usuario. [Política de sesión aprobada](../../../../docs/ARCHITECTURE.md#identidad-y-contratos-de-la-api)
- Usar ventanas fijas y contadores atómicos en PostgreSQL compartidos entre instancias. Comenzar con 5 intentos de login por par de correo e IP y 30 por IP cada 15 minutos. Registro y reenvío comparten una cuota de verificación de 3 por correo y 20 por IP por hora. Las solicitudes bien formadas cuentan antes de determinar elegibilidad. Tomar la IP de la conexión o de un proxy previamente confiable. [Valores iniciales](../../../../docs/IMPLEMENTATION_PLAN.md#valores-iniciales-propuestos)

### Correo y cola persistente

- Crear el enlace usando el origen configurado y un fragmento en `/verificar-correo`. La página conserva el token en memoria, limpia el fragmento y ofrece un botón «Verificar correo» que hace el POST. Así se evita consumir el enlace durante una previsualización. Ante un error de conexión, conservar el token para reintentar desde esa vista.
- Guardar cifrado autenticado el contenido sensible mínimo necesario para el envío, con una clave externa. Procesar la cola en el servicio API con reserva temporal de cada fila, `FOR UPDATE SKIP LOCKED` y un tiempo de envío menor que la reserva. Reintentar fallos transitorios con la misma clave de idempotencia hasta el vencimiento del enlace. Registrar resultados sin credenciales ni enlaces y purgar el contenido sensible al alcanzar un estado terminal. La reserva permite recuperar un envío tras un reinicio, a diferencia del envío inline. [PostgreSQL](https://www.postgresql.org/docs/17/sql-select.html) · [Idempotencia de Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)
- Usar Resend por HTTPS en producción con dominio verificado y seguimiento de clics desactivado. Usar Mailpit con datos sintéticos para Compose local y CI, con sus puertos publicados solo en loopback, y un transporte controlado en pruebas de fallos. Así se puede abrir desde Playwright un enlace efectivamente entregado sin configurar un servicio externo en CI. Configurar origen, remitente, transporte y clave de cifrado mediante Pydantic Settings y documentar las variables en `.env.example`. [Dominios de Resend](https://resend.com/docs/dashboard/domains/introduction) · [API de Mailpit](https://mailpit.axllent.org/docs/api-v1/)

### Pantallas y arranque

- Usar React Router en la estructura por funcionalidades, React Hook Form y Zod para formularios, y TanStack Query para la sesión. Ofrecer `/registro`, `/iniciar-sesion`, `/verificar-correo` y `/tablero`. El reenvío estará disponible en la pantalla de verificación. `/tablero` consulta el guard antes de renderizar su contenido. Redirige a inicio de sesión ante `401` y muestra un estado de error recuperable ante una falla del servicio.
- Integrar shadcn/ui con base Radix en `apps/web`. La generación usa `pnpm dlx shadcn@4.23.1` y el preset Nova. Mantener `components.json` junto a la configuración de Vite, resolver `@/` en Vite y TypeScript y guardar los componentes reutilizables en `src/components/ui/`. Usar la hoja existente de Tailwind CSS v4 para los tokens de color y foco y conservar los radios de la interfaz de Movio. [Arquitectura aprobada](../../../../docs/ARCHITECTURE.md#frontend) · [Configuración oficial para Vite](https://ui.shadcn.com/docs/installation/vite)
- Componer `Field`, `Input`, `Button`, `Alert` y `Card` en las pantallas de cuenta. Mantener en `features/auth/` las validaciones, el estado y las interacciones. El acceso principal desde Inicio conserva su semántica de enlace mediante la composición de Radix. Conservar el foco al primer error, las etiquetas, el autocompletado, los anuncios de estado y el manejo de envíos pendientes. Comparar la apariencia en móvil y escritorio con la versión anterior a la migración.
- En la imagen Docker, servir el HTML de la SPA para esas rutas web y los recursos desde su ruta actual. Conservar el `404` JSON para rutas inexistentes de la API y mantener la ruta de salud independiente de PostgreSQL. El HTML de arranque es público y los datos privados se obtienen únicamente con autorización del servidor. [Contrato HTTP base](../../../../openspec/specs/application-runtime/spec.md)

## Risks / Trade-offs

- Clics simultáneos o reenvíos durante la verificación → Serializar la operación por cuenta y probar las dos transacciones con PostgreSQL real.
- Fallo del proveedor o reinicio durante el envío → Conservar el trabajo en la cola, usar la idempotencia del proveedor y probar recuperación y expiración con reloj controlado.
- Filtración de contraseñas por validación HTTP o de enlaces por registro de URL → Devolver campos de error sin valores, usar fragmentos y comprobar que los registros no contienen los datos de prueba.
- Confusión entre la entrada privada y el tablero completo → Vincular el recorrido de cuenta de CA-01 a esta entrega y reservar columnas, contadores y tareas para el incremento 4.

## Migration Plan

Aplicar la revisión sobre una base vacía y sobre la revisión actual de la base. Ejecutar la prueba de reversión únicamente en una base desechable. Preparar las variables y las migraciones antes de habilitar el flujo con Resend. En CI, levantar la base y el capturador de correo con datos efímeros, aplicar la migración y ejecutar el recorrido en la imagen Docker.
