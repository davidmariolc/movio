# Proposal

## Why

La base de Movio ya sirve la web y la API. El siguiente incremento permitirá crear una cuenta, verificar su correo y acceder a una vista privada mediante una sesión válida.

## What Changes

- Registrar cuentas con correo único, contraseña de 15 a 128 caracteres y confirmación exacta. Presentar los formularios y los resultados en español.
- Enviar y reenviar correos de verificación con enlaces de un solo uso y 24 horas de vigencia. El primer enlace vigente utilizado verificará la cuenta e invalidará los demás.
- Iniciar sesión con correo verificado. Proteger en servidor el acceso privado y mostrar una entrada al tablero tras autenticarse.
- Limitar los intentos de inicio de sesión y las solicitudes de correo desde este incremento. Verificar el flujo con correos de prueba en CI.

## Capabilities

### New Capabilities

- `account-access` — Registro, verificación y reenvío de correo, inicio de sesión y autorización de acceso privado.

### Modified Capabilities

## Impact

- Se añadirán rutas de identidad bajo `/api/v1/auth`, persistencia con Alembic, formularios en la funcionalidad de cuenta y pruebas de API, componentes y navegador.
- Los formularios y las acciones de cuenta adoptarán componentes compartidos de shadcn/ui con Tailwind CSS, según la arquitectura aprobada. La adopción conserva la apariencia y el comportamiento del flujo de cuenta.
- La entrada protegida valida el acceso en esta entrega. El tablero con sus tres columnas, contadores y tareas corresponde al incremento 4. El cierre de sesión y la recuperación de contraseña corresponden al incremento 3.
- Alcance y trazabilidad. Tarea 2, RF-01–05, RF-12, CA-02, CA-03 y el recorrido de cuenta de CA-01. [PRD](../../../../PRD.md) · [Plan incremental](../../../../docs/IMPLEMENTATION_PLAN.md) · [Arquitectura](../../../../docs/ARCHITECTURE.md)
