from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field

from app.features.tasks.models import TaskStatus

TITLE_ERROR = "Escribe un título de entre 1 y 100 caracteres válidos."
DESCRIPTION_ERROR = "Escribe una descripción de hasta 1.000 caracteres válidos."


def trim_title(value: object) -> object:
    # Use the same Unicode White_Space set as the web form.
    whitespace = "\t\n\v\f\r \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004"
    whitespace += "\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000"
    return value.strip(whitespace) if isinstance(value, str) else value


def validate_text(value: str) -> str:
    if "\x00" in value or any(0xD800 <= ord(char) <= 0xDFFF for char in value):
        raise ValueError("El texto contiene caracteres no válidos.")
    return value


class TaskInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Annotated[
        str,
        Field(min_length=1, max_length=100),
        BeforeValidator(trim_title),
        AfterValidator(validate_text),
    ]
    description: (
        Annotated[str, Field(max_length=1000), AfterValidator(validate_text)] | None
    ) = None


class TaskStatusMove(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["status"]
    status: TaskStatus


class TaskPositionMove(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["position"]
    status: TaskStatus
    before_task_id: Annotated[
        UUID | None, Field(description="Tarjeta siguiente, o nulo para el final.")
    ]


TaskMove = Annotated[TaskStatusMove | TaskPositionMove, Field(discriminator="mode")]


class TaskCard(BaseModel):
    id: UUID
    title: str


class TaskDetail(TaskCard):
    status: TaskStatus
    description: str | None


class BoardColumn(BaseModel):
    status: TaskStatus
    tasks: list[TaskCard]


class Board(BaseModel):
    columns: list[BoardColumn]


class TaskCreated(BaseModel):
    id: UUID
    board: Board
