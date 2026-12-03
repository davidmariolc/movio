# Tasks

## 1. Persistencia y configuración

- [x] 1.1 Crear el módulo de identidad y la revisión Alembic para cuentas, sesiones, enlaces, cola y cuotas. Integrar los metadatos con el entorno de migración existente y actualizar su prueba. Verificar en PostgreSQL real el ascenso desde la base, la unicidad, los índices y la reversión de la nueva revisión en un esquema desechable.
- [x] 1.2 Configurar origen, remitente, transporte y clave de cifrado mediante Pydantic Settings. Documentar las variables y el arranque seguro en `.env.example` y el README. Verificar el arranque base y que las rutas de identidad fallen de manera segura si falta configuración necesaria.

## 2. Cuenta y verificación

- [x] 2.1 Validar los campos de registro, normalizar la clave de correo y proteger las contraseñas con Argon2id. Probar contraseñas de 14, 15, 128 y 129 caracteres, confirmación exacta, correo inválido y respuestas `422` sin valores sensibles.
- [x] 2.2 Implementar las cuotas persistentes de registro, reenvío e inicio de sesión. Probar con reloj controlado y solicitudes concurrentes los límites por correo e IP, la actualización atómica, el comienzo de una ventana nueva y el encabezado `Retry-After`.
- [x] 2.3 Añadir el registro y crear cuenta, token y trabajo cifrado en la misma transacción. Probar dos altas concurrentes con distinta capitalización, la respuesta neutra y la ausencia de registro parcial si falla la programación del correo.
- [x] 2.4 Añadir la confirmación y el reenvío. Probar la vigencia hasta el límite de 24 horas, el uso del enlace anterior tras un reenvío, la invalidación del resto, dos consumos simultáneos, enlaces vencidos y respuestas equivalentes a correos desconocidos y ya verificados.

## 3. Cola y entrega de correo

- [x] 3.1 Procesar trabajos con reserva temporal, reintentos e idempotencia y purgar el contenido sensible al finalizar. Probar con transporte controlado la entrega, la recuperación tras un reinicio, el fallo definitivo, la caducidad, los trabajos de cuentas ya verificadas y la ausencia de tokens en registros.
- [x] 3.2 Conectar Resend para producción y Mailpit para desarrollo y CI. Documentar cómo recibir correo sintético y abrir un enlace. Verificar el contrato del adaptador de Resend con un transporte HTTP controlado y una entrega completa a Mailpit con la URL del origen configurado.

## 4. Inicio de sesión y acceso privado

- [x] 4.1 Implementar el inicio de sesión, incluyendo el hash de referencia, la orientación de verificación y la emisión de la cookie solo para cuentas verificadas. Probar la equivalencia del error de credenciales, la cuenta pendiente, los atributos de cookie, los límites y el rechazo de escrituras de otro origen.
- [x] 4.2 Implementar la dependencia de autorización y la consulta de sesión. Probar solicitudes sin cookie, con sesiones desconocidas, caducadas, invalidadas o ligadas a una cuenta pendiente, y peticiones autorizadas. Comprobar los umbrales del guard y que las respuestas privadas deshabilitan el almacenamiento en caché.

## 5. Pantallas de cuenta y empaquetado

- [x] 5.1 Añadir rutas y formularios de registro, inicio de sesión, verificación y reenvío, con textos en español y manejo del token en memoria. Comprobar con Vitest y Testing Library etiquetas, mensajes, navegación por teclado y estados de envío, validación y caducidad.
- [x] 5.2 Añadir la entrada protegida en `/tablero` y servir las nuevas rutas web desde la imagen Docker. Probar que la vista espera la validación del servidor, redirige al recibir `401` y ofrece reintentar ante una falla. Probar la apertura directa del enlace empaquetado y conservar los tres escenarios de `application-runtime`.

## 6. Verificación integrada

- [x] 6.1 Ejecutar en Playwright el alta, el bloqueo antes de verificar, la recepción del enlace en Mailpit, su confirmación y el acceso válido. Cubrir el reenvío, el enlace reutilizado y los intentos de acceso directo. Integrar el recorrido en CI con PostgreSQL, Mailpit y valores efímeros, manteniendo el flujo base.
- [x] 6.2 Registrar la evidencia de RF-01–05, RF-12, CA-02, CA-03 y el tramo de autenticación de CA-01. Verificar Ruff, Pyright, Pytest, Ultracite, TypeScript, pruebas de componentes, Playwright y la imagen Docker.

### Evidencia

| Requisitos del [PRD](../../../../PRD.md) | Verificación |
|---|---|
| RF-01 y RF-02 | Validación de los límites Unicode, confirmación exacta y alta concurrente con unicidad en PostgreSQL. [Pytest](../../../../apps/api/tests/test_account_access.py) |
| RF-03, RF-04 y CA-03 | Caducidad exacta a las 24 horas, consumo concurrente, reenvío con cuota, aceptación del primer enlace vigente e invalidación de los demás. [Pytest](../../../../apps/api/tests/test_account_access.py) · [Playwright](../../../../tests/e2e/specs/account-access.spec.ts) |
| RF-05, RF-12 y CA-02 | Credenciales genéricas, cuenta pendiente bloqueada, cookie de sesión, caducidad, revocación y entrada privada validada por la API. [Pytest](../../../../apps/api/tests/test_account_access.py) · [Vitest](../../../../apps/web/src/features/auth/account-access.test.tsx) · [Playwright](../../../../tests/e2e/specs/account-access.spec.ts) |
| Autenticación de CA-01 | Registro, recepción del correo de Mailpit, confirmación y acceso a la entrada privada desde la imagen Docker. [Playwright](../../../../tests/e2e/specs/account-access.spec.ts) |

Pasaron 27 pruebas de Pytest con PostgreSQL real, 6 de Vitest y 4 de Playwright en Chromium. También pasaron Ruff, Pyright, Ultracite, TypeScript, la compilación de Vite, la construcción de la imagen Docker y la validación del workflow con actionlint. El paso de CI de la imagen se ejecutó localmente con servicios efímeros. El adaptador de Resend se comprobó con un transporte HTTP simulado.

## 7. Alinear la interfaz con la arquitectura aprobada

- [x] 7.1 Configurar shadcn/ui con Radix en Vite, Tailwind CSS v4 y TypeScript estricto. Fijar la versión de la CLI usada y verificar los alias, el tema, los componentes compartidos y el lockfile.
- [x] 7.2 Adoptar los componentes compartidos en el registro, el inicio de sesión, la verificación, el reenvío, la entrada privada y el acceso principal desde Inicio. Conservar los textos, los estados, la interacción por teclado y la apariencia de las pantallas.
- [x] 7.3 Ejecutar Ultracite, TypeScript, Vitest, la compilación y Playwright con Mailpit. Comprobar en móvil y escritorio la continuidad visual, el foco y la asociación de errores a sus campos. Registrar la evidencia de la corrección.

### Evidencia de la corrección

- La CLI `shadcn@4.23.1` identificó Vite, Tailwind CSS v4, los alias y el preset Nova con base Radix. La imagen Docker se construyó con el lockfile congelado. [Configuración shadcn/ui](../../../../apps/web/components.json)
- Pasaron Ultracite, TypeScript estricto, la compilación de Vite y las 6 pruebas de Vitest. La prueba de registro comprueba el foco, el autocompletado y la asociación del error al campo. [Pruebas de componentes](../../../../apps/web/src/features/auth/account-access.test.tsx)
- Las 16 capturas antes y después coincidieron píxel a píxel en Chromium a 390 × 844 y 1440 × 900. Se compararon Inicio, registro, inicio de sesión, reenvío, confirmación, entrada privada y los estados de error de registro y de sesión.
- Pasaron las 4 pruebas de Playwright en la imagen Docker con PostgreSQL y Mailpit efímeros. El recorrido de cuenta comprueba navegación por teclado, foco, reenvío, confirmación y entrada privada. [Prueba de extremo a extremo](../../../../tests/e2e/specs/account-access.spec.ts)
