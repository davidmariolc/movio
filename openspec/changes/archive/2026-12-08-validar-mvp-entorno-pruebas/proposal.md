# Propuesta

## Motivo

El paso 7 exige demostrar que el MVP satisface el PRD en el entorno de pruebas. Las suites existentes cubren reglas de negocio y recorridos en Chromium. Para cerrar el paso falta reunir evidencia por criterio, completar la matriz de navegadores y comprobar accesibilidad y rendimiento en condiciones reproducibles. [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md#7-validar-el-mvp-en-el-entorno-de-pruebas) · [PRD](../../../../PRD.md#11-criterios-de-éxito-y-definición-de-mvp-completado)

## Cambios propuestos

- Vincular cada RF, SEG, UX, REN y CA del PRD con una prueba automatizada o un recorrido manual, su resultado y evidencia de la revisión evaluada.
- Ejecutar las suites existentes sobre PostgreSQL real y completar los recorridos principales en Chromium, Firefox y WebKit. Recorrer el producto en escritorio, tablet y móvil, con una revisión manual de teclado y VoiceOver con Safari.
- Comprobar aislamiento, persistencia, conectividad y seguridad con cuentas y tareas sintéticas. Medir el tablero con 500 tareas conforme al plan incremental.
- Registrar defectos y comprobaciones pendientes. Repetir las verificaciones afectadas por las correcciones antes de declarar aprobado el MVP.

## Capacidades

### Capacidades nuevas

El paso incorpora procedimientos de verificación y evidencia de aceptación.

### Capacidades modificadas

`account-access`, `task-board` y `application-runtime` son las capacidades que se verificarán según los criterios aprobados. El cambio usa `skip_specs: true` porque su alcance es de validación.

## Impacto

La ejecución abarca las suites de API, web y Playwright, además de la matriz de aceptación y el informe de resultados que se guardarán con el cambio. El entorno usa la imagen Docker de Movio, PostgreSQL y correo controlado. La apertura del registro público y la verificación del correo real corresponden al paso 8. [Arquitectura](../../../../docs/ARCHITECTURE.md#despliegue) · [Paso 8 del plan](../../../../docs/IMPLEMENTATION_PLAN.md#8-abrir-el-registro-público)
