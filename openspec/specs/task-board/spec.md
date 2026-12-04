# task-board Specification

## Purpose

Permitir que cada cuenta verificada consulte y gestione sus tareas personales desde un tablero privado que conserva su contenido y orden entre visitas.

## Requirements

### Requirement: Aislar el tablero y las tareas por cuenta

Movio SHALL autorizar cada operación del tablero y las tareas mediante una sesión vigente de una cuenta con correo verificado. El propietario SHALL derivarse de la sesión. Una tarea ajena y una inexistente SHALL devolver el mismo resultado de recurso no disponible. (RF-12, RF-13, CA-05, SEG-01)

#### Scenario: Intentar acceder sin autorización
- **WHEN** una petición directa de consulta, creación, edición, eliminación o movimiento usa una sesión ausente, vencida, invalidada o de una cuenta sin verificar
- **THEN** recibe HTTP `401` y se omiten los datos privados
- **AND** el estado de las tareas se conserva

#### Scenario: Intentar consultar o modificar la tarea de otra cuenta
- **GIVEN** dos cuentas verificadas y una tarea de la primera
- **WHEN** la segunda consulta su tablero o intenta leer el detalle, editar, borrar o mover la tarea ajena
- **THEN** el tablero de la segunda solo contiene sus propias tareas y las operaciones sobre el identificador ajeno reciben el mismo HTTP `404` que un identificador inexistente
- **AND** la tarea original permanece intacta y cualquier alta válida de la segunda cuenta pertenece a esa cuenta

#### Scenario: Usar una referencia ajena o ausente al mover una tarea propia
- **GIVEN** una cuenta verificada solicita posicionar su tarjeta antes de otra tarjeta del destino
- **WHEN** esa referencia pertenece a otra cuenta, ya no existe o está en otra columna
- **THEN** el servidor devuelve el mismo HTTP `409` en los tres casos, sin revelar detalles de la referencia
- **AND** los tableros conservan sus datos y orden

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

### Requirement: Cambiar el estado mediante selector

Movio SHALL permitir seleccionar cualquiera de los tres estados desde el tablero. Un cambio de estado guardado SHALL colocar la tarea al final del destino y actualizar las cantidades de origen y destino. Elegir el estado actual SHALL conservar la posición. (RF-19, RF-23, CA-10–12, UX-07)

#### Scenario: Guardar cualquiera de las seis transiciones
- **GIVEN** una tarea propia en uno de los tres estados
- **WHEN** el usuario selecciona uno de los otros dos estados y el cambio se confirma
- **THEN** la tarjeta aparece una sola vez, al final de la columna de destino
- **AND** los contadores reflejan el movimiento, incluso al finalizar directamente o reabrir una tarea

#### Scenario: Seleccionar el estado actual
- **WHEN** el usuario selecciona el estado actual de una tarjeta situada entre otras
- **THEN** la tarjeta conserva su posición y los contadores permanecen iguales

### Requirement: Mover una tarjeta al soltarla en otra columna

Movio SHALL permitir arrastrar una tarjeta a cualquiera de las otras dos columnas y guardar conjuntamente el estado y la posición elegida. Cada tarjeta SHALL aparecer una sola vez y las cantidades SHALL reflejar las tarjetas visibles en cada columna. (RF-20, RF-22–24, CA-10–11)

#### Scenario: Soltar una tarjeta entre dos tarjetas
- **GIVEN** una tarea finalizada y dos tarjetas consecutivas en Pendiente
- **WHEN** el usuario suelta la tarea finalizada entre ambas y el movimiento se guarda
- **THEN** la tarea figura en Pendiente en la posición elegida y las otras tarjetas mantienen su orden relativo
- **AND** al recargar se conservan el estado, la posición y los contadores actualizados

#### Scenario: Soltar una tarjeta en una columna vacía
- **WHEN** el usuario suelta una tarjeta en una columna vacía y el movimiento se guarda
- **THEN** pasa a ser la única tarjeta del destino y su contador muestra uno
- **AND** si el origen se queda vacío, su contador muestra cero y reaparece su mensaje de orientación

### Requirement: Reordenar las tareas dentro de una columna

Movio SHALL permitir reordenar tarjetas dentro de la misma columna mediante arrastre y mediante los botones «Subir» y «Bajar», operables por teclado. El reordenamiento SHALL conservar el estado y persistir tras recargar o volver a iniciar sesión. (RF-21–22, CA-12, CA-22, UX-07, UX-09)

#### Scenario: Reordenar por arrastre y conservar el nuevo orden al editar
- **WHEN** el usuario arrastra una tarjeta a otra posición de su columna, guarda el movimiento, edita su título y selecciona su estado actual
- **THEN** la tarjeta conserva el nuevo orden y su estado después de recargar

#### Scenario: Reordenar con el teclado y volver a iniciar sesión
- **GIVEN** una columna con varias tarjetas
- **WHEN** el usuario usa el teclado para activar «Subir» o «Bajar» y el reordenamiento se confirma
- **THEN** la tarjeta se desplaza una posición en el sentido elegido y el foco queda en la misma tarjeta
- **AND** el orden guardado reaparece al volver a iniciar sesión

#### Scenario: Llegar a un límite o cancelar un arrastre
- **WHEN** la tarjeta ocupa el límite correspondiente a «Subir» o «Bajar», o se cancela un arrastre
- **THEN** el control de límite está inactivo o se descarta la vista provisional del arrastre cancelado, según corresponda
- **AND** no se guarda un movimiento

### Requirement: Recorrer el tablero horizontalmente en pantallas pequeñas

Movio SHALL conservar las tres columnas en su orden y permitir recorrerlas horizontalmente en pantallas pequeñas. El selector SHALL permitir cambiar de estado sin arrastrar. (RF-25, CA-21, UX-05)

#### Scenario: Cambiar el estado en móvil mediante el selector
- **GIVEN** el tablero abierto en una pantalla pequeña
- **WHEN** el usuario cambia el estado de una tarjeta mediante el selector y desplaza horizontalmente el tablero
- **THEN** puede llegar a las tres columnas y encontrar la tarjeta al final del destino después de que se confirme el guardado

### Requirement: Comunicar y restaurar los movimientos del tablero

Movio SHALL mostrar el orden provisional de inmediato y comunicar el progreso, el éxito y el error con texto en español que pueda anunciar un lector de pantalla. El éxito SHALL anunciarse solo tras la confirmación. Si falla el guardado, Movio SHALL recuperar la última vista confirmada. (RF-20, RF-30, RF-33, CA-16, CA-22, REN-06, UX-04, UX-09–10)

#### Scenario: Esperar la confirmación de un movimiento
- **WHEN** el usuario cambia de estado o reordena una tarjeta y el servidor aún no responde
- **THEN** el tablero presenta el resultado provisional y anuncia que está guardando
- **AND** solo anuncia el éxito al recibir la confirmación

#### Scenario: Recuperar el tablero después de un fallo
- **WHEN** falla el guardado de un movimiento o reordenamiento
- **THEN** el tablero vuelve al último estado, orden y contadores confirmados y anuncia el fallo
