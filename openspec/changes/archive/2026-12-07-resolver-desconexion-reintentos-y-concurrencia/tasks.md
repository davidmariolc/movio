# Tareas

Verificar el alcance del paso 6 con el plan, la especificación y el diseño. [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md#6-resolver-desconexión-reintentos-y-concurrencia) · [Especificación del cambio](specs/task-board/spec.md) · [Diseño](design.md)

## 1. Atomicidad y concurrencia en PostgreSQL

- [x] 1.1 Inducir en `apps/api/tests/test_task_board.py` un error de persistencia después de enviar el alta y su registro de idempotencia a PostgreSQL y antes de confirmar. Comprobar vía HTTP el `503`, verificar desde otra conexión que se revirtieron ambas filas y reintentar con la misma clave para confirmar una sola tarjeta. Aplicar el fallo también a un movimiento entre columnas y verificar estado, posiciones y contadores de ambas columnas. (RF-22, RF-29–30, CA-15–16)
- [x] 1.2 Usar clientes HTTP de la misma cuenta con sesiones y conexiones independientes para comprobar altas simultáneas con la misma clave, ediciones incompatibles con orden de confirmación controlado y una edición que se ejecuta después de un borrado. Verificar un `201` y un `200` con el mismo ID para las altas, la última edición guardada con su posición intacta y el `404 task_unavailable` con la tarea ausente tras el borrado. (RF-22, RF-29, RF-31–32, CA-15, CA-17–18)

## 2. Desconexión y reintento en el tablero

- [x] 2.1 Conectar `BoardPage`, `BoardColumns`, `TaskDialog` y `TaskForm` al estado de red para anunciar la desconexión, conservar tarjetas y borradores y bloquear las acciones que requieren red, incluido el envío por teclado. Verificar con Vitest y React Testing Library el alta y la edición abiertas, el aviso en el diálogo, los contadores y la ausencia de solicitudes activadas por controles bloqueados. (RF-26–27, CA-14)
- [x] 2.2 Revalidar el tablero al reconectar y coordinar esa lectura con el flujo de escritura y el alcance de la sesión privada. Verificar con respuestas diferidas que se conserva el borrador, que una lectura antigua no pisa una escritura confirmada, que vuelven a habilitarse las acciones y que la reconexión no reenvía escrituras. (RF-26–28, RF-33, CA-14)
- [x] 2.3 Integrar el reintento manual de alta con la clave existente de `TaskForm` y mantener los anuncios de espera, error y éxito. En pruebas de componentes, simular un fallo de transporte, reintentar el mismo contenido y comprobar la misma clave y una sola tarjeta incluso después de actualizar el tablero. Comprobar que un formulario nuevo usa otra clave y admite el mismo título. (RF-28–29, RF-33, CA-15)

## 3. Recuperación de movimientos y ediciones desactualizadas

- [x] 3.1 Mostrar «Actualizar tablero» para `409 move_reference_unavailable`, restaurar el movimiento provisional y permitir repetirlo con una referencia recién elegida. En pruebas de componentes, verificar orden, estado y contadores restaurados, aviso accesible, actualización de la vista y envío de una nueva referencia por acción del usuario. (RF-22, RF-30, RF-33, CA-16)
- [x] 3.2 Tratar `404 task_unavailable` al editar, informar en el diálogo y ofrecer actualizar el tablero. Verificar en pruebas de componentes que la tarea ausente no se recrea, que el editor conserva los campos hasta que se confirma la actualización o se cierra y que el foco vuelve a un control disponible. (RF-22, RF-32–33, CA-18)

## 4. Verificación integrada del paso 6

- [x] 4.1 En Playwright con la API real, desconectar y reconectar un contexto con un formulario abierto. En una creación, dejar que el `POST` llegue a PostgreSQL y descartar su respuesta para el navegador. Comprobar que el borrador sigue abierto, que se anuncia el fallo sin éxito prematuro, que reconectar solo consulta el tablero y que el reintento manual conserva el ID original y muestra una sola tarjeta. (CA-14–15)
- [x] 4.2 En Playwright con dos contextos autenticados independientemente en la misma cuenta, comprobar la última edición guardada tras recargar, la recuperación del `409` cuando la referencia cambia de columna y el aviso y actualización tras editar una tarea eliminada. Verificar que un movimiento fallido restaura el orden confirmado y que el movimiento repetido persiste al recargar. (CA-16–18)
- [x] 4.3 Ejecutar las pruebas pertinentes con PostgreSQL real usando `TEST_DATABASE_URL`, las comprobaciones `pnpm -C apps/web run check`, `pnpm -C apps/web run typecheck` y `pnpm -C apps/web run test`, y el recorrido de `tests/e2e` con la API y Mailpit de pruebas. Registrar la evidencia de RF-22, RF-26–33 y CA-14–18 junto con cualquier pendiente antes de dar el paso por completado.

## Evidencia de aceptación

| Requisitos | Resultado comprobado |
|---|---|
| RF-26–28 · CA-14 | Chromium y Vitest conservaron las tarjetas y los borradores, bloquearon el guardado sin conexión y actualizaron el tablero al reconectar sin reenviar escrituras. |
| RF-29, RF-33 · CA-15 | PostgreSQL revirtió el alta y su clave ante un fallo antes de confirmar. Chromium perdió la respuesta de un alta confirmada con `201` y recuperó el mismo ID con `200`, la misma clave y una sola tarjeta. La web comunicó la espera y el fallo antes de confirmar el reintento. |
| RF-22, RF-30 · CA-16 | PostgreSQL revirtió el estado y las posiciones de ambas columnas. Chromium restauró el orden tras un `409`, conservó el foco del control de teclado y guardó la nueva posición después de actualizar y repetir el movimiento. |
| RF-31 · CA-17 | Dos sesiones con conexiones independientes confirmaron ediciones incompatibles. La última escritura prevaleció y la tarjeta conservó su posición. |
| RF-32 · CA-18 | La edición posterior al borrado devolvió `404`. Chromium mostró el aviso y permitió actualizar el tablero, donde la tarea siguió ausente. |

La suite completa obtuvo 76 pruebas aprobadas en la API con PostgreSQL, 27 en Vitest y 10 en Playwright con Chromium, FastAPI y Mailpit sobre un esquema temporal. También pasaron Ruff, Pyright, Ultracite, la comprobación de tipos y la compilación con Node 24.15.0. La suite de API emitió un aviso de obsolescencia de `TestClient` relacionado con HTTPX.
