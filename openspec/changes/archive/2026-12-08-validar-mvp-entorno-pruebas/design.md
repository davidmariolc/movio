# Diseño de la validación

## Contexto

CI separa las verificaciones de API, web e imagen Docker. El recorrido integrado usa Chromium, PostgreSQL y Mailpit. La configuración de Playwright fija Chromium y el caso que reabre un perfil usa ese motor directamente. La suite del tablero ya cubre un viewport móvil de 390 × 844, axe en algunos estados, reconexión y concurrencia. El archivo de evidencia del paso 6 registra 76 pruebas de API, 27 de web y 10 de Chromium sobre su revisión. Estos resultados identifican cobertura reutilizable. [CI](../../../../.github/workflows/ci.yml) · [Configuración de Playwright](../../../../tests/e2e/playwright.config.ts) · [Evidencia del paso 6](../2026-12-07-resolver-desconexion-reintentos-y-concurrencia/tasks.md)

## Objetivos y límites

- Hacer reproducible la ejecución contra una revisión identificada de Movio y permitir revisar el resultado de cada criterio sin consultar salidas que contengan secretos.
- Usar las rutas normales del navegador y de la API para los recorridos. Reservar el reloj controlado y la inyección de fallos de persistencia para las suites de integración que ya los usan.
- Limitar los artefactos de esta etapa a pruebas, procedimiento y evidencia. La configuración operativa del dominio, la entrega real de correo y la publicación se verifican en el paso 8. [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md#estrategia-de-pruebas)

## Decisiones

### Entorno aislado y revisión evaluada

Usar el entorno de pruebas aislado previsto en la arquitectura si está disponible para la revisión evaluada y admite correo controlado. Preparar una ejecución reproducible con la imagen Docker del mismo commit, PostgreSQL real migrado a `head` y Mailpit según la secuencia del job `runtime`. La instancia Docker aislada sirve también para ejecutar y diagnosticar comprobaciones si falta acceso al entorno alojado. Registrar origen, commit y digest de imagen, versiones, recursos del servicio, host de medición y configuración relevante sin valores sensibles. Si la ejecución usa un entorno distinto del objetivo, registrar las diferencias y dejar pendientes los criterios que dependan de esas condiciones.

Comprobar la web y la API bajo el mismo origen. Para SEG-03 ejecutar contra un origen HTTPS de pruebas con certificado válido para el cliente, comprobar el canal y el atributo `Secure` de la cookie, y conservar solo el resultado. Usar el HTTPS del entorno alojado o un proxy TLS de pruebas con una CA de confianza para el cliente y el `APP_ORIGIN` correspondiente. El perfil HTTP de CI permite la regresión funcional local. La comprobación de HTTPS seguirá pendiente hasta obtener evidencia en el perfil HTTPS. [Arquitectura](../../../../docs/ARCHITECTURE.md#despliegue) · [Contrato de sesión](../../../../docs/ARCHITECTURE.md#identidad-y-contratos-de-la-api)

Usar bases o esquemas desechables para las suites aisladas y cuentas y tareas sintéticas por ejecución. Mantener separadas la carga de rendimiento, la prueba de umbrales de correo y autenticación y los recorridos ordinarios. Ejecutar los proyectos de navegador secuencialmente cuando compartan Mailpit y restablecer los datos y contadores de prueba entre proyectos si comparten dirección de origen. Los umbrales de la prueba dedicada serán los configurados para el MVP. Eliminar únicamente los datos y recursos desechables creados para la ejecución.

### Matriz de navegadores y accesibilidad

Mantener Chromium como proyecto de CI. Habilitar la matriz local o de aceptación mediante una selección explícita de proyectos. Usar el motor activo al reabrir el perfil persistente y comprobar que se ejecutan los recorridos de cuenta que requieren Mailpit.

| Cobertura | Configuración de prueba | Recorrido |
|---|---|---|
| Escritorio | Playwright con Chromium, Firefox y WebKit | Registro, enlace de verificación y acceso, recuperación y cierre de sesión, sesión persistente, consulta y gestión de tareas, arrastre, selector, reordenamiento y persistencia. Repetir también la desconexión y la concurrencia que ya cubre la suite. |
| Tablet y móvil | Playwright con viewport de tablet de 768 × 1024 y de móvil de 390 × 844. Recorrido táctil manual en un móvil disponible. | Acceso y gestión de tareas, desplazamiento horizontal de las columnas, confirmación de borrado y cambio de estado mediante selector. Registrar el modelo y el navegador del móvil. |
| Teclado y tecnologías de asistencia | Safari con VoiceOver en macOS y teclado sin ratón. axe en las vistas y estados representativos. | Etiquetas y errores de formulario, orden y visibilidad del foco, retorno del foco en diálogos, lectura de columnas, tarjetas y estados, operación del selector y de «Subir» y «Bajar», y anuncios de espera, desconexión, éxito y error. Revisar contraste del texto, controles y foco en las vistas principales, con mediciones cuando corresponda. |

Registrar el navegador y su versión, el tamaño de viewport, el sistema, la modalidad de entrada y los casos ejecutados. Un fallo de acceso al dispositivo o a Safari con VoiceOver se registra como pendiente para el criterio correspondiente. WebKit automatizado aporta una cobertura distinta de esa revisión manual.

### Rendimiento observable

Preparar una cuenta dedicada con 500 tareas identificables y un orden conocido, repartidas en 167 Pendiente, 167 En progreso y 166 Finalizada. Verificar antes y después del recorrido que los contadores coinciden con las tarjetas, cada ID aparece una sola vez y el contenido y el orden esperado persisten al recargar. Reponer el estado de la muestra fuera de la ventana medida antes de cada repetición para mantener comparables las mediciones de alta, edición, borrado, cambio de estado y orden.

Usar Chromium para el muestreo con un perfil de escritorio de 1280 × 800 y uno móvil de 390 × 844 con emulación documentada. Aplicar 10 Mbps de bajada, 3 Mbps de subida y 120 ms de latencia de ida y vuelta. Comprobar el perfil de red efectivo antes de medir y mantener el servicio caliente. Para la carga inicial usar caché HTTP fría y una sesión ya válida. Ejecutar 20 muestras válidas por operación y perfil, 240 en total, incluida la carga inicial y el reordenamiento.

| Medición | Inicio y fin observables | Criterio de prueba |
|---|---|---|
| Carga inicial | Inicio de navegación hasta que las columnas y tarjetas estén disponibles y el tablero permita actuar. | Cada muestra válida en un máximo de 3 s. |
| Creación, edición, borrado y cambio de estado | Activación del guardado, confirmación de borrado o selección de estado hasta la confirmación observable en la interfaz. | Cada muestra válida en un máximo de 1 s por acción. |
| Reordenamiento | Activación de «Subir» o «Bajar» hasta que el orden provisional sea visible. Verificar por separado que el éxito se comunica al confirmarse el guardado. | Objetivo de prueba de 100 ms para la respuesta visual. |

Medir en el navegador con reloj monotónico y marcas cercanas al evento de usuario y a la actualización visible. Registrar las muestras individuales, p95 por rango más cercano y máximo por operación y perfil. Documentar cada medición inválida por problemas de instrumentación o entorno y repetirla. Una muestra válida sobre el umbral cuenta como incumplimiento. Un indicador de espera y el éxito posterior se comprueban además con respuestas controladas para REN-08. [Metodología de rendimiento](../../../../docs/IMPLEMENTATION_PLAN.md#rendimiento) · [Objetivos REN](../../../../PRD.md#71-rendimiento)

### Trazabilidad y criterio de cierre

Crear `evidencia.md` junto a las tareas en la fase de ejecución. Registrar una fila por identificador de RF-01 a RF-33, SEG-01 a SEG-10, UX-01 a UX-10, REN-01 a REN-08 y CA-01 a CA-23. Cada fila identifica el caso o recorrido concreto, el perfil aplicable, el resultado (`aprobado`, `falló`, `pendiente`) y el enlace o referencia a evidencia sanitizada, junto al defecto si corresponde. Una prueba puede respaldar varios criterios y un criterio puede necesitar varias comprobaciones. Completar el informe de la revisión con resultados de suites, matriz de navegadores, notas de accesibilidad, seguridad y muestras de rendimiento.

El cierre exige evidencia favorable para los 84 identificadores y sus condiciones aplicables, recorridos principales aprobados en la matriz, ausencia de defectos bloqueantes o críticos de seguridad abiertos y resultados de rendimiento dentro del criterio establecido. Si se corrige un defecto, volver a ejecutar el caso y sus regresiones pertinentes sobre la revisión corregida. Una omisión, un fallo o una ejecución en condiciones insuficientes se refleja como pendiente o fallo, según corresponda, y deja el paso abierto. [Definición de MVP completado](../../../../PRD.md#11-criterios-de-éxito-y-definición-de-mvp-completado)

## Riesgos y mitigaciones

- El límite por IP y el volumen de correos pueden interferir con los recorridos al combinar motores. Usar cuentas únicas, entornos aislados y ejecución secuencial donde se compartan servicios.
- Las pruebas de reloj controlado y la evidencia histórica del paso 6 pueden cubrir reglas que el recorrido integrado no reproduce con el reloj real. Registrar el tipo de evidencia y ejecutar nuevamente esas suites contra la revisión evaluada.
- Las capturas de correos, cabeceras, trazas y registros pueden incluir enlaces o cookies de sesión. Guardar resúmenes y mediciones sanitizados. Revisar que las evidencias excluyan contraseñas, cookies, tokens, enlaces sensibles y valores de configuración secretos.
