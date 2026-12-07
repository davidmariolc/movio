import { Accessibility } from "@dnd-kit/dom";
import {
  DragDropProvider,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
} from "@dnd-kit/react";
import type { DragMoveEvent } from "@dnd-kit/react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { useState } from "react";
import type { RefObject } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { taskStatuses } from "./board-api";
import type { Board, TaskCard, TaskMove, TaskStatus } from "./board-api";
import { moveTask } from "./board-order";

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

interface BoardActions {
  detailDisabled: boolean;
  movementDisabled: boolean;
  onMove: (move: TaskMove, trigger?: HTMLElement) => void;
  onOpen: (task: TaskCard, trigger: HTMLButtonElement) => void;
}

type DragMove = Extract<TaskMove, { mode: "position" }>;

const pointerSensors = [PointerSensor];

const dragPlacement = (
  container: HTMLDivElement | null,
  { position, source }: DragMoveEvent["operation"]
): DragMove | undefined => {
  if (typeof source?.id !== "string" || !container) {
    return undefined;
  }
  const { x, y } = position.current;
  const column = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>("[data-column-status]");
  const status = taskStatuses.find(
    (candidate) => candidate === column?.dataset.columnStatus
  );
  if (!(column && status && container.contains(column))) {
    return undefined;
  }
  const before = [
    ...column.querySelectorAll<HTMLElement>("[data-task-id]"),
  ].find((card) => {
    if (card.dataset.taskId === source.id) {
      return false;
    }
    const { height, top } = card.getBoundingClientRect();
    return y < top + height / 2;
  });
  return {
    beforeTaskId: before?.dataset.taskId ?? null,
    mode: "position",
    status,
    taskId: source.id,
  };
};

const TaskListItem = ({
  beforeDown,
  beforeUp,
  detailDisabled,
  insertBefore,
  movementDisabled,
  onMove,
  onOpen,
  status,
  task,
}: BoardActions & {
  beforeDown: string | null | undefined;
  beforeUp: string | undefined;
  insertBefore: boolean;
  status: TaskStatus;
  task: TaskCard;
}) => {
  const { handleRef, isDragSource, ref } = useDraggable({
    disabled: movementDisabled,
    id: task.id,
  });
  return (
    <li
      className={cn(
        "relative min-w-0",
        insertBefore &&
          "before:absolute before:inset-x-0 before:-top-1.5 before:h-0.5 before:rounded-full before:bg-primary"
      )}
      data-task-id={task.id}
      ref={ref}
    >
      <Card
        className={cn(
          "gap-0 rounded-xl p-0 sm:p-0",
          isDragSource && "opacity-50"
        )}
      >
        <div className="flex items-start gap-1 px-1">
          <span
            aria-hidden="true"
            className="mt-1.5 grid size-8 shrink-0 touch-none place-items-center rounded-lg text-muted-foreground data-[draggable=true]:cursor-grab data-[draggable=true]:hover:bg-muted"
            data-drag-handle=""
            data-draggable={!movementDisabled}
            ref={handleRef}
          >
            <GripVertical className="size-4" />
          </span>
          <button
            className="min-w-0 flex-1 rounded-lg px-2 py-2.5 text-left text-sm leading-relaxed font-medium wrap-break-word hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            data-task-title=""
            disabled={detailDisabled}
            onClick={(event) => onOpen(task, event.currentTarget)}
            type="button"
          >
            {task.title}
          </button>
        </div>
        <div className="flex items-center justify-between gap-1.5 px-2 pb-2">
          <select
            aria-label={`Estado de ${task.title}`}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
            data-move-control="status"
            disabled={movementDisabled}
            onChange={(event) => {
              const next = taskStatuses.find(
                (candidate) => candidate === event.currentTarget.value
              );
              if (next && next !== status) {
                onMove(
                  { mode: "status", status: next, taskId: task.id },
                  event.currentTarget
                );
              }
            }}
            value={status}
          >
            {taskStatuses.map((value) => (
              <option key={value} value={value}>
                {statusLabel[value]}
              </option>
            ))}
          </select>
          <Button
            aria-label={`Subir ${task.title}`}
            data-move-control="up"
            disabled={movementDisabled || beforeUp === undefined}
            onClick={(event) => {
              if (beforeUp !== undefined) {
                onMove(
                  {
                    beforeTaskId: beforeUp,
                    mode: "position",
                    status,
                    taskId: task.id,
                  },
                  event.currentTarget
                );
              }
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button
            aria-label={`Bajar ${task.title}`}
            data-move-control="down"
            disabled={movementDisabled || beforeDown === undefined}
            onClick={(event) => {
              if (beforeDown !== undefined) {
                onMove(
                  {
                    beforeTaskId: beforeDown,
                    mode: "position",
                    status,
                    taskId: task.id,
                  },
                  event.currentTarget
                );
              }
            }}
            size="icon"
            type="button"
            variant="ghost"
          >
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
      </Card>
    </li>
  );
};

const BoardColumn = ({
  count,
  preview,
  status,
  tasks,
  ...actions
}: BoardActions & {
  count: number;
  preview: DragMove | undefined;
  status: TaskStatus;
  tasks: TaskCard[];
}) => {
  const { ref } = useDroppable({
    disabled: actions.movementDisabled,
    id: status,
  });
  const previewAtEnd = preview?.beforeTaskId === null;
  return (
    <section
      aria-labelledby={`column-${status}`}
      className={cn(
        "min-h-52 min-w-0 rounded-xl border border-border bg-muted/55 p-4 lg:p-5",
        preview && "border-primary"
      )}
      data-column-status={status}
      ref={ref}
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
          {count}
          <span className="sr-only"> {count === 1 ? "tarea" : "tareas"}</span>
        </span>
      </header>
      {tasks.length ? (
        <ol
          aria-label={statusLabel[status]}
          className={cn(
            "relative grid gap-2.5",
            previewAtEnd &&
              "after:absolute after:inset-x-0 after:-bottom-1.5 after:h-0.5 after:rounded-full after:bg-primary"
          )}
        >
          {tasks.map((task, index) => (
            <TaskListItem
              {...actions}
              beforeDown={
                index + 1 < tasks.length
                  ? (tasks[index + 2]?.id ?? null)
                  : undefined
              }
              beforeUp={tasks[index - 1]?.id}
              insertBefore={preview?.beforeTaskId === task.id}
              key={task.id}
              status={status}
              task={task}
            />
          ))}
        </ol>
      ) : (
        <p
          className={cn(
            "rounded-lg border border-dashed border-stone-300 px-3 py-6 text-center text-sm text-muted-foreground",
            previewAtEnd && "border-primary"
          )}
        >
          {emptyMessage[status]}
        </p>
      )}
    </section>
  );
};

export const BoardColumns = ({
  board,
  containerRef,
  ...actions
}: BoardActions & {
  board: Board;
  containerRef: RefObject<HTMLDivElement | null>;
}) => {
  const [preview, setPreview] = useState<DragMove>();
  const previewBoard =
    preview && !actions.movementDisabled ? moveTask(board, preview) : undefined;

  const updatePreview = (operation: DragMoveEvent["operation"]) => {
    const next = dragPlacement(containerRef.current, operation);
    setPreview((previous) =>
      previous?.taskId === next?.taskId &&
      previous?.status === next?.status &&
      previous?.beforeTaskId === next?.beforeTaskId
        ? previous
        : next
    );
  };

  return (
    <DragDropProvider
      onDragEnd={({ canceled, operation }) => {
        setPreview(undefined);
        const move =
          !canceled &&
          !actions.movementDisabled &&
          dragPlacement(containerRef.current, operation);
        if (move) {
          actions.onMove(move);
        }
      }}
      onDragMove={({ operation }) => updatePreview(operation)}
      onDragOver={({ operation }) => updatePreview(operation)}
      plugins={(defaults) =>
        defaults.filter((plugin) => plugin !== Accessibility)
      }
      sensors={pointerSensors}
    >
      <div
        className="grid min-w-0 auto-cols-[min(18rem,85%)] grid-flow-col items-start gap-4 overflow-x-auto pb-2 md:grid-cols-3 lg:gap-6"
        data-board-columns=""
        ref={containerRef}
      >
        {board.columns.map(({ status, tasks }, index) => (
          <BoardColumn
            {...actions}
            count={previewBoard?.columns[index]?.tasks.length ?? tasks.length}
            key={status}
            preview={
              previewBoard && preview?.status === status ? preview : undefined
            }
            status={status}
            tasks={tasks}
          />
        ))}
      </div>
      <DragOverlay className="pointer-events-none" dropAnimation={null}>
        {(source) => (
          <div
            aria-hidden="true"
            className="rounded-xl border border-primary bg-card px-3 py-2.5 text-sm font-medium wrap-break-word shadow-lg"
          >
            {
              board.columns
                .flatMap(({ tasks }) => tasks)
                .find(({ id }) => id === source.id)?.title
            }
          </div>
        )}
      </DragOverlay>
    </DragDropProvider>
  );
};
