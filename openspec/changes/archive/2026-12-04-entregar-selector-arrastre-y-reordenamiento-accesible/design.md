# Diseño técnico

## Context

El [paso 4](../../../../docs/IMPLEMENTATION_PLAN.md#4-entregar-el-tablero-y-la-gestión-de-tareas) ya proporciona el resumen ordenado del tablero y las escrituras privadas de alta, edición y borrado. `TaskService` serializa esas escrituras con `lock_board`. La migración existente declara `task_order`, una restricción única diferible sobre propietario, estado y posición. El borrado puede dejar huecos en las posiciones.

En la web, `BoardPage` conserva el resumen confirmado en una consulta privada, cancela lecturas pendientes al guardar y centraliza la escritura y el manejo del `401`. `BoardColumns` presenta una lista por estado y apila las columnas en móvil. El [delta de task-board](specs/task-board/spec.md) define el comportamiento del paso 5.

## Goals / Non-Goals

- Reutilizar el orden persistido, la autorización y el flujo de escritura existentes. Las tres formas de movimiento comparten el contrato privado y devuelven el resumen confirmado.
- Mantener la vista provisional dentro de la funcionalidad del tablero. El paso 6 completa la política de desconexión, la reconciliación tras perder una respuesta y la validación entre dispositivos.

## Decisions

### Contrato de movimiento

Añadir `PATCH /api/v1/tasks/{task_id}/move` con un cuerpo discriminado por `mode` y un `status` de destino del enum existente.

| Modo propuesto | Cuerpo | Efecto |
| --- | --- | --- |
| `status` | `mode`, `status` | Cambia de columna y añade al final. Si el estado coincide con el persistido, devuelve el tablero y conserva la posición. |
| `position` | `mode`, `status` y `before_task_id` obligatorio, de tipo UUID o nulo | Inserta antes de la tarjeta indicada tras excluir la tarjeta movida. El valor nulo añade al final, incluido el destino vacío. |

Separar los modos mantiene inequívoca la diferencia entre elegir el estado actual y mover al final de la misma columna. Una referencia por ID permite comprobar que la tarjeta siguiente sigue en el destino antes de guardar. Los campos de contenido siguen en el endpoint de edición.

La ruta utiliza `Writer`, el tratamiento de errores de `TaskRoute` y `Cache-Control: no-store`. Devuelve `200` con el resumen del tablero tras confirmar. Documenta `401` para sesión no autorizada, `403` para origen fuera de política, `404` para una tarea movida ajena o ausente, `409` para referencias ajenas, ausentes o fuera del destino, `422` para cuerpos inválidos o una autorreferencia y `503` si falla la persistencia. El mensaje de conflicto indica que se actualice el tablero antes de repetir y omite información de la referencia. OpenAPI describe ambos cuerpos, la respuesta y los errores en español.

### Persistencia

Adquirir el bloqueo por cuenta antes de leer la tarea a mover y las listas de las columnas afectadas. Filtrar todas las lecturas y escrituras por el propietario de la sesión. Tras validar el destino y la referencia, retirar la tarjeta de su lista e insertarla en la posición calculada. Conservar el orden relativo de las demás. Si la secuencia resultante coincide con la persistida, devolver el tablero sin reescribir posiciones.

Reasignar posiciones enteras consecutivas en las columnas afectadas dentro de una transacción. Diferir `task_order` en esa transacción antes de actualizar las filas permite intercambiar posiciones con la restricción existente y comprobar su unicidad al confirmar. Ejecutar el `flush` antes de construir el resumen en la transacción y entregar el resultado HTTP solo cuando la transacción haya confirmado. Este diseño admite tareas existentes con huecos y mantiene la estructura de datos del paso 4.

### Interacción y estado web

- Integrar `@dnd-kit/react` en el tablero según la [arquitectura](../../../../docs/ARCHITECTURE.md#frontend). Usar un asa dedicada y un área de destino para la columna vacía y su extremo. El punto de inserción se calcula sobre la lista de destino excluyendo la tarjeta activa. Un arrastre cancelado, fuera de un destino válido o sin cambio de posición descarta la vista provisional sin escribir.
- Usar un selector de estado etiquetado y los botones «Subir» y «Bajar» por tarjeta, con nombres accesibles que identifiquen la acción y su tarea. Llevar una tarjeta una posición hacia arriba usa como referencia la tarjeta anterior. Llevarla una posición hacia abajo usa la tarjeta que sigue a la que se sobrepasa, o nulo si se llega al final. Deshabilitar cada botón cuando su movimiento no aplica.
- Dibujar la posición y los contadores a partir de la vista provisional mientras se arrastra o se guarda. Reutilizar la exclusión de escrituras de `BoardPage` también para el movimiento y bloquear nuevos movimientos mientras se guarda. La caché de TanStack Query recibe únicamente el resumen confirmado, y el detalle de la tarjeta se invalida cuando procede. Ante un fallo, descartar la vista provisional, conservar la caché confirmada y presentar un mensaje. El `401` sigue el flujo de salida de sesión existente.
- Mostrar mensajes en español con una región viva persistente para anunciar guardado y confirmación y un aviso accesible para errores. Usar el ID de la tarjeta para recuperar el foco cuando el control se vuelve a montar en otra columna. Si la acción ejecutada queda deshabilitada en el límite, enfocar un control habilitado en la misma tarjeta, con el botón de título como respaldo.
- En móvil, dar a las columnas un ancho legible dentro de un contenedor con desplazamiento horizontal y conservar el orden del DOM. Mantener el selector y los botones fuera del asa de arrastre para que la selección, el desplazamiento y la apertura del detalle tengan áreas de interacción propias.

## Risks / Trade-offs

- **Colisión temporal de posiciones.** Diferir la restricción dentro de la transacción y probar intercambios y reversión en PostgreSQL real.
- **Referencia movida o eliminada.** Validar la referencia bajo el bloqueo de la cuenta, rechazar el movimiento y restaurar la vista confirmada.
- **Diferencias entre la posición mostrada y la que se guarda.** Aplicar la misma regla de tarjeta siguiente al calcular el destino en la web y al resolverlo en el servidor. Probar inicio, medio, final y columna vacía.
- **Pérdida de foco o interferencia con el desplazamiento.** Comprobar los límites de los botones y el cambio de columna mediante teclado, lector de pantalla y viewport móvil.

## Migration Plan

La implementación utiliza el esquema actual. Cuando corresponda publicar, habilitar la ruta aditiva en la API antes de publicar la web que la consume. Para revertir, retirar primero la web que invoca la ruta. El tablero anterior puede leer los estados y posiciones ya guardados.
