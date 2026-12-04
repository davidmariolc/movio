import sqlalchemy as sa
from alembic import op

revision = "20261203_01"
down_revision = "20261202_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tasks",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("description", sa.String(1000)),
        sa.Column(
            "status",
            sa.Enum(
                "pending",
                "in_progress",
                "completed",
                name="task_status",
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "char_length(title) BETWEEN 1 AND 100", name="task_title_length"
        ),
        sa.CheckConstraint("position >= 0", name="task_position_nonnegative"),
        sa.UniqueConstraint(
            "user_id", "status", "position", name="task_order", deferrable=True
        ),
    )
    op.create_table(
        "task_creation_requests",
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("key", sa.String(128), primary_key=True),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("task_id", sa.Uuid(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("task_creation_requests")
    op.drop_table("tasks")
