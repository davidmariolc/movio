from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.features.health import router as health_router
from app.settings import Settings


def create_app(web_dist: Path | None = None) -> FastAPI:
    application = FastAPI(title="Movio")
    application.include_router(health_router, prefix="/api/v1")

    if web_dist is not None:
        index_file = web_dist / "index.html"
        application.mount(
            "/assets", StaticFiles(directory=web_dist / "assets"), name="assets"
        )

        @application.get("/", include_in_schema=False)
        def index() -> FileResponse:
            return FileResponse(index_file)

    return application


app = create_app(Settings().web_dist)
