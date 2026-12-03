# Tareas

## 1. Sesión y cierre en la API

- [x] 1.1 Distinguir en `features/auth` la comprobación pasiva de la actividad explícita y documentar `GET /session` y `POST /session/activity` en OpenAPI. Con Pytest, HTTPX, PostgreSQL y reloj controlado, comprobar los instantes inmediatamente anteriores y exactos de ambos vencimientos, que la actividad solo renueva la inactividad y que la consulta pasiva conserva la fecha anterior. (RF-09, RF-10, RF-12, CA-20, SEG-09)
- [x] 1.2 Añadir `POST /logout` y documentar su respuesta en OpenAPI. Comprobar por HTTP que el cierre revoca solo el digest presentado, elimina la cookie con el alcance correcto después de confirmar, admite reintento y deja válida una segunda sesión. Comprobar el rechazo a un origen ajeno y el acceso denegado al volver a presentar la cookie revocada. (RF-06, RF-11, RF-12, SEG-09)

## 2. Solicitud de recuperación y entrega de correo

- [x] 2.1 Añadir la solicitud neutral de recuperación, la cuota configurable por propósito y la escritura transaccional del token y su trabajo cifrado. Documentar `202`, `422` y `429` con `Retry-After` en OpenAPI y las variables de configuración en `.env.example`. Probar equivalencia de respuestas y cuotas para correos registrados y desconocidos, normalización, reinicio de las ventanas y convivencia con las cuotas de inicio de sesión y verificación. (RF-07, SEG-05)
- [x] 2.2 Adaptar el trabajador, Mailpit y Resend para enviar el asunto y enlace correspondientes al propósito. Con transporte controlado, probar cuentas verificadas y pendientes, fragmento en el enlace, vencimiento, reserva, reintento con la misma clave y purga del payload. Comprobar que los trabajos previos de verificación siguen funcionando y que los registros de entrega o fallo omiten enlaces, tokens y credenciales. (RF-07, RF-08, SEG-08)

## 3. Restablecimiento y revocación en la API

- [x] 3.1 Añadir `POST /password-recovery/confirm` con validación de contraseña y documentar su contrato en OpenAPI. Con reloj controlado y PostgreSQL, verificar la vigencia justo antes del límite y el rechazo a los 30 minutos, el uso único, el rechazo cruzado de propósitos, la conservación de la verificación y la reversión de toda la transacción ante un fallo de persistencia. Comprobar que la validación y los errores omiten los valores sensibles. (RF-08, RF-12, CA-04, SEG-08)
- [x] 3.2 Serializar el inicio de sesión y el restablecimiento por cuenta. Probar con conexiones PostgreSQL independientes que un mismo enlace confirmado en paralelo solo tiene un éxito y que un inicio concurrente con la contraseña anterior termina rechazado o revocado. Comprobar dos sesiones anteriores revocadas, el acceso con la nueva contraseña y la conservación de la sesión de otra cuenta. (RF-08, RF-11, RF-12, CA-04, SEG-09)

## 4. Pantallas y recorrido web

- [x] 4.1 Conectar la navegación al tablero con la comprobación activa y ofrecer «Cerrar sesión». Con React Testing Library, comprobar autorización antes de mostrar la entrada, redirección ante `401`, cierre confirmado, reintento ante fallo y estados accesibles en español. (RF-06, RF-09, RF-10, RF-12)
- [x] 4.2 Conectar «Olvidé mi contraseña» y ambas pantallas a la API con los formularios y componentes de autenticación existentes. Con React Testing Library, comprobar la respuesta neutral, el foco y la validación de campos, la retirada del fragmento, la conservación del formulario ante un fallo transitorio y las opciones para solicitar otro enlace o iniciar sesión. Ejecutar `pnpm -C apps/web run check` y `pnpm -C apps/web run typecheck` con las pruebas web pertinentes. Verificar que el README describe el estado del incremento y el recorrido local de recuperación con Mailpit. (RF-07, RF-08, CA-04, SEG-08)

## 5. Verificación integrada

- [x] 5.1 Ejecutar en Playwright la solicitud y entrega en Mailpit, restablecimiento, rechazo al reutilizar el enlace y acceso con la contraseña nueva. Usar dos sesiones independientes y comprobar que ambas pierden acceso tras restablecer, y que el cierre ordinario en un navegador conserva el acceso del otro. (RF-06 a RF-08, RF-11, RF-12, CA-04, SEG-09)
- [x] 5.2 Comprobar en Playwright el cierre y la reapertura del navegador con el mismo perfil persistente y la vuelta al inicio de sesión cuando el servidor informa caducidad. Ejecutar los recorridos de regresión de registro, verificación e inicio de sesión, y las comprobaciones de API, web y compilación. Registrar los resultados y cualquier verificación pendiente antes de dar por satisfecha la [tarea 3](../../../../docs/IMPLEMENTATION_PLAN.md#3-completar-sesiones-y-recuperación). (RF-09, RF-10, CA-19, CA-20)

## Evidencia de verificación

- Pytest pasó 35 pruebas con PostgreSQL local y esquemas aislados. Los plazos de sesión y enlaces se verificaron con reloj controlado, incluidas las fronteras, el uso único y las escrituras concurrentes.
- Ruff, Pyright, Ultracite y TypeScript pasaron. Vitest pasó 9 pruebas y Vite compiló la aplicación.
- Playwright pasó 6 pruebas en Chrome con la web compilada, PostgreSQL aislado y Mailpit. La reapertura usó un perfil persistente real. La redirección por expiración se comprobó con una respuesta `401` controlada en el navegador y los plazos reales en la API. Resend se comprobó con un transporte HTTP simulado.
