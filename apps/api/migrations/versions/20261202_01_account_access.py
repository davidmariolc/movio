"""Añadir persistencia de cuentas, sesiones y verificación."""

import sqlalchemy as sa
from alembic import op

revision = "20261202_01"
down_revision = "20261201_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    timestamp = sa.DateTime(timezone=True)
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("email_key", sa.String(), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(), nullable=False),
        sa.Column("verified_at", timestamp),
    )
    op.create_table(
        "email_tokens",
        sa.Column("digest", sa.String(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("purpose", sa.String(), nullable=False),
        sa.Column("expires_at", timestamp, nullable=False),
        sa.Column("consumed_at", timestamp),
    )
    op.create_index("ix_email_tokens_user_id", "email_tokens", ["user_id"])
    op.create_table(
        "sessions",
        sa.Column("digest", sa.String(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", timestamp, nullable=False),
        sa.Column("last_activity_at", timestamp, nullable=False),
        sa.Column("revoked_at", timestamp),
    )
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    op.create_table(
        "email_jobs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "token_digest",
            sa.String(),
            sa.ForeignKey("email_tokens.digest", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("payload", sa.LargeBinary()),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("next_attempt_at", timestamp, nullable=False),
        sa.Column("lease_until", timestamp),
        sa.Column("lease_id", sa.Uuid()),
    )
    op.create_index(
        "ix_email_jobs_schedule", "email_jobs", ["status", "next_attempt_at"]
    )
    op.create_table(
        "rate_limits",
        sa.Column("policy", sa.String(), primary_key=True),
        sa.Column("subject", sa.String(), primary_key=True),
        sa.Column("window_start", timestamp, primary_key=True),
        sa.Column("expires_at", timestamp, nullable=False),
        sa.Column("hits", sa.Integer(), nullable=False),
    )
    op.create_index("ix_rate_limits_expires_at", "rate_limits", ["expires_at"])


def downgrade() -> None:
    op.drop_table("rate_limits")
    op.drop_table("email_jobs")
    op.drop_table("sessions")
    op.drop_table("email_tokens")
    op.drop_table("users")
