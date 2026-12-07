from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import timedelta
from secrets import token_urlsafe
from threading import Barrier, Event
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import ORMExecuteState, Session

from app.features.auth.models import Account, LoginSession
from app.features.auth.routes import COOKIE_NAME
from app.features.auth.service import AuthService, digest
from app.features.tasks.models import Task, TaskCreationRequest, TaskStatus
from app.main import create_app

ORIGIN = "https://movio.example.com"
BOARD = "/api/v1/board"
TASKS = "/api/v1/tasks"
MOVE_TO_PENDING = {"mode": "status", "status": "pending"}


@pytest.fixture
def client(auth_service: AuthService) -> TestClient:
    return TestClient(create_app(auth=auth_service), base_url=ORIGIN)


def account(
    auth: AuthService,
    *,
    verified: bool = True,
    expired: bool = False,
    revoked: bool = False,
) -> tuple[UUID, dict[str, str]]:
    user_id = uuid4()
    email = f"{user_id}@example.com"
    now = auth.clock()
    with auth.db.begin() as session:
        session.add(
            Account(
                id=user_id,
                email=email,
                email_key=email,
                password_hash="sintético",
                verified_at=now if verified else None,
            )
        )
    return user_id, session_headers(auth, user_id, expired=expired, revoked=revoked)


def session_headers(
    auth: AuthService, owner: UUID, *, expired: bool = False, revoked: bool = False
) -> dict[str, str]:
    token = token_urlsafe(32)
    now = auth.clock()
    last_activity = now - timedelta(days=7) if expired else now
    with auth.db.begin() as session:
        session.add(
            LoginSession(
                digest=digest(token),
                user_id=owner,
                created_at=last_activity,
                last_activity_at=last_activity,
                revoked_at=now if revoked else None,
            )
        )
    return {"Cookie": f"{COOKIE_NAME}={token}", "Origin": ORIGIN}


@contextmanager
def fail_after_task_flush(auth: AuthService) -> Iterator[None]:
    def reject_write(session: Session, _context: object) -> None:
        if any(isinstance(row, Task) for row in session.new | session.dirty):
            raise SQLAlchemyError("Fallo de persistencia inducido antes del commit")

    event.listen(auth.db, "after_flush", reject_write)
    try:
        yield
    finally:
        event.remove(auth.db, "after_flush", reject_write)


def task_positions(
    auth: AuthService, owner: UUID
) -> list[tuple[UUID, TaskStatus, int]]:
    with auth.db() as session:
        tasks = session.scalars(
            select(Task)
            .where(Task.user_id == owner)
            .order_by(Task.status, Task.position)
        )
        return [(task.id, task.status, task.position) for task in tasks]


def seed_tasks(auth: AuthService, owner: UUID, status: TaskStatus) -> tuple[UUID, ...]:
    task_ids = tuple(uuid4() for _ in range(3))
    with auth.db.begin() as session:
        session.add_all(
            Task(
                id=task_ids[position],
                user_id=owner,
                status=status,
                position=position,
                title=f"Tarea {position}",
                description=f"Descripción {position}",
            )
            for position in (2, 0, 1)
        )
    return task_ids


def test_board_columns_detail_and_saved_order(
    client: TestClient, auth_service: AuthService
) -> None:
    owner, headers = account(auth_service)
    response = client.get(BOARD, headers=headers)
    assert response.json() == {
        "columns": [{"status": status, "tasks": []} for status in TaskStatus]
    }
    assert response.headers["cache-control"] == "no-store"
    ids = seed_tasks(auth_service, owner, TaskStatus.IN_PROGRESS)
    columns = client.get(BOARD, headers=headers).json()["columns"]
    assert columns[1]["tasks"] == [
        {"id": str(task_id), "title": f"Tarea {position}"}
        for position, task_id in enumerate(ids)
    ]
    detail = client.get(f"{TASKS}/{ids[1]}", headers=headers)
    assert detail.json() == {
        "id": str(ids[1]),
        "title": "Tarea 1",
        "status": "in_progress",
        "description": "Descripción 1",
    }
    assert detail.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("status", ["missing", "unverified", "expired", "revoked"])
def test_every_private_operation_requires_authorization(
    client: TestClient, auth_service: AuthService, status: str
) -> None:
    owner, authorized = account(auth_service)
    ids = seed_tasks(auth_service, owner, TaskStatus.COMPLETED)
    headers = {"Origin": ORIGIN}
    if status != "missing":
        _, headers = account(
            auth_service,
            verified=status != "unverified",
            expired=status == "expired",
            revoked=status == "revoked",
        )
    for method, path, body in (
        ("GET", BOARD, None),
        ("GET", f"{TASKS}/{ids[0]}", None),
        ("POST", TASKS, {"title": "Tarea nueva"}),
        ("PUT", f"{TASKS}/{ids[0]}", {"title": "Reemplazo"}),
        ("DELETE", f"{TASKS}/{ids[0]}", None),
        ("PATCH", f"{TASKS}/{ids[0]}/move", MOVE_TO_PENDING),
    ):
        response = client.request(
            method,
            path,
            headers=headers | {"Idempotency-Key": "alta"},
            json=body,
        )
        assert response.status_code == 401
        assert response.json()["code"] == "session_required"
        assert response.headers["cache-control"] == "no-store"
    columns = client.get(BOARD, headers=authorized).json()["columns"]
    assert [task["id"] for task in columns[2]["tasks"]] == list(map(str, ids))


@pytest.mark.parametrize(
    ("data", "field"),
    [
        ({}, "title"),
        ({"title": ""}, "title"),
        ({"title": "\u0085\u3000"}, "title"),
        ({"title": "a" * 101}, "title"),
        ({"title": "válido", "description": "a" * 1001}, "description"),
        ({"title": "válido\x00"}, "title"),
        ({"title": "válido", "status": "completed"}, "body"),
        ({"title": "válido", "user_id": "ajeno"}, "body"),
    ],
)
def test_invalid_creations(
    client: TestClient, auth_service: AuthService, data: dict[str, str], field: str
) -> None:
    _, headers = account(auth_service)
    response = client.post(
        TASKS, json=data, headers=headers | {"Idempotency-Key": "alta"}
    )
    assert response.status_code == 422
    assert field in response.json()["fields"]
    assert not client.get(BOARD, headers=headers).json()["columns"][0]["tasks"]


def test_creation_is_idempotent_and_allows_duplicate_titles(
    client: TestClient, auth_service: AuthService
) -> None:
    _, headers = account(auth_service)
    title = "🌱" * 100
    description = "🌱" * 1000
    invalid_key = client.post(TASKS, headers=headers, json={"title": title})
    assert invalid_key.status_code == 422
    assert "idempotency-key" in invalid_key.json()["fields"]
    initial_headers = headers | {"Idempotency-Key": "primera"}
    created = client.post(
        TASKS,
        headers=initial_headers,
        json={"title": f"\u0085{title}\u3000", "description": description},
    )
    assert created.status_code == 201
    original_id = created.json()["id"]
    assert (
        client.get(f"{TASKS}/{original_id}", headers=headers).json()["description"]
        == description
    )
    duplicate = client.post(
        TASKS,
        headers=headers | {"Idempotency-Key": "segunda"},
        json={"title": title},
    )
    assert duplicate.status_code == 201
    assert duplicate.json()["id"] != original_id
    current = duplicate.json()["board"]
    assert current["columns"][0]["tasks"] == [
        {"id": original_id, "title": title},
        {"id": duplicate.json()["id"], "title": title},
    ]
    replay = client.post(
        TASKS,
        headers=initial_headers,
        json={"title": title, "description": description},
    )
    assert replay.status_code == 200
    assert replay.json() == {"id": original_id, "board": current}
    conflict = client.post(
        TASKS, headers=initial_headers, json={"title": "Otro título"}
    )
    assert conflict.status_code == 409
    assert client.get(BOARD, headers=headers).json() == current


def test_simultaneous_creations_get_distinct_positions(
    auth_service: AuthService,
) -> None:
    owner, headers = account(auth_service)
    application = create_app(auth=auth_service)
    barrier = Barrier(2, timeout=10)

    def write(title: str) -> int:
        local = TestClient(application, base_url=ORIGIN)
        barrier.wait()
        return local.post(
            TASKS,
            headers=headers | {"Idempotency-Key": title},
            json={"title": title},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert list(executor.map(write, ["Primera", "Segunda"])) == [201, 201]
    with auth_service.db() as session:
        tasks = session.scalars(
            select(Task).where(Task.user_id == owner).order_by(Task.position)
        ).all()
        assert [task.position for task in tasks] == [0, 1]
        assert {task.title for task in tasks} == {"Primera", "Segunda"}


def test_creation_and_idempotency_key_roll_back_together(
    client: TestClient, auth_service: AuthService
) -> None:
    owner, headers = account(auth_service)
    key = "alta-reintentada"
    headers["Idempotency-Key"] = key
    payload = {"title": "Enviar informe"}

    with fail_after_task_flush(auth_service):
        failed = client.post(TASKS, headers=headers, json=payload)

    assert failed.status_code == 503
    assert failed.json()["code"] == "board_unavailable"
    with auth_service.db() as session:
        assert session.get(TaskCreationRequest, (owner, key)) is None
        assert session.scalars(select(Task).where(Task.user_id == owner)).all() == []

    retried = client.post(TASKS, headers=headers, json=payload)
    assert retried.status_code == 201
    task_id = retried.json()["id"]
    assert task_positions(auth_service, owner) == [
        (UUID(task_id), TaskStatus.PENDING, 0)
    ]
    assert client.post(TASKS, headers=headers, json=payload).json()["id"] == task_id


def test_move_rolls_back_state_and_positions_in_both_columns(
    client: TestClient, auth_service: AuthService
) -> None:
    owner, headers = account(auth_service)
    _, moving, _ = seed_tasks(auth_service, owner, TaskStatus.PENDING)
    _, before, _ = seed_tasks(auth_service, owner, TaskStatus.IN_PROGRESS)
    original_positions = task_positions(auth_service, owner)
    original_board = client.get(BOARD, headers=headers).json()

    with fail_after_task_flush(auth_service):
        failed = client.patch(
            f"{TASKS}/{moving}/move",
            headers=headers,
            json={
                "mode": "position",
                "status": "in_progress",
                "before_task_id": str(before),
            },
        )

    assert failed.status_code == 503
    assert failed.json()["code"] == "board_unavailable"
    assert task_positions(auth_service, owner) == original_positions
    assert client.get(BOARD, headers=headers).json() == original_board


def test_simultaneous_creation_with_the_same_key_returns_the_same_task(
    auth_service: AuthService,
) -> None:
    owner, first = account(auth_service)
    second = session_headers(auth_service, owner)
    application = create_app(auth=auth_service)
    barrier = Barrier(2, timeout=10)

    def create(headers: dict[str, str]) -> tuple[int, str]:
        with TestClient(application, base_url=ORIGIN) as browser:
            barrier.wait()
            response = browser.post(
                TASKS,
                headers=headers | {"Idempotency-Key": "misma-alta"},
                json={"title": "Enviar informe"},
            )
        return response.status_code, response.json()["id"]

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = sorted(executor.map(create, [first, second]))
    task_id = results[0][1]
    assert results == [(200, task_id), (201, task_id)]
    assert task_positions(auth_service, owner) == [
        (UUID(task_id), TaskStatus.PENDING, 0)
    ]


def test_last_committed_edit_wins_and_edit_after_delete_is_rejected(
    auth_service: AuthService,
) -> None:
    owner, first = account(auth_service)
    second = session_headers(auth_service, owner)
    _, task_id, _ = seed_tasks(auth_service, owner, TaskStatus.IN_PROGRESS)
    path = f"{TASKS}/{task_id}"
    application = create_app(auth=auth_service)
    first_flushed = Event()
    second_at_lock = Event()
    release_commit = Event()

    def wait_before_commit(session: Session, _context: object) -> None:
        if any(
            isinstance(row, Task) and row.title == "Primera" for row in session.dirty
        ):
            first_flushed.set()
            assert release_commit.wait(timeout=10)

    def observe_second_lock(state: ORMExecuteState) -> None:
        if first_flushed.is_set() and str(state.statement).endswith("FOR UPDATE"):
            second_at_lock.set()

    event.listen(auth_service.db, "after_flush", wait_before_commit)
    event.listen(auth_service.db, "do_orm_execute", observe_second_lock)
    try:
        with (
            TestClient(application, base_url=ORIGIN) as first_browser,
            TestClient(application, base_url=ORIGIN) as second_browser,
            ThreadPoolExecutor(max_workers=2) as executor,
        ):
            first_edit = executor.submit(
                first_browser.put, path, headers=first, json={"title": "Primera"}
            )
            try:
                assert first_flushed.wait(timeout=10)
                assert (
                    second_browser.get(path, headers=second).json()["title"]
                    == "Tarea 1"
                )
                second_edit = executor.submit(
                    second_browser.put, path, headers=second, json={"title": "Segunda"}
                )
                assert second_at_lock.wait(timeout=10)
            finally:
                release_commit.set()
            assert first_edit.result(timeout=10).status_code == 200
            assert second_edit.result(timeout=10).status_code == 200
            for browser, headers in ((first_browser, first), (second_browser, second)):
                assert browser.get(path, headers=headers).json()["title"] == "Segunda"
                assert browser.get(BOARD, headers=headers).json()["columns"][1][
                    "tasks"
                ][1] == {"id": str(task_id), "title": "Segunda"}

            assert first_browser.delete(path, headers=first).status_code == 200
            stale = second_browser.put(path, headers=second, json={"title": "Obsoleta"})
            assert stale.status_code == 404
            assert stale.json()["code"] == "task_unavailable"
            assert all(row[0] != task_id for row in task_positions(auth_service, owner))
    finally:
        event.remove(auth_service.db, "do_orm_execute", observe_second_lock)
        event.remove(auth_service.db, "after_flush", wait_before_commit)


@pytest.mark.parametrize("status", list(TaskStatus))
def test_edit_and_delete_preserve_order(
    client: TestClient, auth_service: AuthService, status: TaskStatus
) -> None:
    owner, headers = account(auth_service)
    first, middle, last = seed_tasks(auth_service, owner, status)
    path = f"{TASKS}/{middle}"
    invalid = client.put(path, json={"title": " "}, headers=headers)
    assert invalid.status_code == 422
    assert client.get(path, headers=headers).json()["title"] == "Tarea 1"
    edited = client.put(path, json={"title": " Cambio "}, headers=headers)
    assert edited.status_code == 200
    column = next(item for item in edited.json()["columns"] if item["status"] == status)
    assert [item["id"] for item in column["tasks"]] == [
        str(first),
        str(middle),
        str(last),
    ]
    assert client.get(path, headers=headers).json() == {
        "id": str(middle),
        "title": "Cambio",
        "status": status,
        "description": None,
    }
    with auth_service.db() as session:
        task = session.get(Task, middle)
        assert task is not None and task.position == 1 and task.status == status
    deleted = client.delete(path, headers=headers)
    assert deleted.status_code == 200
    column = next(
        item for item in deleted.json()["columns"] if item["status"] == status
    )
    assert [item["id"] for item in column["tasks"]] == [str(first), str(last)]
    assert client.get(path, headers=headers).status_code == 404
    assert (
        client.put(path, json={"title": "Vista antigua"}, headers=headers).status_code
        == 404
    )
    assert client.get(BOARD, headers=headers).json() == deleted.json()


def test_replaying_a_deleted_creation_does_not_restore_it(
    client: TestClient, auth_service: AuthService
) -> None:
    _, headers = account(auth_service)
    headers |= {"Idempotency-Key": "tarea"}
    data = {"title": "Tarea"}
    created = client.post(TASKS, json=data, headers=headers)
    path = f"{TASKS}/{created.json()['id']}"
    assert client.delete(path, headers=headers).status_code == 200
    assert client.post(TASKS, json=data, headers=headers).status_code == 404
    assert not client.get(BOARD, headers=headers).json()["columns"][0]["tasks"]


def test_account_isolation_and_origin_validation(
    client: TestClient, auth_service: AuthService
) -> None:
    _, first = account(auth_service)
    _, second = account(auth_service)
    first |= {"Idempotency-Key": "alta"}
    second |= {"Idempotency-Key": "alta"}
    created = client.post(TASKS, json={"title": "Primera cuenta"}, headers=first)
    task = created.json()["id"]
    path = f"{TASKS}/{task}"
    assert not client.get(BOARD, headers=second).json()["columns"][0]["tasks"]
    own = client.post(TASKS, json={"title": "Segunda cuenta"}, headers=second)
    assert own.status_code == 201
    assert own.json()["board"]["columns"][0]["tasks"] == [
        {"id": own.json()["id"], "title": "Segunda cuenta"}
    ]
    for method, data in (("GET", None), ("PUT", {"title": "Cambio"}), ("DELETE", None)):
        foreign = client.request(method, path, headers=second, json=data)
        missing = client.request(
            method, f"{TASKS}/{uuid4()}", headers=second, json=data
        )
        assert foreign.status_code == missing.status_code == 404
        assert foreign.json() == missing.json()
    for headers in (
        {name: value for name, value in first.items() if name != "Origin"},
        first | {"Origin": "https://otro.example.com"},
    ):
        for method, address, data in (
            ("POST", TASKS, {"title": "Otra tarea"}),
            ("PUT", path, {"title": "Cambio"}),
            ("DELETE", path, None),
            ("PATCH", f"{path}/move", MOVE_TO_PENDING),
        ):
            assert (
                client.request(method, address, headers=headers, json=data).status_code
                == 403
            )
    assert client.get(path, headers=first).json()["title"] == "Primera cuenta"
    assert client.get(BOARD, headers=first).json() == created.json()["board"]


def test_openapi_describes_the_board_contract() -> None:
    paths = create_app().openapi()["paths"]
    creation = paths[TASKS]["post"]
    assert {"200", "201", "401", "403", "404", "409", "422", "503"} <= creation[
        "responses"
    ].keys()
    assert any(
        param["name"] == "Idempotency-Key"
        and param["in"] == "header"
        and param["required"]
        for param in creation["parameters"]
    )
    assert "Cache-Control" in paths[BOARD]["get"]["responses"]["200"]["headers"]
    detail = paths[f"{TASKS}/{{task_id}}"]
    for method in ("put", "delete"):
        assert {"200", "401", "403", "404", "422", "503"} <= detail[method][
            "responses"
        ].keys()
    move = paths[f"{TASKS}/{{task_id}}/move"]["patch"]
    assert {"200", "401", "403", "404", "409", "422", "503"} <= move["responses"].keys()
    assert "Cache-Control" in move["responses"]["200"]["headers"]
    body = move["requestBody"]["content"]["application/json"]["schema"]
    assert set(body["discriminator"]["mapping"]) == {"status", "position"}


@pytest.mark.parametrize("mode", ["status", "position"])
@pytest.mark.parametrize(
    ("source", "destination"),
    [(source, dest) for source in TaskStatus for dest in TaskStatus if source != dest],
)
def test_move_between_any_two_statuses(
    client: TestClient,
    auth_service: AuthService,
    mode: str,
    source: TaskStatus,
    destination: TaskStatus,
) -> None:
    owner, headers = account(auth_service)
    first, task, last = map(str, seed_tasks(auth_service, owner, source))
    target = list(map(str, seed_tasks(auth_service, owner, destination)))
    data = {"mode": mode, "status": destination.value}
    if mode == "position":
        data["before_task_id"] = target[1]
    response = client.patch(f"{TASKS}/{task}/move", json=data, headers=headers)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    board = response.json()
    assert board == client.get(BOARD, headers=headers).json()
    columns = {
        column["status"]: [card["id"] for card in column["tasks"]]
        for column in board["columns"]
    }
    assert columns[source] == [first, last]
    assert columns[destination] == (
        [*target, task] if mode == "status" else [target[0], task, *target[1:]]
    )
    detail = client.get(f"{TASKS}/{task}", headers=headers).json()
    assert detail["status"] == destination
    assert detail["description"] == "Descripción 1"


def test_move_to_first_last_and_empty_with_gaps_in_saved_order(
    client: TestClient, auth_service: AuthService
) -> None:
    owner, headers = account(auth_service)
    first, removed, last = map(str, seed_tasks(auth_service, owner, TaskStatus.PENDING))
    assert client.delete(f"{TASKS}/{removed}", headers=headers).status_code == 200
    path = f"{TASKS}/{last}/move"

    def persisted() -> list[tuple[str, TaskStatus, int]]:
        with auth_service.db() as session:
            tasks = session.scalars(
                select(Task).where(Task.user_id == owner).order_by(Task.position)
            )
            return [(str(task.id), task.status, task.position) for task in tasks]

    for data in (
        MOVE_TO_PENDING,
        MOVE_TO_PENDING | {"mode": "position", "before_task_id": None},
    ):
        response = client.patch(path, json=data, headers=headers)
        assert response.status_code == 200
        assert persisted() == [
            (first, TaskStatus.PENDING, 0),
            (last, TaskStatus.PENDING, 2),
        ]

    for destination, before, expected in (
        (
            TaskStatus.PENDING,
            first,
            [(last, TaskStatus.PENDING, 0), (first, TaskStatus.PENDING, 1)],
        ),
        (
            TaskStatus.PENDING,
            None,
            [(first, TaskStatus.PENDING, 0), (last, TaskStatus.PENDING, 1)],
        ),
    ):
        response = client.patch(
            path,
            json={"mode": "position", "status": destination, "before_task_id": before},
            headers=headers,
        )
        assert response.status_code == 200
        assert persisted() == expected

    moved = client.patch(
        path,
        json={"mode": "position", "status": "completed", "before_task_id": None},
        headers=headers,
    )
    assert moved.status_code == 200
    assert moved.json()["columns"][2]["tasks"] == [{"id": last, "title": "Tarea 2"}]
    assert moved.json() == client.get(BOARD, headers=headers).json()


def test_move_rejects_invalid_or_unavailable_references_without_changes(
    client: TestClient, auth_service: AuthService
) -> None:
    owner, headers = account(auth_service)
    second_owner, second_headers = account(auth_service)
    task, other_column, _ = map(
        str, seed_tasks(auth_service, owner, TaskStatus.PENDING)
    )
    foreign, *_ = map(str, seed_tasks(auth_service, second_owner, TaskStatus.COMPLETED))
    initial = client.get(BOARD, headers=headers).json()
    second_initial = client.get(BOARD, headers=second_headers).json()
    unavailable = [
        client.patch(f"{TASKS}/{target}/move", json=MOVE_TO_PENDING, headers=headers)
        for target in (foreign, uuid4())
    ]
    assert all(response.status_code == 404 for response in unavailable)
    assert unavailable[0].json() == unavailable[1].json()

    data = {"mode": "position", "status": "completed"}
    path = f"{TASKS}/{task}/move"
    conflicts = [
        client.patch(path, json=data | {"before_task_id": ref}, headers=headers)
        for ref in (foreign, str(uuid4()), other_column)
    ]
    assert all(response.status_code == 409 for response in conflicts)
    assert all(response.json() == conflicts[0].json() for response in conflicts)
    for invalid in (
        {},
        data,
        data | {"before_task_id": task},
        data | {"before_task_id": "inválida"},
        MOVE_TO_PENDING | {"status": "inválido"},
        MOVE_TO_PENDING | {"before_task_id": None},
    ):
        response = client.patch(path, json=invalid, headers=headers)
        assert response.status_code == 422
        assert response.json()["fields"]
    assert client.get(BOARD, headers=headers).json() == initial
    assert client.get(BOARD, headers=second_headers).json() == second_initial
