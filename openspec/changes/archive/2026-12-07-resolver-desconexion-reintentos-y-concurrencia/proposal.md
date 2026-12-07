# Propuesta

## Why

El tablero ya protege las altas repetidas en la API y restaura la posición tras un movimiento fallido. El paso 6 completa la experiencia cuando se interrumpe la conexión o cambia el tablero desde otro dispositivo, y verifica qué ocurre a ambos lados de la confirmación de la transacción. [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md#6-resolver-desconexión-reintentos-y-concurrencia)

## What Changes

- Avisar de la desconexión, conservar las tarjetas y los formularios abiertos, y suspender las acciones que requieren red. Al reconectar, actualizar el tablero y habilitar el reintento manual sin perder el borrador. (RF-26–28, CA-14)
- Recuperar una creación cuya respuesta se perdió mediante la clave del intento original. Confirmar el resultado solo al recibir una respuesta válida y admitir altas intencionales con el mismo título. (RF-29, RF-33, CA-15)
- Restaurar el tablero confirmado ante un fallo de movimiento. Si la referencia quedó obsoleta, ofrecer una actualización del tablero para que el usuario pueda elegir la posición de nuevo. (RF-22, RF-30, RF-33, CA-16)
- Verificar con dos sesiones que la última escritura incompatible guardada prevalece y que una edición posterior al borrado informa que la tarea ya no está disponible y permite actualizar el tablero. (RF-22, RF-31–32, CA-17–18)

## Capabilities

### New Capabilities

### Modified Capabilities

- `task-board` amplía la recuperación ante desconexiones, respuestas perdidas y cambios concurrentes dentro del tablero privado.

## Impact

- Web del tablero y sus diálogos, caché de TanStack Query y anuncios de carga, éxito y error en español.
- Pruebas de la API de tareas con PostgreSQL real, pruebas de componentes y recorridos Playwright con sesiones independientes. Se reutilizan los contratos de idempotencia y los errores `409` y `404` que ya expone la API.
