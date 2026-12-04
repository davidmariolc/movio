from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.features.auth.routes import install_auth_routes
from app.features.auth.runtime import account_runtime
from app.features.auth.service import AuthService
from app.features.health import router as health_router
from app.features.tasks.routes import router as tasks_router
from app.settings import Settings

WEB_PATHS = (
    "/",
    "/registro",
    "/iniciar-sesion",
    "/verificar-correo",
    "/recuperar-contrasena",
    "/restablecer-contrasena",
    "/tablero",
)


def create_app(
    web_dist: Path | None = None,
    *,
    settings: Settings | None = None,
    auth: AuthService | None = None,
) -> FastAPI:
    application = FastAPI(title="Movio", lifespan=account_runtime)
    application.state.settings = settings or Settings()
    application.state.auth = auth
    application.include_router(health_router, prefix="/api/v1")
    install_auth_routes(application)
    application.include_router(tasks_router)

    if web_dist is not None:
        index_file = web_dist / "index.html"
        application.mount(
            "/assets", StaticFiles(directory=web_dist / "assets"), name="assets"
        )

        def index() -> FileResponse:
            return FileResponse(index_file, headers={"Referrer-Policy": "no-referrer"})

        for path in WEB_PATHS:
            application.add_api_route(
                path, index, methods=["GET"], include_in_schema=False
            )

    return application


settings = Settings()
app = create_app(settings.web_dist, settings=settings)
