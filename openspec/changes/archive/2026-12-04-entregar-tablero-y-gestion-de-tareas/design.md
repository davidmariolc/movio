# Diseño técnico

## Context

`/tablero` ya pasa por `PrivateEntry`, que registra la entrada con `POST /api/v1/auth/session/activity` y ofrece cerrar sesión. La API dispone de `AuthService.require_verified_session`, que devuelve el UUID de la cuenta y distingue comprobaciones pasivas de acciones del usuario. El inicio de FastAPI y las pruebas de API ya comparten una fábrica de sesiones de SQLAlchemy mediante `AuthService`. Alembic carga los metadatos que hoy se declaran en autenticación. La funcionalidad de tareas todavía carece de tablas, rutas y vistas.

## Goals / Non-Goals

- Integrar el tablero en la ruta privada existente y mantener el contrato de sesión de `account-access`.
- Preparar almacenamiento transaccional y un contrato HTTP que permita añadir movimientos en el paso 5. El paso 6 completa la recuperación ante desconexión y problemas de concurrencia.

## Decisions

### Persistencia y transacciones

- Crear `tasks` con UUID, FK a `users`, título, descripción nullable, estado restringido y posición entera no negativa. Usar los valores de estado `pending`, `in_progress` y `completed`. Aplicar las restricciones de longitud y unicidad diferible de `(user_id, status, position)` en PostgreSQL. Incorporar ambos modelos a los metadatos de Alembic y a la fábrica de sesiones existente.
- Serializar las escrituras de cada tablero bloqueando la fila de su propietario dentro de la transacción, antes de leer las posiciones o la clave de alta. Crear en `max(position) + 1` de Pendiente, empezando en cero. Editar actualiza solo el contenido y borrar retira la fila. Se permiten huecos para conservar el orden sin reescribir las tarjetas restantes.
- Guardar `task_creation_requests` con clave única por propietario, huella del contenido normalizado e identificador resultante, en la misma transacción que la tarea. Mantener el registro cuando se borra su tarjeta. Así, el mismo intento conserva su identidad aunque la respuesta original se pierda o el usuario elimine la tarea más tarde. Crear otra tarea con el mismo título usa una clave nueva.
- Construir el resumen de tablero bajo el bloqueo de la escritura y devolverlo al cliente tras confirmar la transacción. Las lecturas de tablero recuperan las tarjetas propias en una sola consulta, por posición dentro de cada estado.

### Contrato de la API

Las rutas se registran bajo `/api/v1` desde `apps/api/app/features/tasks/`. Los modelos de respuesta, la cabecera de idempotencia y los errores esperados figuran en el OpenAPI de FastAPI.

| Operación | Solicitud | Respuesta confirmada |
|---|---|---|
| Ver tablero | `GET /api/v1/board` | `200` con tres columnas ordenadas, cada una con su estado y una lista ordenada de tarjetas resumidas con ID y título. |
| Consultar detalle | `GET /api/v1/tasks/{id}` | `200` con ID, título, descripción y estado. |
| Crear tarea | `POST /api/v1/tasks` con título, descripción opcional y `Idempotency-Key` | `201` con el ID creado y el tablero resumido. Si coincide una clave ya usada para una tarea existente, `200` con el mismo ID y el tablero actual. |
| Editar contenido | `PUT /api/v1/tasks/{id}` con título y descripción opcional | `200` con el tablero resumido. La descripción omitida o nula representa una tarea sin descripción. |
| Eliminar tarea | `DELETE /api/v1/tasks/{id}` | `200` con el tablero resumido. La web llama a esta ruta al confirmar el diálogo. |

- Resolver al propietario con la cookie de sesión verificada y filtrar cada consulta y mutación por su UUID. Aplicar la validación de `Origin` a `POST`, `PUT` y `DELETE`. Las escrituras registran actividad mediante el servicio existente. Las consultas `GET` comprueban la sesión de forma pasiva y la web conserva el registro explícito de actividad al abrir el tablero o iniciar una consulta de detalle.
- Devolver `401` para sesión inválida, `403` para origen rechazado en una escritura, `404` con el mismo mensaje para tareas ajenas, ausentes o eliminadas, `409` si se reutiliza una clave de alta con contenido distinto y `422` para entradas inválidas. Si se repite un alta con su clave y datos originales después de borrar la tarjeta, responder `404` y conservar el borrado. Usar errores en español con `code`, `message` y `fields` cuando proceda, `Cache-Control: no-store` para respuestas privadas y un mensaje genérico de indisponibilidad ante fallos de persistencia.
- Validar en Pydantic antes de escribir. Contar caracteres Unicode de forma coherente en la web y la API y aplicar el mismo recorte externo al título antes de validar longitud y calcular su huella. La API admite descripciones ausentes y preserva el contenido de las proporcionadas. El pedido de alta o edición acepta exclusivamente campos editables.

### Integración web

- Montar la funcionalidad de `apps/web/src/features/board/` tras el control existente de `PrivateEntry` en `/tablero`. Mantener «Tu tablero» y el cierre de sesión. Usar el `QueryClient` existente para el tablero confirmado y para el detalle abierto, con claves que permitan retirar datos privados, cancelar solicitudes y descartar sus resultados al salir o recibir un `401`. Así, una cuenta que inicie sesión después recibe su propio tablero.
- Representar las columnas con encabezados, estados y cantidades en texto. Derivar el contador de la lista confirmada. Mantener los borradores de creación y edición en React Hook Form y aplicar Zod con mensajes de campo en español. Mostrar el detalle, los formularios y la confirmación con controles accesibles utilizando los patrones de shadcn/ui.
- Mantener una sola escritura en curso por tablero en el navegador y cancelar lecturas en curso que puedan sobrescribir su resultado. Actualizar los datos confirmados y el contador con el resumen devuelto, e invalidar el detalle editado o retirar el eliminado. Mostrar carga, éxito confirmado y fallos por escrito, conservando el borrador al fallar. Identificar cada intento de alta con una clave que se conserva ante un fallo sin confirmación para el mismo contenido. El flujo de detección y recuperación de desconexiones se completa en el paso 6.
- Gestionar el foco al abrir o cerrar diálogos y, si desaparece el control que abrió una confirmación, llevarlo a un control disponible del tablero. Los controles de detalle, creación, edición y borrado se operan por teclado.

## Risks / Trade-offs

- **Asignación simultánea de posición.** El bloqueo por propietario protege el cálculo y la escritura del nuevo orden. Comprobar con conexiones independientes que dos altas simultáneas obtienen posiciones distintas.
- **Pérdida de confirmación o edición obsoleta.** La clave de alta y su registro persistente protegen la creación. La edición actualiza una fila existente filtrada por propietario. Verificar la repetición de una clave y el rechazo de una edición posterior al borrado desde la API.
- **Datos privados en la caché del navegador.** Comprobar la limpieza de consultas y detalles tras cerrar sesión o perder la autorización, incluidos resultados tardíos entre sesiones.

## Migration Plan

Añadir una revisión de Alembic después de `20261202_01` (`20261202_01_account_access.py`). Comprobar la subida desde una base vacía y desde la revisión de cuentas con datos sintéticos. Verificar que la tabla de cuentas y sus datos se conservan durante la subida y la reversión de la revisión de tareas. Una reversión de esquema elimina las tablas de tareas y solicitudes de alta, por lo que se verifica en una base aislada. Si hiciera falta revertir la aplicación después de admitir tareas, conservar la revisión de esquema para preservar esos datos.
