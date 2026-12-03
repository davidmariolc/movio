# account-access Specification

## Purpose

Permitir que una persona cree su cuenta en Movio, confirme que controla su correo e inicie una sesión válida para acceder a la aplicación privada.

## Requirements

### Requirement: Registrar una cuenta pendiente de verificación

Movio SHALL aceptar un correo válido, una contraseña de 15 a 128 caracteres y su confirmación exacta. Al aceptar un correo disponible, SHALL crear una cuenta pendiente e iniciar el envío de su enlace de verificación.

#### Scenario: Registrar con datos válidos
- **WHEN** una persona registra un correo disponible con una contraseña válida y confirmación idéntica
- **THEN** la cuenta queda pendiente y la persona recibe indicaciones en español para verificar el correo

#### Scenario: Rechazar datos inválidos
- **WHEN** el correo es inválido, falta un campo, la contraseña queda fuera del rango o su confirmación difiere
- **THEN** la solicitud señala los campos inválidos y se rechaza el alta

### Requirement: Hacer único el correo de la cuenta

Movio SHALL tratar como una misma dirección de cuenta las variantes del correo que solo difieren en mayúsculas y minúsculas.

#### Scenario: Recibir registros equivalentes
- **WHEN** se registran dos variantes de capitalización del mismo correo, incluso mediante solicitudes simultáneas
- **THEN** existe una sola cuenta y un solo envío inicial de verificación

### Requirement: Verificar el correo con un enlace de un solo uso

Movio SHALL permitir confirmar el correo de una cuenta pendiente con el primer enlace válido utilizado. El enlace caduca al cumplirse 24 horas desde su emisión. Al verificar la cuenta, todos sus enlaces de verificación pendientes quedan invalidados.

#### Scenario: Confirmar con un enlace vigente
- **WHEN** la persona confirma la verificación desde un enlace vigente antes de su fecha de caducidad
- **THEN** el correo queda verificado y la pantalla ofrece iniciar sesión

#### Scenario: Usar un enlace anterior después de un reenvío
- **GIVEN** una cuenta pendiente dispone de dos enlaces de verificación vigentes
- **WHEN** la persona confirma el más antiguo
- **THEN** la cuenta queda verificada y tanto ese enlace como el más reciente se rechazan en otro intento

#### Scenario: Abrir un enlace vencido o consumido
- **WHEN** se intenta confirmar con un enlace que alcanzó su caducidad o que ya fue utilizado
- **THEN** el intento se rechaza y la pantalla ofrece reenviar un enlace o iniciar sesión

### Requirement: Reenviar la verificación bajo límites de abuso

Movio SHALL ofrecer un nuevo enlace a las cuentas pendientes cuando el reenvío esté permitido. La respuesta de una solicitud admitida SHALL orientar en español sin revelar el estado de la cuenta. Los envíos SHALL quedar sujetos a los límites configurados.

#### Scenario: Solicitar un enlace nuevo
- **WHEN** se admite un reenvío para una cuenta pendiente
- **THEN** se programa un nuevo correo con su propia vigencia de 24 horas y los enlaces anteriores vigentes conservan su uso hasta que se confirme uno

#### Scenario: Solicitar el reenvío para una cuenta no elegible
- **WHEN** se admite una solicitud para un correo desconocido o ya verificado
- **THEN** recibe las mismas indicaciones generales y se omite el envío

#### Scenario: Alcanzar el límite de envíos
- **WHEN** una solicitud supera el límite de envíos por correo o IP
- **THEN** se rechaza con orientación sobre cuándo se puede volver a intentar y se omite el envío

### Requirement: Iniciar sesión con correo verificado

Movio SHALL emitir una sesión privada solo con credenciales válidas y correo verificado. Los errores de credenciales SHALL ser genéricos y los intentos de inicio de sesión SHALL estar limitados.

#### Scenario: Acceder tras confirmar el correo
- **WHEN** una persona se identifica correctamente después de verificar su cuenta
- **THEN** obtiene una sesión válida y accede a la entrada privada al tablero

#### Scenario: Iniciar sesión con cuenta pendiente
- **WHEN** una persona presenta la contraseña correcta de una cuenta pendiente
- **THEN** recibe indicaciones para verificar su correo o solicitar el reenvío y el acceso permanece bloqueado

#### Scenario: Fallar el inicio de sesión
- **WHEN** se presenta un correo desconocido o una contraseña incorrecta
- **THEN** ambas situaciones reciben el mismo mensaje y se rechaza el acceso

#### Scenario: Superar el límite de intentos
- **WHEN** se supera el límite configurado de intentos de inicio de sesión
- **THEN** el nuevo intento se rechaza hasta que se vuelva a permitir el acceso

### Requirement: Autorizar el acceso privado en el servidor

Movio SHALL comprobar en el servidor que la sesión es válida y corresponde a una cuenta con correo verificado antes de responder a una solicitud privada.

#### Scenario: Acceder desde la URL privada sin autorización
- **WHEN** el navegador abre la entrada privada sin una sesión válida
- **THEN** la aplicación lleva a la pantalla de inicio de sesión y mantiene el contenido privado protegido

#### Scenario: Solicitar datos privados directamente
- **WHEN** una petición a la API privada llega con una sesión ausente, inexistente, caducada, invalidada o de una cuenta pendiente
- **THEN** la API rechaza la petición con HTTP `401` y omite los datos privados

### Requirement: Mantener confidenciales las credenciales de acceso

Movio SHALL proteger las contraseñas en el almacenamiento y mantener las contraseñas, los enlaces de verificación y recuperación, y los valores de sesión fuera de los registros operativos. (SEG-08)

#### Scenario: Procesar solicitudes de cuenta
- **WHEN** se registra una cuenta, se envía un correo, se confirma un enlace o se inicia sesión
- **THEN** la contraseña se conserva como hash y los registros omiten los valores sensibles

#### Scenario: Procesar una recuperación y cerrar sesión
- **WHEN** se solicita una recuperación, el envío falla, se intenta restablecer la contraseña o se cierra sesión
- **THEN** los registros y errores omiten los valores de cookie, las contraseñas, el token y la URL de recuperación

### Requirement: Cerrar solo la sesión actual

Movio SHALL permitir cerrar sesión desde la entrada privada. Al confirmar el cierre, SHALL revocar la sesión del navegador, retirar su cookie y llevar al usuario al inicio de sesión. Las demás sesiones y los datos de la cuenta SHALL conservarse. (RF-06, RF-11, SEG-09)

#### Scenario: Cerrar sesión con otro dispositivo conectado
- **GIVEN** la cuenta tiene dos sesiones válidas en navegadores independientes
- **WHEN** el usuario cierra sesión en uno de ellos
- **THEN** ese navegador vuelve al inicio de sesión y su credencial anterior recibe HTTP `401` en la API privada
- **AND** el otro navegador conserva el acceso

### Requirement: Conservar sesiones vigentes entre aperturas del navegador

Movio SHALL mantener la sesión vigente tras recargar la página o cerrar y volver a abrir el navegador con el mismo perfil. (RF-09, CA-19)

#### Scenario: Volver a abrir el navegador con una sesión vigente
- **WHEN** la persona cierra el navegador después de iniciar sesión y abre el tablero de nuevo con el mismo perfil antes de que venza la sesión
- **THEN** accede sin volver a introducir credenciales

### Requirement: Aplicar los dos plazos de caducidad de sesión

Movio SHALL rechazar la sesión al cumplirse 7 días desde su última actividad privada iniciada por el usuario o 30 días desde su inicio, lo que ocurra primero. Las comprobaciones pasivas SHALL dejar intacta la última actividad. (RF-10, RF-12, CA-20, SEG-09)

#### Scenario: Renovar la inactividad con una acción privada
- **WHEN** el usuario realiza una acción privada antes de ambos vencimientos
- **THEN** la sesión sigue autorizada y el plazo de inactividad vuelve a contarse desde esa acción
- **AND** el límite desde el inicio conserva su fecha

#### Scenario: Alcanzar siete días pese a comprobaciones pasivas
- **WHEN** pasan 7 días desde la última acción privada y solo hubo comprobaciones pasivas en ese intervalo
- **THEN** la API rechaza el acceso desde ese instante y la web solicita iniciar sesión

#### Scenario: Alcanzar treinta días con actividad reciente
- **WHEN** pasan 30 días desde el inicio de una sesión con actividad reciente
- **THEN** la API rechaza el acceso desde ese instante y la web solicita iniciar sesión

### Requirement: Solicitar la recuperación con una respuesta equivalente

Movio SHALL aceptar un correo válido desde «Olvidé mi contraseña» y devolver la misma respuesta de solicitud admitida para correos registrados y desconocidos. Dentro de los límites admitidos, SHALL programar un correo de recuperación si la cuenta existe. (RF-07, SEG-05)

#### Scenario: Solicitar recuperación para correos registrados y desconocidos
- **WHEN** se admiten solicitudes con un correo registrado y un correo desconocido
- **THEN** ambos casos devuelven el mismo estado y mensaje en español
- **AND** solo se programa un correo para la cuenta registrada, aunque esté pendiente de verificación

#### Scenario: Superar límites de recuperación
- **WHEN** la solicitud alcanza el rechazo configurado por correo normalizado o por IP
- **THEN** la API rechaza el intento con HTTP `429` e indica cuándo volver a intentar, con independencia de que el correo esté registrado
- **AND** el intento rechazado no programa un envío

### Requirement: Restablecer la contraseña con un enlace de un solo uso

Movio SHALL aceptar un enlace de recuperación vigente antes de los 30 minutos, una contraseña nueva de 15 a 128 caracteres y una confirmación idéntica. SHALL guardar la contraseña, consumir el enlace y revocar todas las sesiones anteriores de la cuenta en una transacción. La verificación del correo SHALL seguir siendo obligatoria para iniciar sesión. (RF-08, RF-11, RF-12, CA-04, SEG-09)

#### Scenario: Restablecer con un enlace válido y dos sesiones abiertas
- **GIVEN** una cuenta verificada tiene dos sesiones abiertas y un enlace de recuperación vigente
- **WHEN** el usuario guarda una contraseña válida con su confirmación exacta
- **THEN** la pantalla confirma el cambio y ofrece iniciar sesión, la contraseña nueva permite el acceso y la anterior se rechaza
- **AND** ambas sesiones previas reciben HTTP `401` en la API privada y el enlace usado se rechaza al repetirlo

#### Scenario: Rechazar el enlace cuando vence o pertenece a otro propósito
- **WHEN** se presenta un enlace de recuperación al cumplirse 30 minutos o se presenta un enlace de verificación en el formulario de recuperación
- **THEN** se informa que el enlace ya no está disponible y se ofrece solicitar otro sin modificar la contraseña ni las sesiones

#### Scenario: Corregir una contraseña nueva inválida
- **WHEN** la contraseña nueva queda fuera del rango o la confirmación difiere
- **THEN** se indica el campo que debe corregirse y el enlace vigente se puede usar después de corregirlo

#### Scenario: Confirmar el mismo enlace simultáneamente
- **WHEN** dos solicitudes intentan guardar contraseñas nuevas con el mismo enlace vigente
- **THEN** solo una solicitud cambia la contraseña y la otra recibe la respuesta de enlace inválido

#### Scenario: Recuperar una cuenta pendiente
- **WHEN** se cambia la contraseña de una cuenta con correo pendiente de verificación
- **THEN** la contraseña nueva se guarda y la cuenta sigue requiriendo verificar su correo para acceder a la entrada privada
