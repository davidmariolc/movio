# Diseño

## Context

El incremento anterior dejó sesiones opacas persistentes, un guard que verifica y actualiza `last_activity_at`, cuotas atómicas y una cola de correo cifrada. El trabajador de correo actual asume que cada trabajo pertenece a la verificación. `email_tokens.purpose` permite asociar los trabajos a flujos distintos. La entrada privada comprueba la sesión al montar y desactiva los refrescos por foco y reconexión. Esta propuesta amplía esos puntos de entrada según el [contrato de acceso](specs/account-access/spec.md).

## Goals / Non-Goals

**Objetivos.** Reutilizar el guard, el almacenamiento y los transportes existentes. Mantener una frontera de transacción para el restablecimiento y establecer qué solicitudes pueden renovar la inactividad.

**Fuera del alcance.** Administración de dispositivos, cambios en las tareas del tablero y apertura del registro público, que corresponde a la [tarea 8](../../../../docs/IMPLEMENTATION_PLAN.md#8-abrir-el-registro-público).

## Decisions

### Contrato HTTP y sesión

Las rutas usan el prefijo `/api/v1/auth`, respuestas de autenticación con `Cache-Control: no-store` y validación exacta de `Origin` en los `POST`. OpenAPI documentará los datos de entrada, los códigos y `Retry-After` donde corresponda. Los cuerpos inválidos conservan los errores por campo y omiten los valores recibidos.

| Ruta | Solicitud y respuesta |
|---|---|
| `GET /session` | Comprueba cookie, cuenta verificada y ambos vencimientos. Devuelve `204` o `401`. La consulta es pasiva. |
| `POST /session/activity` | Usa la cookie y la misma política de autorización. Devuelve `204` y actualiza la inactividad al entrar al tablero por navegación o al reintentar explícitamente. Devuelve `401` si la sesión está ausente, vencida o revocada. |
| `POST /logout` | Identifica la sesión por la cookie y revoca solo su digest. Devuelve `204` y expira la cookie tras confirmar la escritura. Una llamada repetida con una sesión ausente o inválida también devuelve `204` y limpia la cookie. |
| `POST /password-recovery/request` | Acepta `email`. Devuelve `202` con el mismo mensaje para correos registrados y desconocidos cuando se admite la solicitud. Devuelve `429` y `Retry-After` al superar el límite. |
| `POST /password-recovery/confirm` | Acepta `token`, `password` y `password_confirmation`. Devuelve `204` al restablecer, `400` con un código común de enlace inválido para tokens vencidos, usados o de otro propósito, y `422` para datos de formulario inválidos. |

- Conservar el nombre de la cookie, su ruta, su alcance local y sus atributos de seguridad. La cookie persistente conserva `Max-Age` de 30 días, sin renovarlo con la actividad. PostgreSQL determina la validez real con 7 días de inactividad y 30 días desde la emisión. Evaluar el vencimiento en el instante de la comprobación y actualizar `last_activity_at` de forma monotónica en las operaciones activas.
- Distinguir explícitamente comprobación y actividad para que una comprobación de fondo no mantenga viva una sesión. Se evaluó conservar el `GET` con actualización implícita. La ruta activa permite que la escritura pase por la validación de origen y mantiene el estado y el cuerpo de la consulta existente. En la entrada privada, conservar la espera por autorización y deshabilitar los refrescos de fondo y los reintentos automáticos. Documentar el cambio en la semántica de `GET /session`.
- Tras el cierre confirmado, limpiar la consulta de sesión y navegar con reemplazo al inicio de sesión. Ante fallo de red o servidor, mantener la vista, informar el fallo y permitir reintentar. En un nuevo acceso a `/tablero`, el guard vuelve a decidir si se puede mostrar la vista.

### Recuperación y concurrencia

- Normalizar el correo como en el registro y aplicar los límites antes de consultar la cuenta. Una solicitud admitida devuelve el mismo estado y mensaje en ambos casos sin esperar por el transporte. Si la cuenta existe, guardar conjuntamente el token de propósito `reset_password` y su trabajo de correo. El plazo de 30 minutos comienza en la emisión. Guardar solo el digest en `email_tokens` y el valor recuperable exclusivamente en el payload cifrado de la cola.
- Reutilizar la validación de contraseña nueva del alta y el hash Argon2id. Al confirmar, adquirir primero el bloqueo de la cuenta y comprobar de nuevo el propósito, el consumo y la caducidad. Consumir el enlace presentado, actualizar el hash y revocar todas las sesiones previas dentro de la misma transacción. Mantener `verified_at` y los tokens de verificación intactos. El éxito presenta un acceso al formulario de inicio de sesión.
- Serializar en la fila de cuenta la escritura del restablecimiento y la emisión de sesión de un inicio de sesión concurrente. El inicio de sesión puede verificar el hash fuera del bloqueo y comprobar de nuevo que sigue siendo el vigente bajo el bloqueo antes de emitir. Así se limita el tiempo de bloqueo y una contraseña sustituida no permite emitir una sesión tardía. Se evaluó una columna de versión de credenciales para detectar el mismo cambio. La comparación del hash bajo bloqueo usa el esquema existente.

### Cola, límites y pantallas

- Generalizar el trabajador y los transportes para elegir asunto, texto y ruta según el propósito del token. Conservar en verificación el descarte de cuentas ya verificadas. Para recuperación, aceptar cuentas verificadas y pendientes, y descartar trabajos con token vencido, consumido o propósito desconocido. Conservar reservas recuperables, idempotencia del proveedor, reintentos hasta el vencimiento y purga del payload al terminar. Se evaluó una cola adicional. La clave de propósito permite usar la misma reserva y los mismos transportes.
- Usar ventanas fijas y contadores PostgreSQL independientes por propósito. Mantener los valores iniciales de 5 inicios por correo e IP y 30 por IP cada 15 minutos, y 3 envíos por correo y 20 por IP cada hora y propósito. Incorporar umbrales configurables de recuperación de acuerdo con los [valores iniciales](../../../../docs/IMPLEMENTATION_PLAN.md#valores-iniciales-propuestos), con `Retry-After` y la misma aplicación de cuotas a correos desconocidos. Registro y reenvío siguen compartiendo la cuota de verificación.
- Ofrecer «Olvidé mi contraseña» desde el inicio de sesión. Usar `/recuperar-contrasena` para la solicitud y `/restablecer-contrasena#token=…` en el correo. Leer el fragmento, retirarlo de la URL y mantener el token en memoria hasta enviar voluntariamente el formulario. El fragmento evita que el token viaje en la solicitud inicial al servidor. Reutilizar los componentes y patrones de foco, mensajes en español, estado de envío y conservación del formulario ante fallos transitorios. Para un enlace ausente, vencido o usado, ofrecer una solicitud nueva.

## Risks / Trade-offs

- Confirmación simultánea del enlace o inicio de sesión durante el restablecimiento → Probar con conexiones PostgreSQL independientes y comprobar el resultado final de las dos transacciones.
- Enumeración por respuestas o dependencia del proveedor → Aplicar la cuota antes de consultar la cuenta, usar una respuesta neutral y probar el caso registrado y el desconocido con el proveedor detenido.
- Credenciales visibles por URLs o por errores del transporte y la validación → Usar fragmentos y errores saneados, y capturar registros de pruebas con datos sintéticos tanto en éxito como en fallo.
- Procesamiento simultáneo con el trabajador anterior, que interpreta todos los trabajos como verificación → Sustituir el trabajador anterior antes de habilitar la creación de trabajos de recuperación. En una reversión, resolver los trabajos pendientes de recuperación con el trabajador nuevo antes de reactivar el anterior, dejando que caduquen si corresponde.

## Migration Plan

La revisión `20261202_01` ya contiene `purpose`, `consumed_at`, `revoked_at` y los datos de la cola y las cuotas. El diseño reutiliza ese esquema. Validar la versión nueva sobre una base migrada con cuentas, sesiones y trabajos de verificación previos, y sobre una base recién migrada. La publicación y el cambio de trabajador en producción quedan para la fase autorizada de despliegue.
