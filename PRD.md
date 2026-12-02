# PRD — Aplicación de gestión de tareas personales

| Propiedad | Valor |
|---|---|
| Versión | 1.0 |
| Fecha | 1 de diciembre de 2026 |
| Estado | Requerimientos aprobados |
| Alcance | Producto mínimo viable (MVP) |
| Tipo de producto | Aplicación web responsive |
| Idioma inicial | Español |

> Este documento consolida las decisiones aprobadas durante el Product Discovery. Define qué debe hacer el producto y cómo verificar su comportamiento, sin prescribir tecnologías, arquitectura, estructuras de datos ni mecanismos de implementación.

## 1. Contexto y visión

### 1.1. Contexto

El proyecto tiene como objetivo principal practicar el desarrollo de software asistido por IA mediante un ciclo completo de definición, construcción, validación, documentación y despliegue de un producto funcional. No tiene un objetivo comercial en esta etapa.

### 1.2. Problema

Los usuarios individuales necesitan organizar sus tareas personales y conocer con facilidad cuáles están pendientes, en progreso y finalizadas. Una representación visual permite identificar el estado de sus actividades sin recurrir a mecanismos avanzados de planificación.

El problema se utiliza como punto de partida del proyecto educativo; no se afirma que haya sido validado mediante investigación de mercado.

### 1.3. Visión del producto

Una aplicación web de gestión de tareas personales que permita a cada usuario organizar sus actividades y visualizar su progreso mediante un tablero Kanban privado, sencillo y adaptable a diferentes dispositivos.

### 1.4. Propuesta de valor

Seguimiento visual del progreso de las tareas mediante tres columnas de estado, con transiciones flexibles y control sobre el orden de las tarjetas.

### 1.5. Objetivos y no objetivos

- Permitir que cada usuario cree una cuenta y acceda a su propio tablero.
- Cubrir el ciclo de vida básico de las tareas personales.
- Hacer visible el progreso de las actividades.
- Ofrecer una experiencia usable, accesible y segura en computadoras, tablets y móviles.
- Practicar el desarrollo asistido por IA con requerimientos trazables y verificables.

No se busca competir comercialmente con otras aplicaciones, validar un modelo de negocio, incorporar colaboración ni alcanzar escalabilidad masiva en esta versión.

## 2. Usuarios objetivo

### 2.1. Usuario principal

Persona que desea registrar, organizar y dar seguimiento a sus propias tareas de manera individual y privada. Puede acceder a la aplicación desde distintos dispositivos.

### 2.2. Necesidades

- Registrar actividades para no olvidarlas.
- Identificar visualmente el estado de cada tarea.
- Actualizar el progreso sin restricciones de secuencia.
- Organizar las tareas dentro de cada columna según sus preferencias.
- Conservar sus datos entre sesiones y dispositivos.

### 2.3. Modelo de acceso

Existe un único tipo de usuario final: usuario individual. Cada cuenta tiene un tablero personal y privado. No existen roles de equipo, tareas compartidas ni permisos de colaboración en el MVP. Un usuario no autenticado no puede consultar ni modificar tareas privadas; un usuario con correo sin verificar tampoco puede acceder al tablero.

## 3. Alcance del MVP

### 3.1. Incluido

| Módulo | Funcionalidades |
|---|---|
| Registro | Correo, contraseña, confirmación y verificación de correo; reenvío de verificación |
| Autenticación | Inicio y cierre de sesión; recuperación de contraseña; sesiones persistentes y simultáneas |
| Tablero | Un tablero privado por usuario, tres columnas fijas y contadores |
| Tareas | Crear, visualizar, editar, eliminar con confirmación y cambiar de estado |
| Organización | Drag & Drop, selector de estado, reordenamiento manual persistente y alternativa mediante teclado |
| Experiencia | Web responsive, desplazamiento horizontal en móviles, mensajes de estados vacíos, carga, éxito y error |
| Conectividad | Operación online, tratamiento de fallos de conexión y reintentos seguros |
| Calidad | Seguridad, privacidad, accesibilidad, rendimiento y persistencia |

### 3.2. Excluido

- Múltiples tableros, colaboración, invitaciones, roles de equipo, asignación de responsables y tareas compartidas.
- Subtareas, fechas límite, prioridades, etiquetas, búsqueda, filtros, duplicación, archivado, papelera y recuperación de tareas eliminadas.
- Inicio de sesión con Google u otros proveedores, MFA, edición de perfil, eliminación de cuenta desde la aplicación, administración individual de dispositivos y sesiones, historial de actividad visible y configuración avanzada de privacidad.
- Funcionamiento offline, sincronización de cambios offline, sincronización en tiempo real y detección avanzada de conflictos.
- Aplicaciones móviles nativas, múltiples idiomas, personalización de temas y colores, tutoriales interactivos, distribución personalizable y atajos avanzados de teclado.
- Monetización, publicidad como modelo de negocio y funcionalidades comerciales.

La exclusión de la eliminación de cuenta como funcionalidad del MVP no implica que puedan ignorarse obligaciones de privacidad si se ofrece el producto a usuarios reales; estas deberán revisarse antes de una publicación abierta.

## 4. Conceptos y reglas de negocio

### 4.1. Tablero

Cada usuario dispone de un único tablero. Las columnas son fijas y se presentan en este orden: **Pendiente**, **En progreso**, **Finalizada**. Cada tarea aparece exactamente una vez, en la columna que corresponde a su estado. Cada columna muestra su cantidad de tareas.

### 4.2. Información de una tarea

| Campo | Obligatorio | Regla |
|---|---|---|
| Título | Sí | Entre 1 y 100 caracteres después de eliminar espacios iniciales y finales; no puede contener únicamente espacios; se permiten títulos duplicados |
| Descripción | No | Máximo 1.000 caracteres |
| Estado | Sí | Pendiente, En progreso o Finalizada; inicialmente Pendiente |

Cada tarea pertenece exclusivamente a su usuario. El título no constituye una identificación única. Las reglas anteriores se aplican tanto a la creación como a la edición cuando corresponda.

### 4.3. Transiciones de estado

| Desde / hacia | Pendiente | En progreso | Finalizada |
|---|---|---|---|
| Pendiente | Sin cambio | Permitido | Permitido |
| En progreso | Permitido | Sin cambio | Permitido |
| Finalizada | Permitido | Permitido | Sin cambio |

No existen transiciones obligatorias intermedias. Una tarea finalizada puede reabrirse. Seleccionar el estado actual no altera su posición. El cambio de estado y el orden correspondiente deben conservarse conjuntamente.

### 4.4. Orden de las tareas

| Acción | Resultado esperado |
|---|---|
| Crear | Añadir al final de Pendiente |
| Cambiar estado mediante selector | Añadir al final de la columna de destino |
| Cambiar estado mediante Drag & Drop | Colocar en la posición donde se suelta la tarjeta |
| Reordenar dentro de la misma columna | Conservar el nuevo orden elegido |
| Seleccionar el estado actual | Mantener la posición |
| Editar título o descripción | Mantener la posición |
| Eliminar | Retirar la tarea sin alterar el orden relativo de las restantes |
| Recargar, cerrar sesión y regresar | Recuperar el último orden guardado |
| Fallo al cambiar estado o reordenar | Recuperar el último estado y orden guardados correctamente |

### 4.5. Reglas de cuenta y sesión

- Cada correo electrónico identifica una única cuenta, sin distinguir mayúsculas y minúsculas.
- Correo, contraseña y confirmación son obligatorios durante el registro; no se solicita nombre.
- La contraseña tiene entre 15 y 128 caracteres. Se permiten caracteres especiales, sin exigirlos. La confirmación debe coincidir exactamente con la contraseña.
- El correo debe verificarse antes del acceso al tablero.
- El enlace de verificación tiene una vigencia de 24 horas; el de recuperación, de 30 minutos. Ambos son de un solo uso.
- Los reenvíos y los intentos repetidos de autenticación estarán limitados para evitar abusos.
- Las solicitudes de recuperación muestran un mensaje equivalente independientemente de que exista una cuenta asociada.
- Las sesiones persisten al recargar o cerrar el navegador; expiran al alcanzar 7 días de inactividad o 30 días desde su inicio, lo que ocurra primero.
- Se permiten sesiones simultáneas en varios dispositivos. Recuperar la contraseña invalida todas las sesiones anteriores. Cerrar sesión no elimina datos del usuario.

### 4.6. Conectividad y consistencia

La aplicación requiere conexión para realizar operaciones. Si se pierde la conexión, conserva lo ya visible y los datos introducidos en formularios abiertos, informa al usuario y deshabilita temporalmente las operaciones que requieren conexión. Al recuperarse la conexión, restablece el funcionamiento y permite reintentar sin duplicar tareas. No se confirma un guardado que no se ha completado.

Para cambios simultáneos incompatibles prevalece el último cambio guardado correctamente. Los cambios de otros dispositivos se recuperan al recargar; no se garantiza actualización en tiempo real. Una tarea eliminada no puede reaparecer mediante una edición desde una sesión desactualizada. La pérdida por sobrescritura de cambios concurrentes es una limitación aceptada del MVP, no una autorización para perder datos en operaciones ordinarias.

## 5. Flujos principales

### 5.1. Registro y acceso

1. El usuario introduce correo, contraseña y confirmación.
2. La aplicación valida la información y registra la cuenta si corresponde.
3. Envía un correo de verificación y orienta al usuario para verificarlo.
4. El usuario abre un enlace válido. Si no lo recibe o caduca, puede solicitar otro.
5. Una vez verificado y autenticado, accede a su tablero privado, inicialmente vacío.

### 5.2. Inicio y cierre de sesión

1. El usuario introduce correo y contraseña.
2. Si las credenciales son válidas y el correo está verificado, obtiene acceso al tablero.
3. Si no se cumplen las condiciones, recibe orientación o un mensaje de error apropiado.
4. Puede cerrar sesión en cualquier momento. Si la sesión expira, debe autenticarse nuevamente.

### 5.3. Recuperación de contraseña

1. Selecciona «Olvidé mi contraseña» e introduce su correo.
2. Se muestra un mensaje neutral de solicitud; si existe una cuenta, se envía un enlace.
3. Mediante un enlace válido, introduce y confirma una contraseña nueva.
4. Se actualiza la contraseña, se invalida el enlace utilizado y se invalidan las sesiones anteriores.
5. El usuario vuelve a iniciar sesión. Los requisitos de verificación de correo se mantienen.

### 5.4. Crear y gestionar una tarea

1. El usuario accede al tablero y abre el formulario de creación.
2. Introduce el título y, si desea, una descripción.
3. Si la información es válida y el guardado se completa, la tarea aparece al final de Pendiente.
4. Puede consultar, editar, cambiar de estado o reordenar la tarea.
5. Cada modificación confirmada persiste entre recargas y sesiones.

### 5.5. Eliminar una tarea

1. Solicita eliminar una tarea en cualquier estado.
2. Se muestra una confirmación que informa que la acción es irreversible.
3. Si cancela, no se produce ningún cambio. Si confirma y la operación se completa, la tarea desaparece definitivamente y se actualiza el contador.

## 6. Requerimientos funcionales y criterios de aceptación

Todos los requisitos de esta sección son obligatorios para el MVP. Los identificadores permiten vincular historias, pruebas y funcionalidades. Los criterios describen resultados observables, no mecanismos de implementación.

### 6.1. Registro y autenticación

| ID | Requerimiento | Criterios de aceptación |
|---|---|---|
| RF-01 | Registrar una cuenta | Con correo válido y disponible, contraseña de 15–128 caracteres y confirmación coincidente, se registra una cuenta y se inicia el flujo de verificación. Datos inválidos o incompletos no permiten completar el registro. |
| RF-02 | Garantizar correo único | Un correo ya asociado a una cuenta no permite crear otra, incluso si cambia su capitalización. |
| RF-03 | Verificar correo | Un enlace válido de un solo uso permite verificar la cuenta dentro de 24 horas. Un enlace vencido o consumido no permite verificar de nuevo. |
| RF-04 | Reenviar verificación | El usuario sin verificar puede solicitar un nuevo correo si no recibió el anterior o expiró; se informa sobre el resultado y se aplican límites de abuso. |
| RF-05 | Iniciar sesión | Credenciales válidas y correo verificado habilitan el tablero. Credenciales inválidas se rechazan sin exponer datos sensibles. El correo no verificado no obtiene acceso y recibe orientación para verificarlo. |
| RF-06 | Cerrar sesión | Al cerrar sesión se invalida la sesión correspondiente; el tablero privado deja de estar accesible con esa sesión. Las tareas se conservan. |
| RF-07 | Solicitar recuperación | Una solicitud válida muestra un mensaje equivalente para correos registrados y no registrados; el envío se realiza si existe una cuenta y se respetan límites de abuso. |
| RF-08 | Restablecer contraseña | Un enlace válido de un solo uso permite guardar una contraseña nueva que cumple las reglas y coincide con la confirmación. Los enlaces vencidos o usados se rechazan. La contraseña anterior y las sesiones anteriores dejan de permitir el acceso. |
| RF-09 | Mantener sesión persistente | Una sesión vigente conserva el acceso tras recargar o cerrar el navegador. No se exige una opción «Recordarme». |
| RF-10 | Expirar sesión | Tras 7 días de inactividad o 30 días desde el inicio de sesión, lo que ocurra primero, se exige un nuevo inicio de sesión. |
| RF-11 | Permitir múltiples dispositivos | El usuario puede mantener sesiones válidas simultáneas en distintos dispositivos; recuperar la contraseña las invalida todas. |
| RF-12 | Restringir acceso al tablero | Sin autenticación válida o sin correo verificado, no se puede consultar ni modificar el tablero ni sus tareas. Una sesión vencida o invalidada no permite operaciones privadas. |

### 6.2. Tablero y tareas

| ID | Requerimiento | Criterios de aceptación |
|---|---|---|
| RF-13 | Disponer de tablero privado | Cada usuario autenticado y verificado accede a un único tablero con las tres columnas fijas en el orden definido. No puede visualizar ni gestionar tareas ajenas. |
| RF-14 | Visualizar tareas | Se muestran las tareas propias en sus columnas y posiciones guardadas. El usuario puede consultar título, descripción cuando exista y estado. |
| RF-15 | Crear tareas | Una tarea válida y guardada aparece al final de Pendiente; su contador aumenta. Títulos duplicados son aceptados. |
| RF-16 | Validar información | Se aplica el recorte de espacios externos del título; título vacío, solo espacios o superior a 100 caracteres y descripción superior a 1.000 se rechazan con mensajes claros. Una descripción ausente es válida. |
| RF-17 | Editar tareas | Se puede editar el título y la descripción en cualquiera de los tres estados. El cambio persiste sin alterar el estado ni la posición. Las entradas inválidas no reemplazan los datos guardados. |
| RF-18 | Eliminar tareas | Se solicita confirmación indicando que no puede deshacerse. Cancelar conserva la tarea; confirmar y guardar la elimina definitivamente, en cualquier estado. |
| RF-19 | Cambiar estado con selector | Cualquiera de los otros dos estados puede seleccionarse. La tarea aparece al final de la columna de destino al completarse la operación; los contadores se actualizan. Elegir el mismo estado no cambia la posición. |
| RF-20 | Cambiar estado con Drag & Drop | Al mover una tarjeta entre columnas se aplica el nuevo estado y la posición elegida. Se permite cualquier transición, incluida la reapertura. Si la operación no se guarda, se recupera el último estado y orden confirmados. |
| RF-21 | Reordenar tareas | El usuario puede cambiar el orden dentro de cada columna, mediante Drag & Drop y una alternativa operable por teclado. El estado no cambia. El orden persiste después de recargar o iniciar sesión de nuevo. |
| RF-22 | Mantener consistencia del tablero | Cada tarea aparece en una única columna. Las modificaciones confirmadas mantienen el orden acordado; una tarea eliminada no vuelve a aparecer tras una edición desactualizada. |
| RF-23 | Mostrar contadores | Cada columna muestra el número de tareas que contiene, incluido cero; las cifras se actualizan según el estado efectivo del tablero. |
| RF-24 | Presentar estados vacíos | Las columnas sin tareas muestran mensajes de orientación. El tablero de una cuenta nueva no contiene tareas de ejemplo y permite crear la primera tarea. |
| RF-25 | Adaptar tablero a móviles | En pantallas pequeñas se conserva el tablero con desplazamiento horizontal. El selector permite cambiar estados sin depender del gesto de arrastrar. |

### 6.3. Errores y conectividad

| ID | Requerimiento | Criterios de aceptación |
|---|---|---|
| RF-26 | Informar de la pérdida de conexión | Al detectarla, se muestra un aviso y se mantienen las tareas ya visibles. No se garantiza la consulta sin conexión tras recargar. |
| RF-27 | Restringir operaciones offline | Mientras no haya conexión, las operaciones que requieren conexión se deshabilitan y no se presentan como guardadas. Los formularios abiertos conservan lo introducido. |
| RF-28 | Recuperar el funcionamiento | Al volver la conexión se habilitan las operaciones y se permite reintentar los cambios fallidos. No existe una cola offline de sincronización automática. |
| RF-29 | Gestionar errores y reintentos | Si una operación falla o su confirmación no llega, se informa al usuario; reintentar una misma creación no genera tareas duplicadas por el reintento. La duplicación intencional de títulos sigue permitida. |
| RF-30 | Restaurar movimientos fallidos | Si no se guarda un cambio de estado o posición, el tablero recupera el último estado y orden confirmados y comunica el fallo. |
| RF-31 | Resolver cambios concurrentes | Ante modificaciones incompatibles de una tarea desde dos dispositivos, prevalece la última guardada correctamente; recargar muestra los datos actualizados. |
| RF-32 | Proteger tareas eliminadas | Una edición de una tarea ya eliminada desde otro dispositivo no la recrea. La aplicación informa que no está disponible y permite actualizar el tablero. |
| RF-33 | Comunicar resultados | Las operaciones muestran retroalimentación clara de carga, éxito y error; no se comunica éxito de guardado antes de su confirmación. |

## 7. Requerimientos no funcionales

### 7.1. Rendimiento

| ID | Requerimiento | Objetivo aprobado |
|---|---|---|
| REN-01 | Carga inicial del tablero | Máximo 3 segundos |
| REN-02 | Creación de tarea | Máximo 1 segundo |
| REN-03 | Edición de tarea | Máximo 1 segundo |
| REN-04 | Eliminación de tarea | Máximo 1 segundo |
| REN-05 | Cambio de estado | Máximo 1 segundo |
| REN-06 | Reordenamiento de tarjetas | Respuesta visual inmediata, sin confundirla con confirmación de guardado |
| REN-07 | Capacidad de referencia | 500 tareas por usuario, sin constituir un límite obligatorio |
| REN-08 | Indicadores de carga | Mostrar retroalimentación cuando una operación no sea inmediata |

Los tiempos se evalúan en condiciones normales de conectividad y con carga representativa. Para las operaciones de guardado se considera el intervalo entre la acción del usuario y la confirmación observable; para la carga inicial, hasta que el tablero esté disponible para su uso. El entorno de prueba, dispositivos de referencia, conectividad y metodología estadística se concretarán en el plan de pruebas, sin cambiar los objetivos aprobados.

### 7.2. Seguridad y privacidad

| ID | Requerimiento | Verificación esperada |
|---|---|---|
| SEG-01 | Aislamiento de tareas por usuario | Una cuenta no obtiene datos ni modifica tareas de otra, incluso mediante solicitudes directas. |
| SEG-02 | Protección de contraseñas | Las contraseñas no se almacenan ni exponen como texto plano. |
| SEG-03 | Comunicación cifrada | La comunicación de la aplicación está protegida mediante cifrado. |
| SEG-04 | Sesión válida para operaciones privadas | Se rechazan operaciones privadas sin una sesión autorizada y válida. |
| SEG-05 | Prevención de abuso | Los intentos repetidos de inicio de sesión y envíos de correo están limitados. |
| SEG-06 | Validación de datos | Se rechazan datos inválidos independientemente de cómo se suministren. |
| SEG-07 | Errores seguros | Los mensajes no exponen detalles internos ni información sensible. |
| SEG-08 | Protección de secretos en registros | No aparecen credenciales ni enlaces de recuperación en registros de actividad. |
| SEG-09 | Invalidación de sesiones | Las sesiones expiradas o invalidadas no permiten acceso a información privada. |
| SEG-10 | Privacidad publicitaria | No se comparten datos personales con terceros con fines publicitarios. |

### 7.3. Usabilidad y accesibilidad

| ID | Requerimiento | Verificación esperada |
|---|---|---|
| UX-01 | Interfaz intuitiva y consistente | Los controles y mensajes conservan patrones coherentes en los flujos principales. |
| UX-02 | Acciones disponibles desde el tablero | Crear, consultar, editar, eliminar, cambiar estado y reordenar son accesibles desde el tablero. |
| UX-03 | Validaciones claras | Los errores identifican el campo y orientan al usuario para corregirlo. |
| UX-04 | Retroalimentación visual | Se informa del éxito o fallo de las acciones sin depender exclusivamente del color. |
| UX-05 | Diseño responsive | Los flujos principales pueden completarse en computadoras, tablets y móviles. |
| UX-06 | Estados distinguibles | Las columnas y estados se identifican con texto, además de cualquier tratamiento visual. |
| UX-07 | Operación mediante teclado | Los flujos principales, cambio de estado y reordenamiento pueden realizarse sin ratón. |
| UX-08 | Contraste adecuado | Los textos y controles se distinguen de sus fondos en las vistas principales. |
| UX-09 | Compatibilidad con lectores de pantalla | Los controles, campos, estados y mensajes relevantes pueden interpretarse mediante lectores de pantalla. |
| UX-10 | Idioma español | Los textos, formularios, mensajes y correos del producto están inicialmente en español. |

No se ha aprobado una certificación formal de accesibilidad ni una matriz específica de navegadores. Se deberá concretar la verificación de estos criterios cualitativos durante la planificación de pruebas.

## 8. Historias de usuario

| ID | Como usuario… | Quiero… | Para… | Requisitos relacionados |
|---|---|---|---|---|
| HU-01 | Visitante | Registrarme y verificar mi correo | Disponer de una cuenta privada | RF-01–04 |
| HU-02 | Usuario registrado | Iniciar y cerrar sesión | Acceder a mis tareas de forma segura | RF-05–06, RF-12 |
| HU-03 | Usuario que olvidó su contraseña | Recuperarla | Volver a acceder a mis tareas | RF-07–08 |
| HU-04 | Usuario autenticado | Mantener mi sesión y acceder desde varios dispositivos | Evitar autenticaciones innecesarias | RF-09–11 |
| HU-05 | Usuario nuevo | Encontrar un tablero vacío con orientación | Saber cómo comenzar | RF-13, RF-24 |
| HU-06 | Usuario autenticado | Crear una tarea con título y descripción opcional | Registrar una actividad | RF-15–16 |
| HU-07 | Usuario autenticado | Visualizar mis tareas y sus cantidades por estado | Conocer mi progreso | RF-13–14, RF-23 |
| HU-08 | Usuario autenticado | Editar una tarea | Mantener su información actualizada | RF-16–17 |
| HU-09 | Usuario autenticado | Eliminar una tarea con confirmación | Quitar actividades que ya no necesito | RF-18 |
| HU-10 | Usuario autenticado | Cambiar libremente el estado de una tarea | Reflejar su progreso real | RF-19–20 |
| HU-11 | Usuario autenticado | Reordenar tarjetas y conservar su posición | Organizar el trabajo a mi manera | RF-21–22 |
| HU-12 | Usuario móvil o que utiliza teclado | Gestionar tareas sin depender de arrastrar tarjetas con un ratón | Utilizar la aplicación de forma accesible | RF-19, RF-21, RF-25, UX-05–09 |
| HU-13 | Usuario con conexión inestable | Recibir avisos y reintentar sin duplicar tareas | Evitar perder trabajo o creer que se guardó sin confirmación | RF-26–30, RF-33 |
| HU-14 | Usuario de varios dispositivos | Consultar el último estado guardado | Mantener mis tareas actualizadas | RF-31–32 |

## 9. Escenarios de aceptación de extremo a extremo

Los siguientes escenarios complementan los criterios individuales de la sección 6.

| ID | Dado / Cuando | Entonces |
|---|---|---|
| CA-01 | Una persona sin cuenta se registra correctamente, verifica el correo e inicia sesión | Accede a un tablero privado con tres columnas vacías, contadores en cero y orientación. |
| CA-02 | Una cuenta no ha verificado el correo e intenta acceder al tablero | No obtiene acceso y puede continuar el proceso de verificación. |
| CA-03 | Un usuario solicita verificar un correo mediante un enlace vencido o ya usado | No se acepta el enlace; se orienta al usuario según corresponda. |
| CA-04 | Una cuenta solicita recuperar contraseña y completa el flujo con un enlace válido | Puede iniciar sesión con la nueva contraseña; la anterior y las sesiones antiguas ya no funcionan. |
| CA-05 | Dos cuentas distintas existen y una intenta consultar o modificar una tarea de la otra | No obtiene acceso a la tarea ni se produce modificación alguna. |
| CA-06 | Pendiente contiene tareas y el usuario crea otra con datos válidos | La nueva tarea aparece al final; el orden previo permanece y el contador aumenta. |
| CA-07 | El usuario intenta crear tareas con título vacío, solo espacios, 101 caracteres o descripción de 1.001 caracteres | Se rechaza cada entrada inválida; el tablero conserva sus datos. |
| CA-08 | El usuario introduce un título de 100 caracteres válidos o una descripción de 1.000 caracteres | Se aceptan dichos valores límite. |
| CA-09 | Se crea una tarea con un título ya utilizado | Se conserva la tarea anterior y aparece una nueva tarea distinta. |
| CA-10 | Una tarea pendiente se finaliza directamente y posteriormente se reabre | Ambas transiciones se guardan sin necesidad de pasar por estados intermedios. |
| CA-11 | El usuario cambia el estado mediante selector y luego mueve otra tarjeta mediante Drag & Drop | La primera queda al final del destino; la segunda ocupa la posición elegida. |
| CA-12 | El usuario reordena tareas, edita una y selecciona su estado actual | El orden manual permanece tras la edición y la selección del mismo estado, incluso tras recargar. |
| CA-13 | El usuario solicita eliminar una tarea y cancela | La tarea y su posición se conservan. Si confirma posteriormente y se guarda, desaparece definitivamente. |
| CA-14 | El usuario pierde la conexión mientras completa un formulario | Se informa de la desconexión, se mantiene lo introducido y no se afirma que se guardó. Al reconectar puede reintentar. |
| CA-15 | Una creación queda sin confirmación y el usuario reintenta esa misma operación | El resultado no contiene dos tareas por un único intento lógico de creación. |
| CA-16 | Un movimiento o reordenamiento no se guarda | Se recuperan el estado y el orden confirmados y se informa el error. |
| CA-17 | Dos dispositivos modifican de forma incompatible la misma tarea | Al recargar se observa el último cambio guardado correctamente. |
| CA-18 | Una tarea se elimina en un dispositivo y otro intenta editarla desde una vista desactualizada | La tarea no reaparece; se informa que ya no está disponible. |
| CA-19 | El usuario cierra el navegador y regresa con sesión vigente | Accede a los datos guardados sin autenticarse nuevamente. |
| CA-20 | Una sesión supera los límites de inactividad o duración aprobados | Se deniega el acceso privado hasta iniciar sesión nuevamente. |
| CA-21 | El usuario accede desde un móvil | Puede recorrer horizontalmente las columnas y completar los flujos de tareas, incluido el cambio de estado mediante selector. |
| CA-22 | El usuario navega mediante teclado y lector de pantalla | Puede identificar los controles y completar las acciones principales, incluido el reordenamiento, sin depender de colores ni arrastre con ratón. |
| CA-23 | Se evalúa el tablero con la carga representativa de 500 tareas | Se conservan la corrección de datos y el funcionamiento; se verifican los objetivos de rendimiento en el entorno de prueba definido. |

## 10. Riesgos, supuestos y mitigaciones

| ID | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R-01 | Acceso a tareas de otros usuarios | Crítico | Aislar datos por usuario y probar accesos no autorizados. |
| R-02 | Robo de credenciales o sesiones | Crítico | Aplicar los requisitos de autenticación, protección de secretos, expiración e invalidación. |
| R-03 | Pérdida de datos en operaciones ordinarias | Alto | Confirmar guardados, verificar persistencia y tratar errores de forma segura. |
| R-04 | Crecimiento excesivo del alcance | Alto | Mantener las exclusiones aprobadas y revisar cualquier cambio de alcance. |
| R-05 | Eliminación accidental | Alto | Confirmación explícita de acción irreversible. |
| R-06 | Abuso de autenticación, correos o manipulación de entradas | Alto | Limitar intentos y envíos; validar entradas; proteger información sensible. |
| R-07 | Sobrescritura por cambios concurrentes | Medio | Aplicar último cambio guardado y evitar que las ediciones recreen tareas eliminadas. Riesgo residual aceptado. |
| R-08 | Pérdida de conectividad | Medio | Avisos, conservación de formularios abiertos, recuperación de estado y reintentos sin duplicación. |
| R-09 | Dificultad de usar Kanban en móviles | Medio | Desplazamiento horizontal y selector de estado; alternativa accesible al arrastre. |
| R-10 | Correos de verificación o recuperación no recibidos | Medio | Reenvío o nueva solicitud, mensajes orientativos y tratamiento de expiración. |
| R-11 | Sesión persistente en equipo compartido | Medio | Cierre manual de sesión y límites de vigencia aprobados. |
| R-12 | Acumulación de tareas en un único tablero | Medio | Evaluar capacidad de referencia y mantener orden manual; múltiples tableros y filtros quedan fuera. |
| R-13 | Rendimiento variable por red o dispositivo | Medio | Medir en condiciones representativas, mostrar carga y evitar optimizaciones prematuras. |

Los riesgos R-01 a R-10 consolidan los temas tratados en la definición; R-11 a R-13 explicitan limitaciones ya discutidas. Las clasificaciones de impacto son orientativas, no mediciones empíricas.

### 10.1. Supuestos y limitaciones aceptadas

- El producto tiene un propósito educativo, no una demanda de mercado validada.
- Un tablero y tres estados fijos son suficientes para el MVP.
- El usuario dispone de acceso a Internet para gestionar tareas y de un correo al que puede acceder.
- El uso individual permite aceptar el último cambio guardado ante conflictos concurrentes.
- No se promete recuperar tareas eliminadas por el usuario.
- El proyecto no requiere sincronización en tiempo real, uso offline ni funcionalidades comerciales.

## 11. Criterios de éxito y definición de MVP completado

### 11.1. Funcionales

- Es posible completar el flujo de registro, verificación e inicio de sesión.
- Las cinco operaciones principales sobre las tareas funcionan correctamente.
- Los estados, el orden y la información guardada persisten entre sesiones.
- La recuperación de contraseña y la invalidación de sesiones funcionan.
- Los flujos principales funcionan en computadoras, tablets y móviles.

### 11.2. Calidad

- El 100 % de los requisitos obligatorios satisface sus criterios de aceptación en los escenarios acordados.
- No existen errores críticos de seguridad ni errores que impidan completar los flujos principales.
- No existe pérdida de datos en los escenarios ordinarios evaluados; la eliminación confirmada y la sobrescritura concurrente acordada no se consideran fallos por sí mismas.
- Se cumplen los objetivos de rendimiento en las condiciones de prueba definidas.
- Se comprueba el aislamiento de las cuentas, la persistencia de datos y la accesibilidad de los flujos principales.

### 11.3. Aprendizaje

- Completar un ciclo de desarrollo asistido por IA.
- Mantener trazabilidad entre requerimientos, funcionalidades y pruebas.
- Validar el comportamiento del producto mediante pruebas.
- Obtener un producto funcional, documentado y desplegado.

No se establecen metas de ingresos, usuarios activos, crecimiento o rentabilidad.

## 12. Registro de decisiones secundarias aprobadas

Las siguientes decisiones recibieron aprobación final junto con el alcance y los requerimientos del MVP.

| ID | Decisión | Trazabilidad |
|---|---|---|
| DP-01 | Expiración tras 7 días de inactividad | RF-10 |
| DP-02 | Duración máxima de sesión de 30 días | RF-10 |
| DP-03 | Sesiones simultáneas en distintos dispositivos | RF-11 |
| DP-04 | Identificación de correos sin distinguir mayúsculas y minúsculas | RF-02 |
| DP-05 | Contador de tareas en cada columna | RF-23 |
| DP-06 | Una edición desactualizada no recrea una tarea eliminada | RF-32 |
| DP-07 | Conservación de datos de formularios abiertos ante desconexión | RF-27 |
| DP-08 | Reintentos ante fallos sin duplicar tareas | RF-29 |
| DP-09 | Seleccionar el estado actual no altera la posición | RF-19 |
| DP-10 | Editar título o descripción no altera la posición | RF-17 |
| DP-11 | Restauración del último estado y orden guardados ante fallo de movimiento | RF-20, RF-30 |

## 13. Aspectos no especificados y gestión de cambios

No quedan decisiones bloqueantes de alcance pendientes de aprobación en la revisión final. Los siguientes detalles no fueron fijados expresamente durante el Product Discovery y no deben interpretarse como nuevas decisiones aprobadas:

- Umbrales numéricos y ventanas exactas para limitar intentos de autenticación y envíos de correo.
- Conducta exacta de enlaces de verificación anteriores aún vigentes al emitir uno nuevo (siempre respetando su expiración y uso único).
- Condiciones cuantitativas del entorno de pruebas de rendimiento, compatibilidad específica de navegadores y criterios cuantitativos de contraste.
- Nombre comercial, identidad visual, diseño detallado de pantallas y textos definitivos.
- Políticas operativas de conservación, eliminación de datos y atención de solicitudes de privacidad, especialmente si se abre el producto a usuarios reales.
- Procedimiento específico de resolución de modificaciones concurrentes de orden que afecten varias tarjetas; debe preservar la unicidad de cada tarea y la consistencia del tablero.

Estos detalles se precisarán cuando corresponda. Si su resolución cambia el comportamiento aprobado, deberá consultarse y actualizarse el PRD antes de considerar la modificación parte del alcance. Los criterios de aceptación de este documento son una formalización del comportamiento acordado; no representan una ejecución real de pruebas.

## 14. Aprobación y próximos pasos

La revisión final del alcance, los requerimientos, los riesgos, los criterios de éxito y las decisiones DP-01 a DP-11 fue aprobada por el responsable del producto el 1 de diciembre de 2026.

El PRD constituye la referencia funcional del MVP. A partir de esta versión se podrá iniciar una etapa separada de planificación del desarrollo, diseño de experiencia, definición técnica y estrategia de pruebas. No se incorporan aquí decisiones de implementación ni código.

**Fin del documento.**
