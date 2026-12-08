# Evidencia de aceptación del MVP

**Estado del paso 7** · Aprobado. Validación local del 7 y 8 de diciembre de 2026. [Criterios aprobados](../../../../PRD.md) · [Diseño](design.md)

## Entorno

- Revisión del producto `fb24be8`. Imagen local `movio:step7-fb24be8` con identificador `sha256:c69233b0b8df85a1eb8828aeae35ecd8d39a3348db0ec0411e678d70e16bdd15`.
- Apple M1 Pro, 8 núcleos, 16 GB de RAM y macOS 27.0.1. Docker Engine 29.10.1 con contenedores Linux arm64 y una máquina virtual con 8 CPU y 8,32 GB de RAM. Node 24.15.0, pnpm 12.21.0 y Playwright 1.65.2. La imagen ejecuta Python 3.13.18.
- PostgreSQL 17.12 desechable con Alembic en `20261203_01 (head)`, y Mailpit 1.27.4 para correo sintético. Se comprobó HTML y `GET /api/v1/health` desde `http://127.0.0.1:38000` y respuesta de `/api/v1/info` en la bandeja local.
- La ejecución usa la instancia Docker local del diseño. El repositorio y la configuración disponible no identifican un servicio alojado en Render para esta revisión. La latencia y capacidad medidas aquí corresponden a la instancia local.

## Resultados de ejecución

### API, migraciones y web

Pasaron Ruff y Pyright. Pytest ejecutó 76 pruebas con PostgreSQL real, todas aprobadas y sin omisiones. El reloj controlado comprobó los vencimientos de 24 horas, 30 minutos, 7 días de inactividad y 30 días de duración. Se ejecutaron las pruebas de migración, aislamiento de dos cuentas, transacciones y concurrencia. La suite emitió un aviso de obsolescencia de `TestClient` en Starlette.

Pasaron Ultracite, la comprobación de tipos y la compilación de la web. Vitest aprobó 27 pruebas en tres archivos, incluidos validación y foco, indicadores de espera, restauración tras fallo y reconexión.

### Matriz de navegadores y accesibilidad

| Motor | Resultado | Perfiles y comprobaciones |
|---|---|---|
| Chromium 159.0.8154.6 | 13 aprobadas | Diez casos de escritorio, tablet emulada de 768 × 1024, móvil emulado de 390 × 844 y axe en formularios de cuenta y estados del tablero. |
| Firefox 159.0 | 10 aprobadas | Diez casos de escritorio. Los tres casos adicionales de emulación táctil y axe pertenecen al proyecto Chromium. |
| WebKit 27.2 | 10 aprobadas | Diez casos de escritorio. Los tres casos adicionales de emulación táctil y axe pertenecen al proyecto Chromium. |

Se repitió la matriz completa después de sincronizar los eventos de arrastre con los fotogramas y concentrar axe en Chromium. En el recorrido por teclado se observaron el registro, el acceso, la creación, el selector, «Subir», la conservación del borrador al desconectar, la salida del diálogo y la devolución del foco al botón de alta. El árbol accesible expuso nombres de columnas y controles. La inspección visual del tablero confirmó las etiquetas de texto junto a los indicadores de color. Las muestras de contraste dieron 7,61:1 para el foco de «Nueva tarea» sobre el fondo, 9,63:1 para el texto del botón y 18,92:1 para el título de columna. Mailpit y la interfaz mostraron los mensajes de los recorridos en español.

En la revisión manual del 8 de diciembre con Safari 27.0.1, macOS 27.0.1 y un viewport de 1324 × 796 píxeles CSS, el usuario confirmó que VoiceOver leyó los campos de acceso, anunció la validación y devolvió el foco al correo. En el tablero confirmó la lectura de las columnas, los avisos de espera y confirmación de movimiento y el foco en el selector. La API registró los movimientos de orden y dejó la segunda tarjeta en En progreso.

El fallo de movimiento y la desconexión se simularon en una instancia local aislada. VoiceOver omitió ambos avisos en la primera pasada. Se mantuvieron montados los avisos de desconexión del tablero y del diálogo. En la repetición desde el tablero cargado, el usuario confirmó que VoiceOver leyó el aviso, el borrador se conservó y Guardar quedó deshabilitado. Al reconectar, el borrador pudo guardarse. [Avisos del tablero](../../../../apps/web/src/features/board/board-feedback.tsx) · [Diálogo](../../../../apps/web/src/features/board/task-dialog.tsx)

El error de movimiento usa una región de alerta dedicada que permanece montada. Su mensaje se actualiza una vez restaurado el foco. En Safari con VoiceOver, el usuario confirmó que oyó «No pudimos acceder al tablero» tras el fallo controlado. La consulta de PostgreSQL corroboró que el orden guardado de las tarjetas se conservó. Con la corrección pasaron Ultracite, la comprobación de tipos, la compilación, 27 pruebas de Vitest y cuatro regresiones de Playwright en Chromium que cubren foco, reconexión, restauración y axe.

El 8 de diciembre de 2026 se completó el recorrido táctil en un iPhone 15 Pro físico, mediante Safari 27.2 y un acceso HTTPS temporal por Wi‑Fi, restringido al iPhone. Una sonda en el mismo origen registró un viewport de 393 × 647 píxeles CSS, escala 3 y el identificador iOS 18.7 que reporta Safari. El usuario confirmó el desplazamiento horizontal hasta Finalizada y la persistencia de la tarjeta tras recargar. Los registros de la API corroboraron el inicio de sesión, la creación, la edición, el cambio de estado, la lectura de la misma tarea tras recargar y el borrado. Una consulta de solo lectura confirmó que la cuenta sintética quedó sin tareas. La prueba completó RF-25, UX-05 y CA-21.

### Seguridad y privacidad

Se verificó el certificado de `https://localhost:38443` con la CA de pruebas como confianza explícita del cliente. El servicio devolvió la cookie de sesión con `Secure`, `HttpOnly` y `SameSite=Lax`. Un registro, una verificación, un inicio de sesión y una recuperación sintéticos comprobaron las respuestas neutrales, el acceso y su revocación. Las respuestas y el registro operativo del contenedor no incluyeron los valores de contraseña, cookie o enlaces de esa corrida. Una consulta de comprobación booleana confirmó que la contraseña de la cuenta sintética estaba almacenada con Argon2id.

El navegador solo emitió solicitudes al origen de Movio durante el recorrido observado de alta, acceso, tareas, cierre y recuperación. La revisión del código, las dependencias y la configuración identificó Mailpit como destino del correo de esta ejecución y Resend como integración de correo transaccional. [Transporte de correo](../../../../apps/api/app/features/auth/mail.py) · [Dependencias de la web](../../../../apps/web/package.json)

### Rendimiento con 500 tareas

Calibración de Chromium en un servicio local desechable con 120 ms de latencia, 10 Mbps de bajada y 3 Mbps de subida. Una respuesta vacía tardó 126,4 ms. La transferencia de 256 KiB tardó 336 ms al descargar y 829,9 ms al subir.

Las corridas iniciales se interrumpieron en la preparación del borrado en el perfil móvil, antes de pulsar «Confirmar eliminación». El muestreo corregido coloca la tarjeta desechable cerca del inicio de Pendiente fuera del intervalo medido. Se empieza cada ronda con 500 tarjetas y se vuelve a esa cifra al borrar la tarjeta creada durante la ronda. La edición y el inicio del borrado se miden con esa tarjeta adicional presente.

Se compararon los IDs, el contenido y el orden de la API y del tablero antes y después de las 20 rondas de cada perfil. Se obtuvieron 240 muestras válidas. Los tiempos se muestran en milisegundos. [Muestras individuales](rendimiento.json)

| Perfil | Operación | Objetivo (ms) | p95 (ms) | Máximo (ms) | Muestras sobre el objetivo |
|---|---|---:|---:|---:|---:|
| Escritorio | Carga inicial utilizable | 3000 | 1435.0 | 1460.4 | 0 |
| Escritorio | Creación | 1000 | 263.8 | 264.3 | 0 |
| Escritorio | Edición | 1000 | 256.1 | 257.0 | 0 |
| Escritorio | Borrado | 1000 | 253.9 | 256.1 | 0 |
| Escritorio | Cambio de estado | 1000 | 238.5 | 239.4 | 0 |
| Escritorio | Respuesta visual de reordenamiento | 100 | 49.5 | 49.8 | 0 |
| Móvil | Carga inicial utilizable | 3000 | 1472.2 | 1493.0 | 0 |
| Móvil | Creación | 1000 | 263.8 | 268.0 | 0 |
| Móvil | Edición | 1000 | 260.1 | 262.9 | 0 |
| Móvil | Borrado | 1000 | 254.4 | 255.4 | 0 |
| Móvil | Cambio de estado | 1000 | 236.5 | 238.4 | 0 |
| Móvil | Respuesta visual de reordenamiento | 100 | 47.2 | 51.4 | 0 |

## Reproducción de Playwright

Configurar la instancia descrita en el diseño y definir `MOVIO_BASE_URL` y `MOVIO_MAILPIT_URL` con sus orígenes. Instalar Chromium, Firefox y WebKit con Playwright. Con bases o contadores de prueba aislados entre motores, ejecutar secuencialmente `MOVIO_BROWSER_MATRIX=1 pnpm -C tests/e2e run test --project <motor> --workers=1`.

Para el muestreo, ejecutar `MOVIO_PERFORMANCE=1 pnpm -C tests/e2e run test --grep 'mide el tablero' --workers=1`. El caso crea una cuenta de prueba y 500 tareas por la API, repone conteo y orden fuera de los intervalos medidos, recarga con caché fría en cada muestra de carga y adjunta las mediciones por perfil. [Muestreo](../../../../tests/e2e/board-performance.ts)

## Matriz de trazabilidad

Referencias de automatización

- **I** · Integración de identidad en `test_account_access.py` y `test_verification_mail.py`. Los nombres se muestran sin el prefijo `test_`. [Pruebas de API](../../../../apps/api/tests/)
- **T** · Integración de tareas en `test_task_board.py`. Los nombres se muestran sin el prefijo `test_`. [Casos de tareas](../../../../apps/api/tests/test_task_board.py)
- **W** · Vitest y React Testing Library. [Componentes de cuenta](../../../../apps/web/src/features/auth/account-access.test.tsx) · [Componentes del tablero](../../../../apps/web/src/features/board/board.test.tsx)
- **B** · Playwright de escritorio en Chromium, Firefox y WebKit. Los recorridos «registro y primer enlace», «reconexión y alta», «dos sesiones», «tareas privadas», «orden y selector», «cierre y revocación» y «reapertura del mismo perfil» corresponden a los casos de `account-access.spec.ts`. [Recorridos Playwright](../../../../tests/e2e/specs/account-access.spec.ts)
- **D** · Dispositivos y revisión de interfaz y correo. **A** · Accesibilidad. **S** · Seguridad y privacidad. **R** · Rendimiento. [Matriz y método de ejecución](design.md)

| ID | Criterio evaluado | Caso y perfil | Resultado |
|---|---|---|---|
| RF-01 | Alta y validación de la cuenta | I: registration_counts_unicode_characters, invalid_data_is_reported_without_echoing_input; B: registro y primer enlace | Aprobado |
| RF-02 | Correo único sin distinguir mayúsculas | I: concurrent_registration_has_one_account_and_one_encrypted_job | Aprobado |
| RF-03 | Verificación vigente, caducada y consumida | I: verification_uses_first_valid_link_and_resend_is_neutral, verification_expires_at_24_hours; B: registro y primer enlace | Aprobado |
| RF-04 | Reenvío y límites | I: verification_limits_are_atomic_shared_and_renewed; B: registro y primer enlace | Aprobado |
| RF-05 | Acceso con credenciales válidas y correo verificado | I: login_origin_credentials_cookie_and_session; B: registro y primer enlace | Aprobado |
| RF-06 | Cierre de sesión y datos conservados | I: logout_revokes_only_current_session; B: cierre y revocación, orden y selector | Aprobado |
| RF-07 | Solicitud de recuperación neutral y limitada | I: recovery_is_neutral_and_limited_independently; B: cierre y revocación | Aprobado |
| RF-08 | Restablecimiento, plazo, uso único y revocación | I: recovery_expiration_and_purpose, recovery_serializes_confirmation_and_login; B: cierre y revocación | Aprobado |
| RF-09 | Sesión al recargar y al reabrir el perfil | B: reapertura del mismo perfil | Aprobado |
| RF-10 | Sesión expirada por inactividad o duración | I: session_checks_absolute_idle_revoked_and_pending | Aprobado |
| RF-11 | Dos sesiones válidas y revocación al recuperar | B: cierre y revocación | Aprobado |
| RF-12 | Acceso privado con sesión y correo verificado | I: session_checks_absolute_idle_revoked_and_pending; T: every_private_operation_requires_authorization | Aprobado |
| RF-13 | Tablero privado, columnas y aislamiento | T: account_isolation_and_origin_validation, board_columns_detail_and_saved_order; B: tareas privadas | Aprobado |
| RF-14 | Detalle y orden guardado | T: board_columns_detail_and_saved_order; B: tareas privadas | Aprobado |
| RF-15 | Alta al final, contador y títulos duplicados | T: creation_is_idempotent_and_allows_duplicate_titles; B: tareas privadas | Aprobado |
| RF-16 | Validación y límites del título y descripción | T: invalid_creations; B: tareas privadas | Aprobado |
| RF-17 | Edición sin alterar posición o estado | T: edit_and_delete_preserve_order; B: tareas privadas | Aprobado |
| RF-18 | Borrado confirmado y cancelación | T: edit_and_delete_preserve_order; B: tareas privadas | Aprobado |
| RF-19 | Selector en cualquier estado y posición conservada | T: move_between_any_two_statuses; B: orden y selector | Aprobado |
| RF-20 | Arrastre a la posición elegida y restauración | T: move_rolls_back_state_and_positions_in_both_columns; B: orden y selector | Aprobado |
| RF-21 | Reordenamiento, teclado y persistencia | B: orden y selector | Aprobado |
| RF-22 | Unicidad, consistencia y edición desactualizada | T: last_committed_edit_wins_and_edit_after_delete_is_rejected, move_rolls_back_state_and_positions_in_both_columns; B: dos sesiones | Aprobado |
| RF-23 | Contadores de columna | B: tareas privadas, orden y selector | Aprobado |
| RF-24 | Tablero nuevo vacío con orientación | B: registro y primer enlace; W: presenta tres columnas vacías con orientación y contadores en cero | Aprobado |
| RF-25 | Tablero móvil, desplazamiento y selector | D: tablet y móvil emulados, iPhone 15 Pro físico; B: orden y selector | Aprobado |
| RF-26 | Aviso offline y tarjetas visibles | B: reconexión y alta; W: bloquea acciones de red durante la desconexión | Aprobado |
| RF-27 | Formulario abierto y escrituras bloqueadas offline | B: reconexión y alta; W: bloquea acciones de red durante la desconexión | Aprobado |
| RF-28 | Reconexión y reintento manual | B: reconexión y alta; W: una lectura pendiente de reconexión no sustituye el tablero confirmado por un alta | Aprobado |
| RF-29 | Reintento idempotente y alta deliberada | T: simultaneous_creation_with_the_same_key_returns_the_same_task; B: reconexión y alta | Aprobado |
| RF-30 | Restauración después de un movimiento fallido | T: move_rolls_back_state_and_positions_in_both_columns; B: dos sesiones, orden y selector | Aprobado |
| RF-31 | Última escritura confirmada de dos dispositivos | T: last_committed_edit_wins_and_edit_after_delete_is_rejected; B: dos sesiones | Aprobado |
| RF-32 | Edición de tarea ya eliminada | T: last_committed_edit_wins_and_edit_after_delete_is_rejected; B: dos sesiones | Aprobado |
| RF-33 | Carga, error y confirmación de escrituras | W: muestra el movimiento provisional y confirma solo al recibir la respuesta; B: reconexión y alta | Aprobado |
| SEG-01 | Aislamiento de lectura y escritura | T: account_isolation_and_origin_validation | Aprobado |
| SEG-02 | Contraseña almacenada como hash | I: concurrent_registration_has_one_account_and_one_encrypted_job, login_origin_credentials_cookie_and_session | Aprobado |
| SEG-03 | Comunicación cifrada y cookie segura | S: certificado verificado y cookie de sesión `Secure` | Aprobado |
| SEG-04 | Sesión válida y cuenta verificada | T: every_private_operation_requires_authorization | Aprobado |
| SEG-05 | Límites de autenticación y correo | I: login_limit_counts_unknown_accounts_and_resets, verification_limits_are_atomic_shared_and_renewed, recovery_is_neutral_and_limited_independently | Aprobado |
| SEG-06 | Validación en la API | I: invalid_data_is_reported_without_echoing_input; T: invalid_creations | Aprobado |
| SEG-07 | Errores sin datos internos o sensibles | I: invalid_data_is_reported_without_echoing_input, login_origin_credentials_cookie_and_session; S: revisión de respuestas | Aprobado |
| SEG-08 | Registros sin credenciales ni enlaces | S: revisión de registros con cuenta sintética; I: invalid_data_is_reported_without_echoing_input | Aprobado |
| SEG-09 | Denegación de acceso ante caducidad o revocación | I: session_checks_absolute_idle_revoked_and_pending; B: cierre y revocación | Aprobado |
| SEG-10 | Destinos de datos y privacidad publicitaria | S: revisión de integraciones, configuración y solicitudes del navegador | Aprobado |
| UX-01 | Coherencia de vistas principales y diálogos | D: revisión visual de cuenta y tablero | Aprobado |
| UX-02 | Acciones disponibles desde el tablero | B: tareas privadas y orden y selector; D: tablet y móvil | Aprobado |
| UX-03 | Validaciones identificables y comprensibles | W: valida límites, conserva el borrador y solo añade la tarjeta al confirmar; B: tareas privadas | Aprobado |
| UX-04 | Confirmación y error con texto | W: muestra el movimiento provisional y confirma solo al recibir la respuesta; A: registro, tablero y estados | Aprobado |
| UX-05 | Recorridos en escritorio, tablet y móvil | B: tareas privadas; D: tablet y móvil emulados, iPhone 15 Pro físico | Aprobado |
| UX-06 | Columnas y estados identificados con texto | B: tareas privadas y orden y selector | Aprobado |
| UX-07 | Flujos principales, selector y orden por teclado | B: orden y selector; A: recorrido manual por teclado | Aprobado |
| UX-08 | Contraste de texto, controles y foco | A: axe y revisión de contraste en vistas principales | Aprobado |
| UX-09 | Nombres, foco y anuncios con lector de pantalla | A: Safari con VoiceOver, validación, espera, confirmación, error y desconexión | Aprobado |
| UX-10 | Español de interfaz, validaciones, avisos y correo | D: revisión de cuenta y tablero, mensajes y Mailpit; B: registro y primer enlace | Aprobado |
| REN-01 | Carga inicial utilizable ≤ 3 s | R: carga inicial | Aprobado |
| REN-02 | Creación confirmada ≤ 1 s | R: alta | Aprobado |
| REN-03 | Edición confirmada ≤ 1 s | R: edición | Aprobado |
| REN-04 | Borrado confirmado ≤ 1 s | R: eliminación | Aprobado |
| REN-05 | Cambio de estado confirmado ≤ 1 s | R: selector | Aprobado |
| REN-06 | Orden provisional visible antes del guardado | R: reordenamiento, objetivo de 100 ms; W: muestra el movimiento provisional y confirma solo al recibir la respuesta | Aprobado |
| REN-07 | Integridad y funcionamiento con 500 tareas | R: conteo, orden e IDs comparados entre API y tablero | Aprobado |
| REN-08 | Indicadores durante la espera | W: muestra el movimiento provisional y confirma solo al recibir la respuesta; B: reconexión y alta | Aprobado |
| CA-01 | Registro, correo, acceso y tablero vacío | B: registro y primer enlace; W: presenta tres columnas vacías con orientación y contadores en cero | Aprobado |
| CA-02 | Cuenta pendiente rechazada y orientada | B: registro y primer enlace; T: every_private_operation_requires_authorization | Aprobado |
| CA-03 | Enlace vencido o usado | I: verification_expires_at_24_hours; B: registro y primer enlace; W: quita el fragmento, conserva el token ante fallos y ofrece reenvío si venció | Aprobado |
| CA-04 | Recuperación y revocación | B: cierre y revocación | Aprobado |
| CA-05 | Dos cuentas sin acceso a tareas ajenas | T: account_isolation_and_origin_validation | Aprobado |
| CA-06 | Creación al final y contador | B: tareas privadas; T: creation_is_idempotent_and_allows_duplicate_titles | Aprobado |
| CA-07 | Entradas inválidas y tablero intacto | B: tareas privadas; T: invalid_creations | Aprobado |
| CA-08 | Entradas en los límites aprobados | B: tareas privadas | Aprobado |
| CA-09 | Títulos duplicados intencionalmente | B: tareas privadas | Aprobado |
| CA-10 | Finalización directa y reapertura | B: orden y selector | Aprobado |
| CA-11 | Selector al final y arrastre a posición elegida | B: orden y selector | Aprobado |
| CA-12 | Orden conservado al editar y mantener estado | B: orden y selector | Aprobado |
| CA-13 | Cancelación y confirmación de borrado | B: tareas privadas | Aprobado |
| CA-14 | Desconexión con formulario abierto | B: reconexión y alta | Aprobado |
| CA-15 | Reintento de creación sin duplicado | B: reconexión y alta; T: creation_and_idempotency_key_roll_back_together | Aprobado |
| CA-16 | Movimiento sin guardar y restauración | B: dos sesiones; T: move_rolls_back_state_and_positions_in_both_columns | Aprobado |
| CA-17 | Dos dispositivos, última escritura guardada | B: dos sesiones; T: last_committed_edit_wins_and_edit_after_delete_is_rejected | Aprobado |
| CA-18 | Edición tardía tras borrado | B: dos sesiones | Aprobado |
| CA-19 | Sesión conservada al reabrir perfil | B: reapertura del mismo perfil | Aprobado |
| CA-20 | Caducidad de la sesión por ambos plazos | I: session_checks_absolute_idle_revoked_and_pending | Aprobado |
| CA-21 | Recorrido táctil y selector en móvil | D: Safari con interacción táctil en iPhone 15 Pro físico | Aprobado |
| CA-22 | Teclado y lector de pantalla | A: recorrido manual por teclado y Safari con VoiceOver, selector y reordenamiento | Aprobado |
| CA-23 | Corrección y rendimiento con 500 tareas | R: protocolo completo de ambos perfiles | Aprobado |

## Cierre

Se aprobaron los 84 identificadores del PRD y las 13 tareas del paso 7. Las comprobaciones se ejecutaron en un entorno local aislado. [Lista de tareas](tasks.md)
