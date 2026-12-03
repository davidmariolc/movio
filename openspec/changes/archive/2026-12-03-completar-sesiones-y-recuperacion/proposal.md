# Propuesta

## Why

Movio ya permite registrar una cuenta, verificar el correo e iniciar sesión. La tarea 3 permite cerrar el acceso en un dispositivo y recuperar una cuenta cuando el usuario pierde su contraseña, con revocación efectiva de las sesiones anteriores.

## What Changes

- Ofrecer cierre de sesión desde la entrada privada y revocar únicamente la sesión asociada a la cookie del navegador.
- Completar la comprobación de persistencia y caducidad de sesiones. El servidor aplica 7 días de inactividad y 30 días de duración máxima, con actividad limitada a solicitudes privadas iniciadas por el usuario.
- Incorporar la solicitud de recuperación con respuesta equivalente para correos registrados y desconocidos. Entregar por correo un enlace de un solo uso que vence a los 30 minutos.
- Permitir definir y confirmar una contraseña nueva. Consumir el enlace, actualizar la contraseña y revocar todas las sesiones anteriores como una sola operación. Mantener el requisito de verificar el correo antes de volver a iniciar sesión.
- Aplicar los límites configurables a los envíos de recuperación y comprobar los límites existentes de inicio de sesión y verificación. Mantener las credenciales y los enlaces sensibles fuera de los registros operativos.

## Capabilities

### New Capabilities

### Modified Capabilities

- `account-access` cubre también el cierre de sesión, la persistencia y caducidad, la recuperación de contraseña y la protección de sus enlaces.

## Impact

- API y web de autenticación, entrada privada al tablero, cola de correo y configuración de límites. El incremento reutiliza las tablas de cuenta, sesión, tokens, correo y cuotas ya instaladas.
- Contratos de cierre, solicitud y confirmación en el OpenAPI de FastAPI. Pruebas de integración con PostgreSQL, pruebas de componentes y recorridos Playwright con Mailpit.
- Alcance y aceptación en la [tarea 3](../../../../docs/IMPLEMENTATION_PLAN.md#3-completar-sesiones-y-recuperación). Trazabilidad con el [PRD](../../../../PRD.md) mediante RF-06 a RF-12, CA-04, CA-19, CA-20, SEG-05, SEG-08 y SEG-09.
