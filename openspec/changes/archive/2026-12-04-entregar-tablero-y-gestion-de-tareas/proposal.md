# Propuesta

## Why

Movio ya permite que una cuenta verificada acceda a la ruta privada. El paso 4 convierte esa entrada en un tablero donde cada persona puede registrar y gestionar sus tareas y recuperar sus datos al volver.

## What Changes

- Mostrar un tablero privado con las columnas Pendiente, En progreso y Finalizada en ese orden, con contadores y orientación en las columnas vacías.
- Consultar las tarjetas propias en su orden guardado y abrir el detalle de una tarea desde el tablero.
- Crear tareas al final de Pendiente, admitir títulos duplicados y validar el título y la descripción al crear o editar.
- Editar el contenido en cualquier estado conservando la posición, o eliminar la tarea definitivamente tras confirmación explícita.
- Guardar las tareas en PostgreSQL y usar la sesión verificada para limitar las lecturas y escrituras a su propietario.

El paso 5 incorpora el selector de estado, el arrastre, el reordenamiento por teclado y el recorrido horizontal de las columnas en móvil. El paso 6 completa la experiencia de desconexión, reintentos y resolución de conflictos.

## Capabilities

### New Capabilities

- `task-board` cubre la consulta del tablero personal y la gestión de sus tareas.

### Modified Capabilities

## Impact

- API de tablero y tareas bajo `/api/v1`, migración de PostgreSQL, integración de la funcionalidad de tablero en `/tablero` y pruebas de API, componentes y navegador.
- Alcance definido por el [paso 4 del plan](../../../../docs/IMPLEMENTATION_PLAN.md#4-entregar-el-tablero-y-la-gestión-de-tareas), con trazabilidad a RF-13–18, RF-23–24, CA-05–09, CA-13 y SEG-01 del [PRD](../../../../PRD.md).
