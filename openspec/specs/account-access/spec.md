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

Movio SHALL proteger las contraseñas en el almacenamiento y mantener las contraseñas, los enlaces de verificación y los valores de sesión fuera de los registros operativos.

#### Scenario: Procesar solicitudes de cuenta
- **WHEN** se registra una cuenta, se envía un correo, se confirma un enlace o se inicia sesión
- **THEN** la contraseña se conserva como hash y los registros omiten los valores sensibles
