# Especificación de tablero y tareas

## Purpose

Permitir que cada cuenta verificada consulte y gestione sus tareas personales desde un tablero privado que conserva su contenido y orden entre visitas.

## ADDED Requirements

### Requirement: Aislar el tablero y las tareas por cuenta

Movio SHALL autorizar cada operación del tablero y las tareas mediante una sesión vigente de una cuenta con correo verificado. El propietario SHALL derivarse de la sesión. Una tarea ajena y una inexistente SHALL devolver el mismo resultado de recurso no disponible. (RF-12, RF-13, CA-05, SEG-01)

#### Scenario: Intentar acceder sin autorización
- **WHEN** una petición directa de consulta, creación, edición o eliminación usa una sesión ausente, vencida, invalidada o de una cuenta sin verificar
- **THEN** recibe HTTP `401` y se omiten los datos privados
- **AND** el estado de las tareas se conserva

#### Scenario: Intentar consultar o modificar la tarea de otra cuenta
- **GIVEN** dos cuentas verificadas y una tarea de la primera
- **WHEN** la segunda consulta su tablero o intenta leer el detalle, editar o borrar la tarea ajena
- **THEN** el tablero de la segunda solo contiene sus propias tareas y las operaciones sobre el identificador ajeno reciben el mismo HTTP `404` que un identificador inexistente
- **AND** la tarea original permanece intacta y cualquier alta válida de la segunda cuenta pertenece a esa cuenta

### Requirement: Mostrar las tres columnas y sus cantidades

Movio SHALL mostrar un único tablero con las columnas Pendiente, En progreso y Finalizada en ese orden, cada una con el número actual de tarjetas. Las columnas vacías SHALL mostrar orientación y el tablero SHALL ofrecer una acción para crear una tarea. (RF-13, RF-23, RF-24)

#### Scenario: Abrir el tablero de una cuenta nueva
- **WHEN** una cuenta nueva autenticada y verificada abre su tablero
- **THEN** ve las tres columnas en el orden establecido, con contadores en cero, orientación en cada columna y una acción para crear su primera tarea

### Requirement: Consultar las tareas en su orden guardado

Movio SHALL mostrar cada tarea propia una vez, en su columna y su posición guardadas. El usuario SHALL poder abrir el detalle de una tarjeta desde el tablero y consultar su título, estado y descripción cuando exista. (RF-14)

#### Scenario: Consultar una tarjeta y recargar el tablero
- **GIVEN** la cuenta tiene tareas guardadas con y sin descripción en distintas posiciones
- **WHEN** el usuario abre el detalle de una tarjeta y posteriormente recarga el tablero
- **THEN** el detalle muestra los campos de esa tarea y el tablero vuelve a mostrar las mismas tarjetas en las columnas y posiciones guardadas

### Requirement: Validar el título y la descripción

Al crear o editar, Movio SHALL recortar los espacios externos del título y exigir entre 1 y 100 caracteres después del recorte. La descripción SHALL ser opcional y admitir hasta 1.000 caracteres. La API SHALL rechazar entradas inválidas e identificar el campo, y la interfaz SHALL ofrecer un mensaje claro en español. (RF-16, CA-07, CA-08)

#### Scenario: Rechazar entradas inválidas
- **WHEN** se intenta crear o editar con un título ausente, vacío, de solo espacios o de 101 caracteres tras el recorte, o con una descripción de 1.001 caracteres
- **THEN** la operación se rechaza, se indica el campo inválido y los datos existentes permanecen intactos

#### Scenario: Aceptar los límites y una descripción ausente
- **WHEN** se guardan títulos válidos tras recortar espacios externos, incluidos títulos de 1 y 100 caracteres, con una descripción de 1.000 caracteres o una descripción ausente
- **THEN** se guarda el título recortado y se conserva la descripción válida cuando se aporta

### Requirement: Añadir una tarea al final de Pendiente

Movio SHALL guardar cada alta válida al final de Pendiente, conservar el orden previo de las tarjetas y aumentar el contador de esa columna tras confirmar el guardado. Los títulos duplicados SHALL admitirse. (RF-15, CA-06, CA-09)

#### Scenario: Crear otra tarea con el mismo título
- **GIVEN** Pendiente contiene una tarea con ese título
- **WHEN** el usuario guarda una nueva tarea válida con el mismo título
- **THEN** aparecen ambas tarjetas con identificadores distintos, la nueva queda al final y el contador aumenta en uno

### Requirement: Identificar cada intento de alta en la API

La API SHALL exigir una clave de idempotencia para crear una tarea y asociarla al propietario y al contenido validado. La misma clave y el mismo contenido SHALL identificar la misma alta aunque se repita la solicitud. (Base de RF-29)

#### Scenario: Repetir un alta guardada
- **WHEN** la cuenta repite el alta con la misma clave y el mismo contenido
- **THEN** la API devuelve el mismo identificador y el tablero conserva una sola tarjeta para ese intento

#### Scenario: Reutilizar una clave para contenido distinto
- **WHEN** la cuenta envía otra alta con la misma clave y contenido distinto
- **THEN** la API devuelve HTTP `409` y conserva las tareas existentes

#### Scenario: Repetir el alta de una tarea eliminada
- **WHEN** la cuenta usa la clave y el contenido originales después de borrar la tarea
- **THEN** la API devuelve HTTP `404` y la tarea sigue eliminada

### Requirement: Conservar estado y posición al editar

Movio SHALL permitir editar el título y la descripción de una tarea propia en cualquiera de los tres estados y conservar su columna y posición al guardar. (RF-17)

#### Scenario: Cambiar el contenido de una tarjeta intermedia
- **GIVEN** una tarea guardada entre otras tarjetas en cualquiera de las tres columnas
- **WHEN** el usuario guarda un título nuevo y cambia o retira la descripción
- **THEN** se actualizan los campos editados, se mantiene el orden previo y los cambios persisten al recargar

### Requirement: Eliminar definitivamente tras confirmar

Movio SHALL indicar que el borrado es irreversible y exigir confirmación explícita. El borrado confirmado de una tarea propia en cualquiera de los estados SHALL retirar la tarjeta, actualizar su contador y conservar el orden relativo de las demás. (RF-18, RF-23, CA-13)

#### Scenario: Cancelar el borrado
- **WHEN** el usuario abre la confirmación y elige cancelar
- **THEN** la tarea, su posición y el contador se conservan

#### Scenario: Confirmar el borrado
- **WHEN** el usuario confirma el borrado y el servidor lo guarda
- **THEN** la tarjeta desaparece, el contador disminuye y el orden relativo de las demás permanece
- **AND** al recargar la tarea sigue ausente y su detalle devuelve HTTP `404`
