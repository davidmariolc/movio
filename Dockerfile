FROM node:24.15.0-bookworm-slim AS web-build
WORKDIR /build
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY tests/e2e/package.json tests/e2e/package.json
RUN corepack enable pnpm && pnpm --filter @movio/web install --frozen-lockfile
COPY apps/web/ apps/web/
RUN pnpm -C apps/web run build

FROM ghcr.io/astral-sh/uv:0.13.10 AS uv

FROM python:3.13-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WEB_DIST=/app/apps/web/dist
WORKDIR /app/apps/api
COPY --from=uv /uv /usr/local/bin/uv
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --locked --no-dev --no-cache
COPY apps/api/app/ app/
COPY apps/api/alembic.ini ./
COPY apps/api/migrations/ migrations/
COPY --from=web-build /build/apps/web/dist /app/apps/web/dist
USER 10001:10001
EXPOSE 8000
CMD ["sh", "-c", "exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
