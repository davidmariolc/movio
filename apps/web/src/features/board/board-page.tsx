import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { isUnauthorized, requestErrorMessage } from "../auth/auth-api";
import {
  boardQueryKey,
  boardReadOptions,
  getBoard,
  writeBoard,
} from "./board-api";
import type { Board, BoardChange, TaskCard, TaskMove } from "./board-api";
import { BoardColumns } from "./board-columns";
import { moveTask } from "./board-order";
import { TaskDialog } from "./task-dialog";

const successMessage: Record<BoardChange["type"], string> = {
  create: "Tarea creada.",
  delete: "Tarea eliminada.",
  edit: "Cambios guardados.",
  move: "Movimiento guardado.",
};

export const BoardPage = ({
  logoutError,
  logoutPending,
  onLogout,
  onUnauthorized,
}: {
  logoutError: unknown;
  logoutPending: boolean;
  onLogout: () => void;
  onUnauthorized: () => void;
}) => {
  const scope = useId();
  const queryClient = useQueryClient();
  const tasksKey = [...boardQueryKey, scope, "columns"];
  const board = useQuery({
    ...boardReadOptions,
    queryFn: ({ signal }) => getBoard(signal),
    queryKey: tasksKey,
  });
  const currentWrite = useRef<AbortController | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const columnsContainer = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLButtonElement | null>(null);
  const moveFocus = useRef<{
    control: string;
    taskId: string;
    trigger: HTMLElement;
  } | null>(null);
  const [view, setView] = useState<"create" | TaskCard | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [provisionalBoard, setProvisionalBoard] = useState<Board>();
  const [moveError, setMoveError] = useState("");
  const unauthorized = isUnauthorized(board.error);
  const visibleBoard = provisionalBoard ?? board.data;

  useLayoutEffect(() => {
    const focus = moveFocus.current;
    if (!focus || provisionalBoard) {
      return;
    }
    moveFocus.current = null;
    if (
      document.activeElement !== document.body &&
      document.activeElement !== focus.trigger
    ) {
      return;
    }
    const card = columnsContainer.current?.querySelector(
      `[data-task-id="${focus.taskId}"]`
    );
    const control = card?.querySelector<HTMLElement>(
      `[data-move-control="${focus.control}"]:not(:disabled)`
    );
    (
      control ?? card?.querySelector<HTMLButtonElement>("[data-task-title]")
    )?.focus();
  }, [provisionalBoard]);

  useEffect(
    () => () => {
      currentWrite.current?.abort();
    },
    []
  );

  useEffect(() => {
    if (unauthorized) {
      onUnauthorized();
    }
  }, [onUnauthorized, unauthorized]);

  const save = async (change: BoardChange) => {
    if (currentWrite.current) {
      return;
    }
    const controller = new AbortController();
    currentWrite.current = controller;
    setPending(true);
    const persist = async () => {
      await queryClient.cancelQueries({ queryKey: tasksKey });
      controller.signal.throwIfAborted();
      const result = await writeBoard(change, controller.signal);
      controller.signal.throwIfAborted();
      queryClient.setQueryData(tasksKey, result);
      if (change.type !== "create") {
        const detailKey = [...boardQueryKey, scope, "detail", change.taskId];
        if (change.type === "delete") {
          queryClient.removeQueries({ queryKey: detailKey });
          previousFocus.current = null;
        } else {
          void queryClient.invalidateQueries({
            queryKey: detailKey,
            refetchType: change.type === "move" ? "active" : "none",
          });
        }
      }
      setNotice(successMessage[change.type]);
      if (change.type !== "move") {
        setView(null);
      }
    };
    await persist()
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (isUnauthorized(error)) {
          onUnauthorized();
          return;
        }
        throw error;
      })
      .finally(() => {
        currentWrite.current = null;
        if (!controller.signal.aborted) {
          setPending(false);
        }
      });
  };

  const submitMove = async (move: TaskMove, trigger?: HTMLElement) => {
    if (currentWrite.current || !board.data) {
      return;
    }
    const proposed = moveTask(board.data, move);
    if (!proposed) {
      return;
    }
    const control = trigger?.dataset.moveControl;
    if (trigger && control && trigger === document.activeElement) {
      moveFocus.current = { control, taskId: move.taskId, trigger };
    }
    setMoveError("");
    setNotice("");
    setProvisionalBoard(proposed);
    try {
      await save({ ...move, type: "move" });
    } catch (error) {
      setMoveError(requestErrorMessage(error));
    }
    setProvisionalBoard(undefined);
  };

  if (unauthorized) {
    return null;
  }
  return (
    <main className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <span className="text-lg font-semibold tracking-tight text-primary">
            Movio
          </span>
          <Button
            disabled={logoutPending}
            onClick={onLogout}
            size="sm"
            type="button"
            variant="ghost"
          >
            {logoutPending ? "Cerrando sesión…" : "Cerrar sesión"}
          </Button>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-5 px-5 py-8 sm:px-8 lg:gap-8 lg:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight lg:text-4xl">
            Tu tablero
          </h1>
          {board.data ? (
            <Button
              onClick={(event) => {
                previousFocus.current = event.currentTarget;
                setNotice("");
                setView("create");
              }}
              ref={createButton}
              type="button"
            >
              Nueva tarea
            </Button>
          ) : null}
        </div>
        {logoutError ? (
          <Alert variant="destructive">
            {requestErrorMessage(logoutError)}
          </Alert>
        ) : null}
        <output
          aria-atomic="true"
          className={
            notice || provisionalBoard
              ? "text-sm font-medium text-primary"
              : "sr-only"
          }
        >
          {provisionalBoard && !notice && !moveError
            ? "Guardando movimiento…"
            : notice}
        </output>
        {moveError ? <Alert variant="destructive">{moveError}</Alert> : null}
        {board.isPending ? (
          <output className="text-sm text-muted-foreground">
            Cargando tablero…
          </output>
        ) : null}
        {board.isError ? (
          <div className="grid gap-3">
            <Alert variant="destructive">
              {requestErrorMessage(board.error)}
            </Alert>
            <Button
              className="justify-self-start"
              onClick={() => {
                void board.refetch();
              }}
              type="button"
              variant="outline"
            >
              Reintentar
            </Button>
          </div>
        ) : null}
        {visibleBoard ? (
          <BoardColumns
            board={visibleBoard}
            containerRef={columnsContainer}
            movementDisabled={pending || Boolean(provisionalBoard)}
            onMove={(move, trigger) => {
              void submitMove(move, trigger);
            }}
            onOpen={(task, trigger) => {
              previousFocus.current = trigger;
              setNotice("");
              setMoveError("");
              setView(task);
            }}
          />
        ) : null}
      </div>
      {view ? (
        <TaskDialog
          onClose={() => setView(null)}
          onSave={save}
          onUnauthorized={onUnauthorized}
          pending={pending}
          restoreFocus={() => {
            const target = previousFocus.current;
            (target?.isConnected ? target : createButton.current)?.focus();
          }}
          scope={scope}
          task={view === "create" ? undefined : view}
        />
      ) : null}
    </main>
  );
};
