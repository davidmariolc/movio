# Delta de la especificación del tablero

## ADDED Requirements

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

## MODIFIED Requirements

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
