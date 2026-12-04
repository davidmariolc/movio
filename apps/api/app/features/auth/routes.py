import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, FastAPI, Request, Response
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field, ValidationInfo, field_validator
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.base import RequestResponseEndpoint

from app.features.auth.service import SESSION_LIFETIME, AuthError, AuthService

AUTH_PREFIX = "/api/v1/auth"
COOKIE_NAME = "movio_session"
VERIFICATION_MESSAGE = "Si corresponde, recibirás un enlace de verificación por correo."
RECOVERY_MESSAGE = "Si corresponde, recibirás un enlace para restablecer tu contraseña."
AUTH_UNAVAILABLE = "El servicio de acceso no está disponible."
LOGGER = logging.getLogger(__name__)
FIELD_ERRORS = {
    "email": "Introduce una dirección de correo válida.",
    "password_confirmation": "Las contraseñas deben coincidir.",
    "token": "Este enlace no es válido o ya no está disponible.",
}


class EmailInput(BaseModel):
    email: EmailStr


class LoginInput(EmailInput):
    password: Annotated[
        str, Field(min_length=1, max_length=128, json_schema_extra={"writeOnly": True})
    ]


class NewPasswordInput(BaseModel):
    password: Annotated[
        str, Field(min_length=15, max_length=128, json_schema_extra={"writeOnly": True})
    ]
    password_confirmation: Annotated[
        str, Field(max_length=128, json_schema_extra={"writeOnly": True})
    ]

    @field_validator("password_confirmation")
    @classmethod
    def match_password(cls, confirmation: str, info: ValidationInfo) -> str:
        if "password" in info.data and confirmation != info.data["password"]:
            raise ValueError("Las contraseñas deben coincidir.")
        return confirmation


class RegistrationInput(EmailInput, NewPasswordInput):
    pass


class VerificationInput(BaseModel):
    token: Annotated[str, Field(max_length=256, json_schema_extra={"writeOnly": True})]


class RecoveryInput(VerificationInput, NewPasswordInput):
    pass


class VerificationNotice(BaseModel):
    message: str


class ErrorNotice(BaseModel):
    code: str
    message: str


class ValidationNotice(ErrorNotice):
    fields: dict[str, str]


POST_ERRORS: dict[int | str, dict[str, object]] = {
    403: {"model": ErrorNotice, "description": "Origen o verificación requeridos."},
    422: {"model": ValidationNotice, "description": "Datos inválidos."},
}
RATE_LIMIT: dict[int | str, dict[str, object]] = {
    429: {
        "model": ErrorNotice,
        "description": "Límite de intentos alcanzado.",
        "headers": {
            "Retry-After": {
                "description": "Segundos hasta la próxima ventana.",
                "schema": {"type": "integer"},
            }
        },
    }
}


def get_auth(request: Request) -> AuthService:
    service: AuthService | None = request.app.state.auth
    if service is None:
        raise AuthError(503, "auth_unavailable", AUTH_UNAVAILABLE)
    return service


Auth = Annotated[AuthService, Depends(get_auth)]


def require_origin(request: Request, service: Auth) -> None:
    if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.headers.getlist(
        "origin"
    ) != [service.settings.app_origin]:
        raise AuthError(
            403, "invalid_origin", "No se pudo comprobar el origen de la solicitud."
        )


def client_ip(request: Request) -> str:
    return request.client.host if request.client is not None else "unknown"


def require_verified_user(
    service: Auth, token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None
) -> UUID:
    return service.require_verified_session(token)


router = APIRouter(
    prefix=AUTH_PREFIX,
    tags=["Acceso"],
    dependencies=[Depends(require_origin)],
    responses={503: {"model": ErrorNotice, "description": AUTH_UNAVAILABLE}},
)


@router.post("/register", status_code=202, responses=POST_ERRORS | RATE_LIMIT)
def register(
    data: RegistrationInput, request: Request, service: Auth
) -> VerificationNotice:
    service.register(data.email, data.password, client_ip(request))
    return VerificationNotice(message=VERIFICATION_MESSAGE)


@router.post(
    "/verification/resend", status_code=202, responses=POST_ERRORS | RATE_LIMIT
)
def resend(data: EmailInput, request: Request, service: Auth) -> VerificationNotice:
    service.resend(data.email, client_ip(request))
    return VerificationNotice(message=VERIFICATION_MESSAGE)


@router.post(
    "/verification/confirm",
    status_code=204,
    responses=POST_ERRORS
    | {400: {"model": ErrorNotice, "description": "Enlace inválido."}},
)
def confirm(data: VerificationInput, service: Auth) -> None:
    service.confirm(data.token)


@router.post(
    "/password-recovery/request", status_code=202, responses=POST_ERRORS | RATE_LIMIT
)
def request_recovery(
    data: EmailInput, request: Request, service: Auth
) -> VerificationNotice:
    service.request_recovery(data.email, client_ip(request))
    return VerificationNotice(message=RECOVERY_MESSAGE)


@router.post(
    "/password-recovery/confirm",
    status_code=204,
    responses=POST_ERRORS
    | {400: {"model": ErrorNotice, "description": "Enlace inválido."}},
)
def reset_password(data: RecoveryInput, service: Auth) -> None:
    service.reset_password(data.token, data.password)


@router.post(
    "/login",
    status_code=204,
    responses=POST_ERRORS
    | RATE_LIMIT
    | {401: {"model": ErrorNotice, "description": "Credenciales inválidas."}},
)
def login(
    data: LoginInput, request: Request, response: Response, service: Auth
) -> None:
    token = service.login(data.email, data.password, client_ip(request))
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        secure=bool(
            service.settings.app_origin
            and service.settings.app_origin.startswith("https://")
        ),
        httponly=True,
        samesite="lax",
        path="/",
    )


@router.get(
    "/session",
    description="Comprueba la sesión sin registrar actividad.",
    status_code=204,
    dependencies=[Depends(require_verified_user)],
    responses={401: {"model": ErrorNotice, "description": "Sesión inválida."}},
)
def session() -> None:
    pass


@router.post(
    "/session/activity",
    status_code=204,
    description="Autoriza y registra una acción privada del usuario.",
    responses={
        401: {"model": ErrorNotice, "description": "Sesión inválida."},
        403: POST_ERRORS[403],
    },
)
def session_activity(
    service: Auth, token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None
) -> None:
    service.require_verified_session(token, record_activity=True)


@router.post(
    "/logout",
    status_code=204,
    responses={
        204: {"description": "Sesión cerrada y cookie expirada."},
        403: POST_ERRORS[403],
    },
)
def logout(
    response: Response,
    service: Auth,
    token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
) -> None:
    service.logout(token)
    response.delete_cookie(
        COOKIE_NAME,
        path="/",
        secure=bool(
            service.settings.app_origin
            and service.settings.app_origin.startswith("https://")
        ),
        httponly=True,
        samesite="lax",
    )


def is_auth_request(request: Request) -> bool:
    return request.url.path.startswith(f"{AUTH_PREFIX}/")


def install_auth_routes(application: FastAPI) -> None:
    application.include_router(router)

    @application.middleware("http")
    async def prevent_auth_caching(
        request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        response = await call_next(request)
        if is_auth_request(request):
            response.headers["Cache-Control"] = "no-store"
        return response

    @application.exception_handler(AuthError)
    async def auth_error(_request: Request, error: AuthError) -> JSONResponse:
        headers = (
            {"Retry-After": str(error.retry_after)}
            if error.retry_after is not None
            else None
        )
        notice = ErrorNotice(code=error.code, message=error.message)
        return JSONResponse(
            notice.model_dump(), status_code=error.status, headers=headers
        )

    @application.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, error: SQLAlchemyError) -> JSONResponse:
        if not is_auth_request(request):
            raise error
        LOGGER.warning("No se pudo consultar o actualizar el estado de acceso.")
        notice = ErrorNotice(code="auth_unavailable", message=AUTH_UNAVAILABLE)
        return JSONResponse(notice.model_dump(), status_code=503)

    @application.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request, error: RequestValidationError
    ) -> Response:
        if not is_auth_request(request):
            return await request_validation_exception_handler(request, error)
        fields: dict[str, str] = {}
        for issue in error.errors():
            location = issue.get("loc", ())
            field = (
                location[-1] if location and isinstance(location[-1], str) else "body"
            )
            if field == "password":
                fields[field] = (
                    "Usa entre 15 y 128 caracteres."
                    if not request.url.path.endswith("/login")
                    else "Introduce tu contraseña."
                )
            elif field in FIELD_ERRORS:
                fields[field] = FIELD_ERRORS[field]
            else:
                fields["body"] = "Revisa los datos enviados."
        notice = ValidationNotice(
            code="invalid_input",
            message="Revisa los datos del formulario.",
            fields=fields,
        )
        return JSONResponse(notice.model_dump(), status_code=422)
