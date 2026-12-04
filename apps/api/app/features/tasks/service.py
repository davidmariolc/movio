from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.features.auth.models import Account
from app.features.tasks.models import Task, TaskCreationRequest, TaskStatus
from app.features.tasks.schemas import (
    Board,
    BoardColumn,
    TaskCard,
    TaskCreated,
    TaskDetail,
    TaskInput,
)


class TaskError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def task_not_found() -> TaskError:
    return TaskError(404, "task_unavailable", "Esta tarea ya no está disponible.")


def get_task(session: Session, owner: UUID, task_id: UUID) -> Task:
    task = session.scalar(select(Task).where(Task.user_id == owner, Task.id == task_id))
    if task is None:
        raise task_not_found()
    return task


def read_board(session: Session, owner: UUID) -> Board:
    columns = {status: BoardColumn(status=status, tasks=[]) for status in TaskStatus}
    cards = session.execute(
        select(Task.status, Task.id, Task.title)
        .where(Task.user_id == owner)
        .order_by(Task.status, Task.position)
    )
    for status, task_id, title in cards:
        columns[status].tasks.append(TaskCard(id=task_id, title=title))
    return Board(columns=list(columns.values()))


def lock_board(session: Session, owner: UUID) -> None:
    session.execute(select(Account.id).where(Account.id == owner).with_for_update())


class TaskService:
    def __init__(self, db: sessionmaker[Session]) -> None:
        self.db = db

    def board(self, owner: UUID) -> Board:
        with self.db() as session:
            return read_board(session, owner)

    def detail(self, owner: UUID, task_id: UUID) -> TaskDetail:
        with self.db() as session:
            task = get_task(session, owner, task_id)
            return TaskDetail(
                id=task.id,
                title=task.title,
                description=task.description,
                status=task.status,
            )

    def create(
        self, owner: UUID, key: str, data: TaskInput
    ) -> tuple[TaskCreated, bool]:
        fingerprint = sha256(data.model_dump_json().encode()).hexdigest()
        with self.db.begin() as session:
            lock_board(session, owner)
            existing = session.get(TaskCreationRequest, (owner, key))
            if existing is not None:
                if existing.fingerprint != fingerprint:
                    raise TaskError(
                        409,
                        "idempotency_conflict",
                        "Esta clave de creación ya se usó con otros datos.",
                    )
                get_task(session, owner, existing.task_id)
                return TaskCreated(
                    id=existing.task_id, board=read_board(session, owner)
                ), False

            last_position = session.scalar(
                select(func.max(Task.position)).where(
                    Task.user_id == owner, Task.status == TaskStatus.PENDING
                )
            )
            task_id = uuid4()
            session.add(
                Task(
                    id=task_id,
                    user_id=owner,
                    title=data.title,
                    description=data.description,
                    status=TaskStatus.PENDING,
                    position=0 if last_position is None else last_position + 1,
                )
            )
            session.add(
                TaskCreationRequest(
                    user_id=owner,
                    key=key,
                    fingerprint=fingerprint,
                    task_id=task_id,
                )
            )
            return TaskCreated(id=task_id, board=read_board(session, owner)), True

    def edit(self, owner: UUID, task_id: UUID, data: TaskInput) -> Board:
        with self.db.begin() as session:
            lock_board(session, owner)
            task = get_task(session, owner, task_id)
            task.title = data.title
            task.description = data.description
            return read_board(session, owner)

    def delete(self, owner: UUID, task_id: UUID) -> Board:
        with self.db.begin() as session:
            lock_board(session, owner)
            session.delete(get_task(session, owner, task_id))
            return read_board(session, owner)
