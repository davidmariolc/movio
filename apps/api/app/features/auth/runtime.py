import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

import httpx
from cryptography.fernet import Fernet
from fastapi import FastAPI
from pydantic import EmailStr, TypeAdapter
from sqlalchemy import create_engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from app.features.auth.mail import ResendTransport, SmtpTransport, VerificationMailer
from app.features.auth.service import AuthService
from app.settings import Settings

LOGGER = logging.getLogger(__name__)


async def process_mail(mailer: VerificationMailer, stop: asyncio.Event) -> None:
    next_cleanup = 0.0
    while not stop.is_set():
        try:
            now = asyncio.get_running_loop().time()
            if now >= next_cleanup:
                await asyncio.to_thread(mailer.purge_expired_quotas)
                next_cleanup = now + 3600
            if await asyncio.to_thread(mailer.process_one):
                continue
        except SQLAlchemyError:
            LOGGER.warning("No se pudo consultar o actualizar la cola de verificación.")
        try:
            await asyncio.wait_for(stop.wait(), timeout=1)
        except TimeoutError:
            pass


@asynccontextmanager
async def account_runtime(application: FastAPI) -> AsyncIterator[None]:
    if application.state.auth is not None:
        yield
        return

    settings: Settings = application.state.settings
    origin = settings.app_origin
    sender = settings.mail_from
    queue_key = settings.email_queue_key
    if not (origin and sender and queue_key and settings.mail_transport):
        yield
        return

    try:
        url = urlsplit(origin)
        expected_origin = f"{url.scheme}://{url.netloc}"
        if (
            origin != expected_origin
            or not url.hostname
            or url.username
            or url.password
        ):
            raise ValueError
        local_http = url.scheme == "http" and url.hostname in {
            "localhost",
            "127.0.0.1",
            "::1",
        }
        if url.scheme != "https" and not (
            settings.mail_transport == "mailpit" and local_http
        ):
            raise ValueError
        if settings.mail_transport == "resend" and not settings.resend_api_key:
            raise ValueError
        sender = str(TypeAdapter(EmailStr).validate_python(sender))
        cipher = Fernet(queue_key.get_secret_value().encode())
        database_url = settings.postgres_url()
    except ValueError:
        LOGGER.warning("Revisa la configuración del acceso a cuentas de Movio.")
        yield
        return

    engine = create_engine(database_url, pool_pre_ping=True, hide_parameters=True)
    http = httpx.Client(trust_env=False)
    auth = AuthService(sessionmaker(engine), settings, cipher)
    transport: ResendTransport | SmtpTransport
    if settings.mail_transport == "resend" and settings.resend_api_key is not None:
        transport = ResendTransport(
            http, settings.resend_api_key.get_secret_value(), sender
        )
    else:
        transport = SmtpTransport(settings.mailpit_host, settings.mailpit_port, sender)
    application.state.auth = auth
    stop = asyncio.Event()
    worker = asyncio.create_task(
        process_mail(VerificationMailer(auth, transport, origin), stop)
    )
    try:
        yield
    finally:
        stop.set()
        await worker
        application.state.auth = None
        http.close()
        engine.dispose()
