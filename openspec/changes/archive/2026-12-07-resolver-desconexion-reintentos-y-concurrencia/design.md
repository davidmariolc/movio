# Diseño

## Context

La API ya serializa escrituras por propietario con `lock_board`, guarda el alta y su clave en la misma transacción y aplica una restricción diferible a las posiciones. Devuelve `move_reference_unavailable` con `409`, `task_unavailable` con `404` y `board_unavailable` con `503` ante errores de persistencia. En la web, `BoardPage` mantiene el tablero confirmado en TanStack Query y una vista provisional para los movimientos. `TaskForm` conserva los campos y reutiliza claves por contenido validado mientras el formulario de alta está abierto. Las consultas del tablero y del detalle tienen desactivada la recarga automática al reconectar, y la web ya restaura el orden tras un fallo genérico. [Propuesta](proposal.md) · [Arquitectura](../../../../docs/ARCHITECTURE.md#orden-concurrencia-y-conectividad)

## Goals / Non-Goals

**Objetivos.** Coordinar conexión, revalidación y escrituras sin perder el borrador ni la última vista confirmada. Comprobar con fallos reproducibles el límite de confirmación y el comportamiento de dos sesiones. [Especificación del cambio](specs/task-board/spec.md)

**Límites.** El paso usa memoria de la sesión de página y solicitudes HTTP. El PRD excluye la sincronización de cambios offline, la actualización en tiempo real y la resolución avanzada de conflictos. [PRD](../../../../PRD.md#32-excluido)

## Decisions

1. **Conectividad compartida en el tablero.** Derivar la desconexión conocida de `navigator.onLine` y los eventos `offline` y `online`, con un estado común para `BoardPage` y sus diálogos. Mantener montados los formularios y las tarjetas confirmadas. Deshabilitar las acciones de red en la interfaz y comprobar la conexión al ejecutarlas, incluidos los atajos implícitos como enviar con Enter. Mostrar el aviso también en el diálogo activo y permitir editar o cancelar el borrador. Un fallo de transporte con el navegador todavía en línea se comunica como solicitud fallida y permite reintentar. Un sondeo periódico añadiría solicitudes y podría interferir con la política de actividad de sesión.
2. **Revalidación de lectura coordinada con escrituras.** Al reconectar, solicitar `GET /api/v1/board` y conservar los datos de caché hasta recibir una respuesta válida. Coordinar esta lectura con `currentWrite` y la cancelación de consultas del tablero para que una respuesta antigua no sustituya al resultado de una escritura posterior. La revalidación no marca una escritura como exitosa y no reinicializa los formularios de React Hook Form. Si se pierde una respuesta de escritura en curso, liberar la espera, comunicar que el resultado quedó sin confirmar y descartar la vista provisional del movimiento. Mantener los límites de caché por vista privada y el manejo de `401`. Se delega la consulta a TanStack Query, con un refresco explícito que puede esperar a la escritura en curso.
3. **Identidad del alta limitada al formulario.** Reutilizar el mapa de `TaskForm` y el encabezado `Idempotency-Key` para el mismo contenido normalizado del formulario abierto. El contenido distinto y un formulario nuevo usan claves propias. Un `200` de repetición y un `201` de primera creación entregan un tablero confirmado completo. Sustituir la caché por ese tablero evita volver a añadir una tarjeta que ya apareció tras revalidar. Comparar títulos confundiría los duplicados intencionales con un reintento.
4. **Recuperación dirigida por el código del error.** Usar los códigos que ya interpreta `AuthRequestError` para distinguir `move_reference_unavailable` de otros `409` y `task_unavailable` de otros fallos de edición. Tras el `409`, retirar la vista provisional, mostrar el aviso con «Actualizar tablero» y calcular la siguiente posición solo cuando el usuario repita el gesto o pulse el control desde la vista actualizada. Tras el `404` de edición, conservar temporalmente lo escrito, impedir otro envío para esa tarea y ofrecer actualizar desde el diálogo. Cerrar el editor obsoleto cuando la actualización se confirme y devolver el foco a un control disponible. Actualizar como respuesta a una acción explícita permite que el usuario vea primero qué falló.
5. **Verificación en el límite de la transacción.** Inyectar el fallo antes de confirmar desde una prueba de PostgreSQL, después de que se hayan enviado las escrituras a la base, y comprobar desde otra conexión que el tablero y el registro de idempotencia se revirtieron. En Playwright, completar la solicitud de alta contra la API real y descartar la respuesta antes de entregarla al navegador. El primer caso demuestra atomicidad y el segundo reproduce una confirmación perdida. Usar sesiones independientes para comprobar el orden de las escrituras y verificar los cambios desde ambos dispositivos. Los fallos se inducen en los arneses de prueba, lo que mantiene el mismo contrato HTTP en la aplicación.

## Risks / Trade-offs

- El navegador puede indicar conexión aunque la API sea inalcanzable. Los errores de transporte conservan la vista y el formulario y dejan disponible una acción de reintento cuando el navegador declara tener conexión.
- La API puede confirmar mientras el navegador pierde la respuesta. Hasta revalidar, el último tablero confirmado en la web puede diferir de PostgreSQL. El reintento del alta usa su clave original y los movimientos se vuelven a elegir sobre el tablero actualizado cuando hay un conflicto.
- Una escritura cuya respuesta tarda más de 15 segundos se informa como guardado sin confirmar y queda disponible para reintento manual. El plazo se aplica a la espera del navegador.
- Una referencia puede volver a desaparecer entre el refresco y un nuevo movimiento. Aplicar el mismo flujo de `409` cada vez evita elegir silenciosamente una posición distinta de la solicitada.

## Migration Plan

El diseño usa la tabla y los contratos existentes. La entrega prevista requiere volver a servir la web compilada con la API compatible. Si hace falta revertirla, se puede servir el artefacto web anterior con la misma base de datos.
