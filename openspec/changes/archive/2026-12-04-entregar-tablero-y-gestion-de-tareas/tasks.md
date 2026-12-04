# Tareas de implementación

Los resultados esperados se detallan en la [especificación del tablero](specs/task-board/spec.md). El contrato HTTP y las decisiones de persistencia se documentan en el [diseño técnico](design.md).

## 1. Persistencia

- [x] 1.1 Añadir los modelos y la revisión de Alembic para tareas y solicitudes de alta. Cargar sus metadatos en Alembic y en la preparación de las pruebas de integración. Ajustar la prueba histórica de cuentas para fijar su revisión. Comprobar en PostgreSQL la subida desde una base vacía y desde la revisión de cuentas, sus restricciones y claves foráneas, y la reversión de esta revisión con una cuenta sintética que se conserva.

## 2. API privada

- [x] 2.1 Implementar las lecturas de tablero y detalle, la autorización común mediante sesión verificada y el tratamiento de errores y caché de las rutas privadas. Verificar con HTTPX que el tablero vacío devuelve las tres columnas ordenadas, que las tareas de prueba se ordenan por su posición, que el detalle contiene la descripción y que el acceso sin autorización devuelve `401`. (RF-12–14, RF-23–24)
- [x] 2.2 Implementar la validación de origen en las escrituras y la creación transaccional con la clave de idempotencia. Probar en PostgreSQL los límites y el recorte del título, la descripción opcional, los títulos duplicados, dos altas simultáneas con posiciones distintas y la repetición de la misma clave con contenido igual o diferente. (RF-15–16, CA-06–09, base de RF-29)
- [x] 2.3 Implementar edición y borrado por ID y propietario con resumen confirmado. Usar datos sintéticos de los tres estados para comprobar por API que editar conserva estado y posición, que las entradas inválidas conservan los datos y que borrar mantiene el orden relativo. Verificar el `404` al consultar o editar una tarea eliminada y al repetir su alta con la clave original. (RF-16–18, CA-13)
- [x] 2.4 Probar con dos cuentas verificadas y peticiones directas que una cuenta solo puede listar sus propias tareas, que una creación se atribuye a la sesión y que el detalle, la edición y el borrado de IDs ajenos reciben el mismo `404` que los ausentes. Verificar que las escrituras rechazan un origen ausente o ajeno y que los contratos de éxito, error y cabeceras figuran en OpenAPI. (RF-13, CA-05, SEG-01)

## 3. Tablero y acciones web

- [x] 3.1 Integrar la consulta del tablero y el detalle en `/tablero` mediante TanStack Query, con encabezados, contadores, orientación para las columnas vacías y estados de carga y error en español. Probar con Vitest y React Testing Library el orden de columnas, los tres ceros de una cuenta nueva y la consulta de una tarjeta con y sin descripción. (RF-13–14, RF-23–24)
- [x] 3.2 Construir los formularios de alta y edición con React Hook Form y Zod. Aplicar los resultados confirmados de la API a la caché. Probar los límites de campos, los mensajes accesibles, la conservación del borrador tras un fallo y la presentación de tarjetas y cantidades tras el guardado. (RF-15–17, RF-23, CA-06–09)
- [x] 3.3 Implementar la confirmación de borrado con aviso de irreversibilidad, cancelación y control del foco. Probar con teclado que cancelar conserva los datos y que confirmar retira la tarjeta al recibir la respuesta, actualiza el contador y deja el foco en un control visible. (RF-18, RF-23, CA-13, UX-07)
- [x] 3.4 Vincular la salida y el rechazo de sesión con la cancelación y limpieza de consultas privadas. Probar que al cerrar sesión o recibir un `401` desaparece el contenido privado y que una respuesta tardía de la cuenta previa no aparece en la sesión siguiente. (RF-06, RF-12–13, SEG-01)

## 4. Verificación integrada

- [x] 4.1 Recorrer con Playwright y el entorno existente de PostgreSQL y Mailpit una cuenta sintética verificada. Comprobar el tablero vacío, la creación al final, los títulos duplicados, el detalle, la edición sin cambio de orden, la cancelación y confirmación de borrado y la persistencia al recargar. (RF-13–18, RF-23–24, CA-06–09, CA-13)
- [x] 4.2 Ejecutar Ruff, Pyright y Pytest con `TEST_DATABASE_URL`, y ejecutar `pnpm -C apps/web run check`, `typecheck`, `test` y `build`, junto con `pnpm -C tests/e2e run test` en el entorno integrado. Registrar los resultados y la evidencia del [paso 4](../../../../docs/IMPLEMENTATION_PLAN.md#4-entregar-el-tablero-y-la-gestión-de-tareas).

## Evidencia

- PostgreSQL 17 local con datos sintéticos. Pasaron 58 pruebas de Pytest, incluidas la migración reversible, el aislamiento de dos cuentas, la asignación simultánea de posiciones y la idempotencia del alta. `alembic check` confirmó que los modelos coinciden con la migración. Ruff y Pyright pasaron.
- Pasaron Ultracite, TypeScript, la compilación de Vite y 16 pruebas web con Vitest. La cobertura incluye validación, estado confirmado, foco y limpieza de datos al salir de la sesión.
- Pasaron las 7 pruebas de Playwright en Chromium con FastAPI, PostgreSQL y Mailpit locales. El recorrido del tablero comprobó los contadores iniciales, los límites de campos, los títulos duplicados, el detalle, la posición después de editar, la cancelación con Escape, el foco y el borrado persistente. También comprobó la vista a 390 px.
