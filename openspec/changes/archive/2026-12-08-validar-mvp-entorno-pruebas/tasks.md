# Tareas

La aceptación se comprueba contra el paso 7 y los criterios aprobados. [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md#7-validar-el-mvp-en-el-entorno-de-pruebas) · [PRD](../../../../PRD.md) · [Diseño](design.md)

## 1. Entorno y registro de evidencia

- [x] 1.1 Identificar la revisión y preparar la instancia aislada usando como referencia el job `runtime`. Comprobar Alembic en `head`, el acceso a PostgreSQL de pruebas, `/` y `/api/v1/health` desde el mismo origen y el acceso a Mailpit. Registrar en `evidencia.md` el entorno efectivo, la revisión, la imagen, los recursos, las versiones y cualquier diferencia frente al entorno objetivo.
- [x] 1.2 Crear en `evidencia.md` una fila por cada uno de los 84 identificadores RF, SEG, UX, REN y CA. Comprobar que el conjunto coincide con los identificadores de las tablas del PRD y registrar una referencia concreta a la prueba existente o al recorrido previsto en cada fila. Marcar como pendientes los casos aún por ejecutar.

## 2. Reglas, integración y seguridad

- [x] 2.1 Ejecutar Ruff, Pyright y Pytest con `TEST_DATABASE_URL` sobre PostgreSQL real. En `test_account_access.py` y `test_verification_mail.py`, registrar cobertura de alta, correo único, verificación y reenvío, bloqueo del correo pendiente, recuperación con respuesta equivalente, plazos de enlaces y sesiones, cierre y revocación, límites configurados y correo bajo transporte controlado. Comprobar los plazos con el reloj de la suite. (RF-01–12, SEG-04–05, SEG-09, CA-01–04, CA-19–20)
- [x] 2.2 En `test_task_board.py` y `test_migrations.py`, comprobar con dos cuentas sintéticas el aislamiento en lecturas y escrituras, los límites de entrada en la API, las restricciones de persistencia y el orden y contadores. Registrar también las comprobaciones de transacciones, idempotencia, restauración tras fallo, última escritura guardada y edición de una tarea eliminada. Confirmar que las pruebas dependientes de PostgreSQL se ejecutaron. (RF-12–24, RF-29–32, SEG-01, SEG-04, SEG-06, CA-05–13, CA-15–18)
- [x] 2.3 Verificar HTTPS en el origen aislado con validación del certificado y comprobar la configuración de la cookie de sesión. Revisar la protección de contraseñas, errores seguros y ausencia de secretos en respuestas y registros durante flujos sintéticos. Revisar dependencias, configuración e integraciones y observar las solicitudes del navegador para documentar los destinos y finalidades de los datos respecto de la privacidad publicitaria. Guardar solo resultados sanitizados y registrar cualquier comprobación pendiente o defecto. (SEG-02–03, SEG-07–08, SEG-10)
- [x] 2.4 Ejecutar `pnpm -C apps/web run check`, `pnpm -C apps/web run typecheck`, `pnpm -C apps/web run test` y `pnpm -C apps/web run build`. Registrar los casos de validación, foco, espera, rollback y reconexión de Vitest, incluidas las pruebas de `account-access.test.tsx` y `board.test.tsx`. (RF-16, RF-26–30, RF-33, UX-03–04, UX-07, UX-09–10, REN-08, CA-14–16)

## 3. Navegadores, dispositivos y accesibilidad

- [x] 3.1 Habilitar en `tests/e2e/playwright.config.ts` la selección de Chromium, Firefox y WebKit y usar el motor seleccionado en el caso de perfil persistente de `account-access.spec.ts`. Mantener Chromium en el job `runtime`. Comprobar que cada proyecto descubre y ejecuta los recorridos de cuenta con Mailpit configurado.
- [x] 3.2 Ejecutar la suite Playwright en los tres motores con FastAPI, PostgreSQL y Mailpit. Registrar el resultado por motor de los flujos de cuenta, aislamiento, tareas, persistencia y desconexión. Usar también los casos controlados de integración para los vencimientos y fallos que requieren reloj o estado transaccional específico. (RF-01–33, CA-01–20)
- [x] 3.3 Ejecutar los recorridos de tablet y móvil del diseño. Comprobar que se puede acceder y gestionar tareas y que el desplazamiento del tablero y el selector funcionan en el móvil con interacción táctil. Registrar viewport, dispositivo, navegador y resultado. (RF-25, UX-01–02, UX-05–06, CA-21)
- [x] 3.4 Ejecutar axe en formularios de cuenta y estados del tablero pertinentes. Recorrer con teclado y con VoiceOver en Safari los flujos principales del diseño y registrar controles, orden de foco, anuncios y observaciones de contraste. Revisar la coherencia y el español de las vistas, validaciones, avisos y correos de prueba. Registrar los resultados por estado y cualquier hallazgo en `evidencia.md`. (UX-01–10, CA-22)

## 4. Rendimiento y consistencia con 500 tareas

- [x] 4.1 Preparar una cuenta aislada con 500 tareas y orden conocido. Verificar en la interfaz y la API que hay 500 IDs únicos, que corresponden a la distribución del diseño y que el contenido y el orden se conservan tras recargar. Documentar cómo se restaura la muestra fuera del intervalo de medición. (REN-07, CA-23)
- [x] 4.2 Medir en los dos perfiles del diseño con el servicio caliente, caché fría para la carga inicial y red verificada de 10 Mbps de bajada, 3 Mbps de subida y 120 ms de ida y vuelta. Recoger 20 muestras válidas de cada medición por perfil, registrar muestras, p95 y máximo y contrastar cada operación con su objetivo. Comprobar la espera visible, la respuesta provisional de reordenamiento y la confirmación posterior. Verificar de nuevo la consistencia de los datos al terminar. (REN-01–08, CA-23)

## 5. Cierre de aceptación

- [x] 5.1 Conciliar las 84 filas con los resultados de la revisión y verificar que cada referencia respalda el criterio y el perfil indicados. Registrar los defectos, su gravedad, los criterios afectados y el resultado de las repeticiones tras corregirlos. Aplicar el criterio de cierre del diseño y registrar si el paso queda aprobado o sigue abierto, con su motivo y la evidencia disponible. (Secciones 7, 9 y 11 del PRD)
