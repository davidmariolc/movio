# application-runtime Specification

## Purpose

Establecer el contrato HTTP mínimo para abrir Movio y verificar que la aplicación web y su API están disponibles en el mismo origen.

## Requirements

### Requirement: Servir la página inicial

La aplicación SHALL servir una página inicial de Movio en español y entregar los recursos que el navegador necesita para mostrarla desde el mismo origen.

#### Scenario: Abrir Movio desde un navegador
- **WHEN** una persona abre `/` en el servicio empaquetado
- **THEN** recibe HTTP `200` y el navegador muestra el encabezado «Movio» y carga los recursos de la página desde ese origen

### Requirement: Comprobar la disponibilidad HTTP de la API

La API SHALL ofrecer `GET /api/v1/health` como comprobación de que el proceso responde por HTTP. El resultado SHALL ser un JSON con el campo `status` igual a `ok` y código HTTP `200`.

#### Scenario: Consultar la API desde el origen de la web
- **WHEN** un cliente solicita `/api/v1/health` en el origen que sirve `/`
- **THEN** recibe HTTP `200` con `{"status":"ok"}` como respuesta JSON, usando el mismo esquema, host y puerto

### Requirement: Identificar rutas desconocidas de la API

El servicio SHALL devolver HTTP `404` y una respuesta JSON al solicitar una ruta de API inexistente.

#### Scenario: Solicitar una ruta inexistente de la API
- **WHEN** un cliente solicita un recurso inexistente bajo `/api/v1/` desde el origen que sirve la web
- **THEN** recibe un error HTTP `404` en JSON
