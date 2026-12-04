import logging
from collections.abc import Callable, Coroutine
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Header, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from sqlalchemy.exc import SQLAlchemyError

from app.features.auth.routes import (
    COOKIE_NAME,
    Auth,
    ErrorNotice,
    ValidationNotice,
    require_origin,
    require_verified_user,
)
from app.features.auth.service import AuthError
from app.features.tasks.schemas import (
    DESCRIPTION_ERROR,
    TITLE_ERROR,
    Board,
    TaskCreated,
    TaskDetail,
    TaskInput,
    TaskMove,
)
from app.features.tasks.service import TaskError, TaskService

LOGGER = logging.getLogger(__name__)
UNAVAILABLE = "No pudimos acceder al tablero. Inténtalo de nuevo."
FIELD_ERRORS = {
    "title": TITLE_ERROR,
    "description": DESCRIPTION_ERROR,
    "idempotency-key": "Envía una clave de creación válida.",
    "task_id": "El identificador de la tarea no es válido.",
    "status": "Selecciona un estado válido.",
    "before_task_id": "Indica otra tarjeta como referencia o el final de la columna.",
}


def invalid_input(fields: dict[str, str]) -> JSONResponse:
    notice = ValidationNotice(
        code="invalid_input", message="Revisa los datos enviados.", fields=fields
    )
    return JSONResponse(notice.model_dump(), status_code=422)


class TaskRoute(APIRoute):
    def get_route_handler(
        self,
    ) -> Callable[[Request], Coroutine[object, object, Response]]:
        handler = super().get_route_handler()

        async def handle(request: Request) -> Response:
            try:
                response = await handler(request)
            except (AuthError, TaskError) as error:
                notice = ErrorNotice(code=error.code, message=error.message)
                response = JSONResponse(notice.model_dump(), status_code=error.status)
            except RequestValidationError as error:
                fields: dict[str, str] = {}
                for issue in error.errors():
                    field = str(issue["loc"][-1]).lower()
                    if field in FIELD_ERRORS and issue.get("type") != "extra_forbidden":
                        fields[field] = FIELD_ERRORS[field]
                    else:
                        fields["body"] = "Revisa los datos de la solicitud."
                response = invalid_input(fields)
            except SQLAlchemyError:
                LOGGER.warning("No se pudo consultar o actualizar el tablero.")
                notice = ErrorNotice(code="board_unavailable", message=UNAVAILABLE)
                response = JSONResponse(notice.model_dump(), status_code=503)
            response.headers["Cache-Control"] = "no-store"
            return response

        return handle


def get_tasks(auth: Auth) -> TaskService:
    return TaskService(auth.db)


def require_writer(
    request: Request,
    auth: Auth,
    token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
) -> UUID:
    require_origin(request, auth)
    return auth.require_verified_session(token, record_activity=True)


def require_creation_key(
    request: Request,
    key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            min_length=1,
            max_length=128,
            pattern=r"^[!-~]+$",
            description="Clave única para cada intento de alta.",
        ),
    ],
) -> str:
    if len(request.headers.getlist("Idempotency-Key")) != 1:
        raise RequestValidationError([{"loc": ("header", "idempotency-key")}])
    return key


Reader = Annotated[UUID, Depends(require_verified_user)]
Writer = Annotated[UUID, Depends(require_writer)]
Tasks = Annotated[TaskService, Depends(get_tasks)]
CreationKey = Annotated[str, Depends(require_creation_key)]

PRIVATE_HEADERS = {
    "Cache-Control": {
        "description": "La respuesta privada no se almacena en cachés HTTP.",
        "schema": {"type": "string", "enum": ["no-store"]},
    }
}
MISSING_TASK: dict[int | str, dict[str, object]] = {
    404: {"model": ErrorNotice, "description": "Tarea no disponible."}
}
WRITE_ERRORS: dict[int | str, dict[str, object]] = {
    403: {"model": ErrorNotice, "description": "Origen no autorizado."}
}

router = APIRouter(
    prefix="/api/v1",
    tags=["Tablero y tareas"],
    route_class=TaskRoute,
    responses={
        401: {"model": ErrorNotice, "description": "Sesión verificada requerida."},
        422: {"model": ValidationNotice, "description": "Datos inválidos."},
        503: {"model": ErrorNotice, "description": "Servicio no disponible."},
    },
)


@router.get("/board", responses={200: {"headers": PRIVATE_HEADERS}})
def board(owner: Reader, tasks: Tasks) -> Board:
    return tasks.board(owner)


@router.get(
    "/tasks/{task_id}", responses={200: {"headers": PRIVATE_HEADERS}} | MISSING_TASK
)
def detail(task_id: UUID, owner: Reader, tasks: Tasks) -> TaskDetail:
    return tasks.detail(owner, task_id)


@router.post(
    "/tasks",
    status_code=201,
    responses={
        200: {
            "model": TaskCreated,
            "description": "Alta ya guardada.",
            "headers": PRIVATE_HEADERS,
        },
        201: {"headers": PRIVATE_HEADERS},
        409: {"model": ErrorNotice, "description": "Clave de creación en conflicto."},
    }
    | MISSING_TASK
    | WRITE_ERRORS,
)
def create(
    data: TaskInput, response: Response, owner: Writer, key: CreationKey, tasks: Tasks
) -> TaskCreated:
    result, created = tasks.create(owner, key, data)
    if not created:
        response.status_code = 200
    return result


@router.put(
    "/tasks/{task_id}",
    responses={200: {"headers": PRIVATE_HEADERS}} | MISSING_TASK | WRITE_ERRORS,
)
def edit(task_id: UUID, data: TaskInput, owner: Writer, tasks: Tasks) -> Board:
    return tasks.edit(owner, task_id, data)


@router.delete(
    "/tasks/{task_id}",
    responses={200: {"headers": PRIVATE_HEADERS}} | MISSING_TASK | WRITE_ERRORS,
)
def delete(task_id: UUID, owner: Writer, tasks: Tasks) -> Board:
    return tasks.delete(owner, task_id)


@router.patch(
    "/tasks/{task_id}/move",
    summary="Mover o reordenar una tarea",
    description=(
        "Cambia de estado mediante el selector o coloca la tarjeta "
        "antes de una referencia. Devuelve el tablero después de guardar."
    ),
    responses={
        200: {"headers": PRIVATE_HEADERS},
        409: {"model": ErrorNotice, "description": "Posición no disponible."},
    }
    | MISSING_TASK
    | WRITE_ERRORS,
)
def move(task_id: UUID, data: TaskMove, owner: Writer, tasks: Tasks) -> Board:
    if data.mode == "position" and data.before_task_id == task_id:
        raise RequestValidationError([{"loc": ("body", "before_task_id")}])
    return tasks.move(owner, task_id, data)
