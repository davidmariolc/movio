# Propuesta

## Why

El tablero privado ya conserva el orden de las tarjetas, pero solo permite consultarlas, crearlas, editarlas y eliminarlas. El paso 5 completa la organización del tablero al permitir mover y reordenar tareas con ratón, teclado y los controles disponibles en móvil. [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md#5-entregar-selector-arrastre-y-reordenamiento-accesible)

## What Changes

- Añadir un selector por tarjeta que admite las seis transiciones, incluida la reapertura, y coloca la tarea al final de la columna de destino. Elegir el estado actual conserva su posición. (RF-19, CA-10–12, CA-21)
- Permitir soltar en la posición elegida dentro de la misma columna o en otra, incluso si está vacía. Añadir «Subir» y «Bajar» para reordenar la columna mediante teclado. (RF-20–21, CA-11–12, CA-22)
- Mostrar de inmediato el orden provisional, actualizar los contadores según la vista y anunciar en texto el guardado o el fallo. Si falla el movimiento, volver a la última vista confirmada. (RF-22–24, RF-30, RF-33, REN-06)
- Habilitar el desplazamiento horizontal entre las tres columnas en pantallas pequeñas y conservar el selector como alternativa al gesto. (RF-25, CA-21)
- Completar un endpoint privado de movimiento que guarda estado y posición juntos y devuelve el tablero confirmado.

## Capabilities

### New Capabilities

### Modified Capabilities

- `task-board` incorpora el movimiento con selector y arrastre, el reordenamiento accesible, el desplazamiento horizontal móvil y la confirmación de los movimientos.

## Impact

- API de tareas, contrato OpenAPI y pruebas de integración con PostgreSQL. Se reutilizan las posiciones enteras, la restricción única diferible y el bloqueo por propietario del paso 4.
- Interfaz del tablero, caché de TanStack Query y pruebas de componentes y de extremo a extremo. Se incorpora `@dnd-kit/react`, previsto en la arquitectura.
- El paso 6 conserva la verificación de desconexión y reconexión, pérdida de respuesta tras confirmar y concurrencia entre dispositivos. El paso 5 cubre el rechazo de referencias inválidas y la restauración visual ante un fallo.
