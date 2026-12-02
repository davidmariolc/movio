# Plan de implementación de Movio

El plan organiza la implementación incremental de Movio. El [PRD](../PRD.md) define la aceptación del MVP y la [arquitectura técnica](ARCHITECTURE.md) establece el diseño de referencia. El progreso y la evidencia de cada cambio se registran en OpenSpec.

## Tareas y criterios de aceptación

### 1. Preparar la base del proyecto

Preparar la estructura por funcionalidades de la API y la web, la estructura de pruebas, el entorno local y la integración continua. Gestionar dependencias con uv y pnpm, y preparar la carga de variables de entorno y del `.env` local con Pydantic Settings. Incorporar [Ultracite con Oxlint y Oxfmt](ARCHITECTURE.md#calidad-del-frontend) al frontend.

**Aceptación.** La estructura base sigue la organización por funcionalidades de la arquitectura. Un checkout limpio levanta web, API y PostgreSQL local. Alembic migra una base vacía. CI comprueba lint, formato y tipos con Ruff y Pyright en la API y ejecuta las comprobaciones requeridas del frontend. La imagen Docker de producción sirve la aplicación y la API bajo el mismo origen.

**Verificación de Ultracite.** Una infracción de lint o formato hace fallar `check`. `fix` corrige una infracción que admite corrección segura. Un error de tipos hace fallar `typecheck`. Guardar un TSX en VS Code produce el mismo resultado que la CLI.

**CI del frontend.** Ejecutar `pnpm install --frozen-lockfile` desde `apps/web` y exigir `check`, `typecheck`, pruebas y compilación en cada solicitud de cambios y en la rama vinculada al despliegue. Reservar `fix` para el flujo local. [Instalación con pnpm](https://pnpm.io/cli/install)

### 2. Entregar registro, verificación e inicio de sesión

Implementar los formularios en español, el correo de verificación, el reenvío y la protección del tablero y la API.

**Aceptación.** El correo es único sin distinguir mayúsculas. El servidor exige contraseña de 15 a 128 caracteres y confirmación exacta. Un enlace vigente sirve una sola vez dentro de 24 horas. Tras un reenvío, el primer enlace vigente que se use verifica la cuenta e invalida los demás. Una cuenta pendiente queda bloqueada en la pantalla del tablero y en la API.

**Trazabilidad.** RF-01–05, RF-12, CA-01–03.

### 3. Completar sesiones y recuperación

Agregar cierre de sesión, caducidad, recuperación de contraseña y límites de abuso.

**Aceptación.** La sesión persiste al cerrar y reabrir el navegador. Cerrar sesión invalida solo la sesión correspondiente. Se verifican los límites de 7 días de inactividad y 30 días de duración. La solicitud de recuperación muestra un mensaje equivalente para correos registrados y desconocidos. El enlace de recuperación caduca en 30 minutos y sirve una sola vez. Tras restablecer la contraseña, la anterior falla y dos sesiones previas dejan de funcionar. Los límites de abuso son efectivos y los registros excluyen credenciales y enlaces sensibles.

**Trazabilidad.** RF-06–12, CA-04, CA-19–20, SEG-05, SEG-08, SEG-09.

### 4. Entregar el tablero y la gestión de tareas

Construir las tres columnas, los contadores, estados vacíos y flujos de consulta, creación, edición y eliminación.

**Aceptación.** Una cuenta nueva ve tres columnas vacías con orientación y contadores en cero. Crear añade al final de Pendiente y los títulos duplicados se admiten. Se prueban los límites del título y la descripción. Editar conserva estado y posición. Cancelar un borrado conserva la tarjeta y confirmar la elimina definitivamente. Los datos persisten tras recargar. Las peticiones directas de dos cuentas comprueban el aislamiento de lectura y escritura.

**Trazabilidad.** RF-13–18, RF-23–24, CA-05–09, CA-13, SEG-01.

### 5. Entregar selector, arrastre y reordenamiento accesible

Habilitar el movimiento entre columnas, el reordenamiento dentro de cada columna y los controles equivalentes mediante teclado.

**Aceptación.** Funcionan las seis transiciones, incluida la reapertura, y el movimiento a una columna vacía. El selector añade al final y elegir el estado actual conserva la posición. El arrastre y los botones «Subir» y «Bajar» conservan el nuevo orden tras recargar. En móvil se recorren las columnas horizontalmente y puede cambiarse el estado mediante el selector.

**Trazabilidad.** RF-19–25, CA-10–12, CA-21–22.

### 6. Resolver desconexión, reintentos y concurrencia

Completar la recuperación de errores y probar fallos de escritura y ediciones simultáneas.

**Aceptación.** Se induce un fallo antes de confirmar la transacción y se simula una pérdida de respuesta después de confirmarla. La web conserva las tarjetas visibles y los formularios, avisa de la desconexión y deshabilita las operaciones en línea. El reintento manual de una creación con respuesta perdida produce una sola tarjeta. El tablero restaura el orden confirmado si falla un movimiento. Dos dispositivos comprueban la última escritura guardada, el `409` con opción de actualizar y repetir si desaparece la referencia, y el rechazo de una edición tras un borrado. La interfaz informa de carga, éxito y error según el resultado observado.

**Trazabilidad.** RF-22, RF-26–33, CA-14–18.

### 7. Validar el MVP en el entorno de pruebas

Ejecutar la estrategia de pruebas, medir rendimiento y reunir evidencia de aceptación.

**Aceptación.** Cada requisito RF, SEG, UX y REN y cada escenario CA del PRD se vincula con una prueba o evidencia manual. Se completan los recorridos de la matriz de navegadores y se comprueban accesibilidad, aislamiento de cuentas, persistencia y rendimiento con 500 tareas. Los flujos principales pasan sin defectos bloqueantes y se resuelven los errores críticos de seguridad antes de publicar.

**Trazabilidad.** CA-01–23 y objetivos de las secciones 7 y 11 del PRD.

### 8. Abrir el registro público

Preparar producción en Render y comprobar la operación del servicio y del correo antes de habilitar el registro.

**Aceptación.** HTTPS, el dominio remitente y la entrega real de los correos de verificación y recuperación están comprobados. Se restaura una copia en un entorno aislado, se prueban las alertas de errores y fallos de correo, y se documenta la reversión de un despliegue. La revisión de privacidad, la política de conservación y el canal para atender solicitudes quedan listos antes de abrir el registro. La publicación requiere acceso a las cuentas de Render y Resend y al dominio remitente.

**Verificación del despliegue automático.** Al vincular Render a Git, seleccionar **After CI Checks Pass**. Comprobar que el job se ejecuta en la rama vinculada y que una comprobación fallida impide el despliegue automático. [Integración de Render con CI](https://render.com/docs/deploys#integrating-with-ci)

## Estrategia de pruebas

| Nivel | Herramientas y cobertura |
|---|---|
| Reglas y API | Pytest con reloj controlado para expiraciones. Pruebas de integración con HTTPX y PostgreSQL real para restricciones, transacciones, revocación, aislamiento e idempotencia. Las pruebas de concurrencia usan conexiones independientes y las de correo, un transporte controlado. |
| Unidades web | Vitest para reglas de presentación, esquemas de validación y gestión del orden provisional. |
| Componentes | Vitest y React Testing Library para validación de formularios, estados de carga, foco, mensajes y restauración tras fallos. |
| Extremo a extremo | Playwright en Chromium para los flujos críticos en CI. Dos contextos independientes permiten comprobar acceso entre cuentas y cambios entre dispositivos. Antes de publicar se ejecutan los recorridos principales en Chromium, Firefox y WebKit. |
| Accesibilidad | axe y revisión manual del teclado, VoiceOver con Safari, foco, anuncios, contraste y botones de reordenamiento. Se comprueban también el selector y el desplazamiento horizontal en un móvil. |

### Rendimiento

Medir en el entorno de pruebas con 500 tareas repartidas entre columnas, perfiles de escritorio y móvil, 10 Mbps de bajada, 3 Mbps de subida y 120 ms de latencia de ida y vuelta. Hacer 20 repeticiones por operación y perfil con el servicio caliente y caché del navegador fría para la carga inicial. Registrar el p95 y el máximo. Cada medición válida debe respetar el máximo de 3 segundos hasta que el tablero sea utilizable y de 1 segundo desde la acción hasta la confirmación de creación, edición, eliminación o cambio de estado. La respuesta visual de reordenamiento se mide por separado, con un objetivo de prueba de 100 ms.

## Valores iniciales propuestos

- Inicio de sesión. Cinco intentos por combinación de correo e IP y 30 por IP por cada ventana de 15 minutos.
- Envíos de correo. Tres por correo y 20 por IP por hora y propósito.
- Los umbrales serán configurables y podrán ajustarse con evidencia del entorno de pruebas.
