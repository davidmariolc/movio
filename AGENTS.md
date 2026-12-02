# Guía de trabajo para Codex en Movio

## Alcance y fuentes

- Lee [PRD.md](PRD.md) antes de cambiar el producto. Usa sus identificadores para rastrear requisitos y criterios de aceptación. Conserva el PRD y solicita aprobación del responsable del producto antes de modificar un requisito aprobado.
- Consulta la [arquitectura](docs/ARCHITECTURE.md) y el [plan incremental](docs/IMPLEMENTATION_PLAN.md) antes de intervenir en el área correspondiente. Si una discrepancia cambia el alcance o el comportamiento aprobado, preséntala al usuario antes de resolverla en código.
- Respeta el alcance de la solicitud activa. La fase de preparación documental se limita a documentación. Durante esa fase, evita crear la estructura de la aplicación, instalar dependencias, escribir código de negocio, configurar servicios o la base de datos, ejecutar migraciones y desplegar.
- Una vez autorizada la implementación, trabaja sobre la tarea solicitada y usa su criterio de aceptación como condición de cierre. Conserva los cambios del usuario y evita cambios de alcance, dependencias y refactorizaciones ajenas a la tarea.

## Organización y convenciones

- Usa FastAPI y PostgreSQL para la API y persistencia, y React, TypeScript y Vite para la web. Organiza el código por funcionalidad en `apps/api/app/features/` y `apps/web/src/features/`, con los límites definidos en la arquitectura.
- Escribe los textos de interfaz, errores visibles, correos y documentación en español. En código, usa nombres descriptivos y coherentes. Emplea `snake_case` en Python, `camelCase` en TypeScript y `PascalCase` para componentes React y tipos.
- Agrupa en cada funcionalidad sus rutas, validaciones y casos de uso en la API, y sus componentes, estado y llamadas HTTP en la web. Extrae código común cuando varias funcionalidades lo necesiten. Mantén las restricciones de persistencia en PostgreSQL y documenta los cambios de contrato HTTP en OpenAPI.
- Usa Alembic para cambios de esquema en la fase autorizada. Mantén el código legible, los cambios acotados y los secretos fuera del repositorio y de los registros. Usa datos sintéticos para pruebas y demostraciones.

## Herramientas de desarrollo

- Gestiona las dependencias de Python con uv. Usa Ruff para lint y formato, Pyright para comprobar tipos, Pydantic v2 para validar datos y Pydantic Settings para cargar la configuración. Mantén el `.env` local fuera del control de versiones y usa variables de entorno del servicio desplegado para sus secretos.
- Gestiona las dependencias de la web con pnpm. Aplica Tailwind CSS para estilos, reutiliza componentes de shadcn/ui e iconos de Lucide React, y organiza la navegación con React Router.
- Gestiona los datos confirmados de la API con TanStack Query y los formularios con React Hook Form y Zod. Mantén los cambios provisionales de la interfaz y las entradas del usuario en su funcionalidad. Aplica las validaciones de negocio en la API.

### Ultracite en el frontend

- Durante la implementación de `apps/web`, aplica los presets `core` y `react` de Ultracite con Oxlint y Oxfmt. Mantén `strict: true` y usa las herramientas fijadas en la [arquitectura](docs/ARCHITECTURE.md#calidad-del-frontend).
- Aplica las correcciones seguras a los archivos que tocaste con `pnpm -C apps/web exec ultracite fix <archivo>`, usando rutas relativas a `apps/web`. Usa `pnpm -C apps/web run fix` para una corrección deliberada de todo el frontend. Revisa el diff y corrige manualmente los diagnósticos restantes. Toda excepción a una regla debe ser puntual y estar justificada.
- Antes de cerrar un cambio del frontend, ejecuta `pnpm -C apps/web run check` y `pnpm -C apps/web run typecheck`, junto con las pruebas pertinentes. [Reglas de Ultracite para Codex](https://www.ultracite.ai/agents/codex)

## Reglas de producto y seguridad

- Valida la sesión y el correo verificado en el servidor para toda operación privada. Obtén siempre el propietario de la sesión y filtra por él en cada lectura y escritura de tareas.
- Aplica los plazos, el uso único de enlaces y la revocación del PRD. Mantén equivalente la respuesta de recuperación para cuentas existentes y desconocidas. Usa bibliotecas de seguridad para el hash de contraseñas y la generación de tokens.
- Guarda estado y posición en una transacción. Conserva el orden al editar o elegir el mismo estado. Elimina de forma definitiva solo tras la confirmación explícita. Protege las creaciones reintentadas con idempotencia y evita recrear tareas eliminadas mediante ediciones desactualizadas.
- Distingue los cambios visuales provisionales de los guardados confirmados. Conserva los formularios abiertos durante una desconexión. Mantén el selector y el reordenamiento por teclado como alternativas al arrastre y anuncia el resultado con texto.

## Verificación y entrega

- Verifica los criterios de aceptación de la tarea y ejecuta las pruebas pertinentes del [plan](docs/IMPLEMENTATION_PLAN.md). Usa Pytest y HTTPX para la API y PostgreSQL real para comprobar transacciones, restricciones y concurrencia. Usa Vitest y React Testing Library para la web y Playwright para los flujos de extremo a extremo. En tareas documentales, comprueba contenido, enlaces y referencias al PRD.
- Registra qué validaste y qué queda pendiente. Marca una tarea como completada cuando exista evidencia de que satisface su criterio de aceptación.
- Solicita autorización para publicar o desplegar si la solicitud activa todavía carece de ella. Mantén las comprobaciones de seguridad, privacidad y operación del plan antes de abrir el registro público.
