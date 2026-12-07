# Cambio de especificación de task-board

## ADDED Requirements

### Requirement: Conservar el tablero y los formularios durante una desconexión

Al detectar una desconexión, Movio SHALL avisar con texto, conservar el tablero confirmado visible y los valores de los formularios abiertos, y deshabilitar las acciones que requieren red. Al reconectar SHALL recuperar el tablero del servidor, preservar los borradores y volver a permitir las operaciones y los reintentos manuales. (RF-26–28, CA-14, UX-04, UX-09)

#### Scenario: Perder conexión con un formulario abierto
- **GIVEN** el tablero muestra tarjetas guardadas y el usuario ha escrito un título y una descripción en un formulario de alta o edición
- **WHEN** se detecta la desconexión
- **THEN** quedan visibles las tarjetas confirmadas con sus contadores, el formulario conserva sus campos y se muestra un aviso de desconexión perceptible también dentro del diálogo
- **AND** los controles que requieren red quedan inactivos y el borrador sigue disponible para editar o cancelar

#### Scenario: Reconectar con un borrador abierto
- **GIVEN** el usuario tiene un formulario abierto al recuperar la conexión
- **WHEN** Movio recupera el tablero del servidor
- **THEN** las tarjetas reflejan los datos del servidor, los campos mantienen lo introducido y las operaciones disponibles vuelven a habilitarse
- **AND** enviar una escritura fallida o pendiente de envío requiere una acción del usuario

### Requirement: Reintentar manualmente una creación sin confirmación

Si un alta queda sin confirmación, Movio SHALL informar del fallo y permitir reintentar el mismo contenido desde el formulario abierto. El reintento SHALL corresponder al mismo intento lógico aunque el alta original ya se haya guardado. Una creación intencional posterior SHALL seguir admitiendo el mismo título. (RF-15, RF-28–29, RF-33, CA-15)

#### Scenario: Reintentar después de perder la respuesta a un alta confirmada
- **GIVEN** el servidor confirmó el alta y la respuesta se perdió antes de llegar a la web
- **WHEN** el usuario reintenta el mismo contenido desde el formulario abierto
- **THEN** la web recibe la confirmación de esa alta y Pendiente contiene una sola tarjeta de ese intento
- **AND** el contador refleja una sola alta, incluso si una lectura intermedia ya había recuperado la tarjeta

#### Scenario: Reintentar después de un fallo previo a la confirmación
- **GIVEN** falló la transacción de alta antes de confirmarse
- **WHEN** el usuario reintenta la creación con el mismo contenido
- **THEN** se guarda una sola tarjeta y se incrementa una vez el contador de Pendiente

### Requirement: Comunicar la confirmación de las operaciones del tablero

Movio SHALL comunicar en español y mediante texto accesible si una operación del tablero está cargando o guardando, se confirma o falla. El éxito de una escritura SHALL anunciarse tras la respuesta que confirma el guardado. (RF-29–30, RF-33, REN-08, UX-04, UX-09–10)

#### Scenario: Esperar y perder la respuesta de una escritura
- **WHEN** una solicitud de escritura está en curso y termina con un error o sin respuesta
- **THEN** la interfaz comunica la espera seguida del fallo, sin anunciar un guardado exitoso
- **AND** conserva el último tablero confirmado hasta que una lectura o escritura válida lo actualice

### Requirement: Reflejar la última escritura incompatible guardada

Si dos sesiones de la misma cuenta guardan cambios incompatibles de una tarea, Movio SHALL mostrar al recargar el último cambio guardado correctamente. Cada tarjeta SHALL seguir apareciendo una vez y cada movimiento guardado SHALL persistir el estado junto con el orden de las columnas afectadas. (RF-22, RF-31, CA-17)

#### Scenario: Guardar ediciones incompatibles desde dos dispositivos
- **GIVEN** dos dispositivos de la misma cuenta tienen abierta la misma tarea
- **WHEN** cada uno guarda un título distinto y ambos guardados se confirman
- **THEN** al recargar en cualquiera de los dispositivos se ve el título de la última escritura guardada y se conserva la posición de la tarjeta

### Requirement: Informar cuando una edición apunta a una tarea eliminada

Una edición de una tarea eliminada SHALL recibir HTTP `404` y preservar el borrado. Movio SHALL indicar que la tarea ya no está disponible y ofrecer una acción para actualizar el tablero. (RF-22, RF-32, CA-18)

#### Scenario: Guardar una edición desde una sesión desactualizada
- **GIVEN** un dispositivo tiene abierto el editor de una tarea que otro dispositivo de la misma cuenta acaba de eliminar
- **WHEN** el primero intenta guardar y luego solicita actualizar el tablero
- **THEN** se informa que la tarea ya no está disponible y el tablero actualizado muestra la eliminación y el contador correspondiente

## MODIFIED Requirements

### Requirement: Comunicar y restaurar los movimientos del tablero

Movio SHALL mostrar el orden provisional de inmediato y comunicar el progreso, el éxito y el error con texto en español que pueda anunciar un lector de pantalla. El éxito SHALL anunciarse solo tras la confirmación. Si falla el guardado, Movio SHALL recuperar la última vista confirmada. Ante un `409` por referencia obsoleta, SHALL ofrecer actualizar el tablero para repetir el movimiento. (RF-20, RF-22, RF-30, RF-33, CA-16, CA-22, REN-06, UX-04, UX-09–10)

#### Scenario: Esperar la confirmación de un movimiento
- **WHEN** el usuario cambia de estado o reordena una tarjeta y el servidor aún no responde
- **THEN** el tablero presenta el resultado provisional y anuncia que está guardando
- **AND** solo anuncia el éxito al recibir la confirmación

#### Scenario: Recuperar el tablero después de un fallo
- **WHEN** falla el guardado de un movimiento o reordenamiento
- **THEN** el tablero vuelve al último estado, orden y contadores confirmados y anuncia el fallo

#### Scenario: Actualizar el tablero después de perder la referencia de posición
- **GIVEN** otro dispositivo retiró la tarjeta de referencia de la columna de destino después de que se cargara el tablero local
- **WHEN** el servidor rechaza con `409` un movimiento que usa esa referencia
- **THEN** Movio restaura la vista confirmada, informa que la posición ya no está disponible y ofrece actualizar el tablero
- **AND** tras actualizar, el usuario puede repetir el movimiento eligiendo una posición disponible
