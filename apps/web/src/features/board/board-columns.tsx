import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { Board, TaskCard, TaskStatus } from "./board-api";

export const statusLabel: Record<TaskStatus, string> = {
  completed: "Finalizada",
  in_progress: "En progreso",
  pending: "Pendiente",
};

const emptyMessage: Record<TaskStatus, string> = {
  completed: "Aquí aparecerán las tareas que termines.",
  in_progress: "Aquí aparecerán las tareas que estés haciendo.",
  pending: "Crea una tarea para empezar.",
};

const statusColor: Record<TaskStatus, string> = {
  completed: "bg-emerald-600",
  in_progress: "bg-amber-500",
  pending: "bg-stone-400",
};

export const BoardColumns = ({
  board,
  onOpen,
}: {
  board: Board;
  onOpen: (task: TaskCard, trigger: HTMLButtonElement) => void;
}) => (
  <div className="grid items-start gap-4 md:grid-cols-3 lg:gap-6">
    {board.columns.map(({ status, tasks }) => (
      <section
        aria-labelledby={`column-${status}`}
        className="min-h-52 min-w-0 rounded-xl border border-border bg-muted/55 p-4 lg:p-5"
        key={status}
      >
        <header className="mb-4 flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn("size-2 shrink-0 rounded-full", statusColor[status])}
          />
          <h2
            className="min-w-0 flex-1 text-sm font-semibold"
            id={`column-${status}`}
          >
            {statusLabel[status]}
          </h2>
          <span className="rounded-md bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {tasks.length}
            <span className="sr-only">
              {" "}
              {tasks.length === 1 ? "tarea" : "tareas"}
            </span>
          </span>
        </header>
        {tasks.length ? (
          <ol className="grid gap-2.5" aria-label={statusLabel[status]}>
            {tasks.map((task) => (
              <li className="min-w-0" key={task.id}>
                <Card className="gap-0 rounded-xl p-0 sm:p-0">
                  <button
                    className="block w-full rounded-xl px-3.5 py-3 text-left text-sm leading-relaxed font-medium wrap-break-word hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    onClick={(event) => onOpen(task, event.currentTarget)}
                    type="button"
                  >
                    {task.title}
                  </button>
                </Card>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-lg border border-dashed border-stone-300 px-3 py-6 text-center text-sm text-muted-foreground">
            {emptyMessage[status]}
          </p>
        )}
      </section>
    ))}
  </div>
);
