import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";

import { AuthRequestError, isUnauthorized } from "../auth/auth-api";
import {
  boardQueryKey,
  boardReadOptions,
  getBoard,
  isBoardError,
  writeBoard,
} from "./board-api";
import type { Board, BoardChange, TaskCard, TaskMove } from "./board-api";
import { BoardColumns } from "./board-columns";
import { offlineMessage, useBoardOnline } from "./board-connection";
import { BoardFeedback } from "./board-feedback";
import { moveTask } from "./board-order";
import { TaskDialog } from "./task-dialog";

const successMessage: Record<BoardChange["type"], string> = {
  create: "Tarea creada.",
  delete: "Tarea eliminada.",
  edit: "Cambios guardados.",
  move: "Movimiento guardado.",
};

const unconfirmedWrite = new AuthRequestError(0, {
  code: "write_unconfirmed",
  message: "No pudimos confirmar el guardado. Puedes intentarlo de nuevo.",
});
const writeTimeoutMs = 15_000;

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
  const online = useBoardOnline();
  const tasksKey = useMemo(() => [...boardQueryKey, scope, "columns"], [scope]);
  const board = useQuery({
    ...boardReadOptions,
    enabled: online,
    queryFn: ({ signal }) => getBoard(signal),
    queryKey: tasksKey,
  });
  const { refetch: refetchBoard } = board;
  const currentWrite = useRef<AbortController | null>(null);
  const refreshOnReconnect = useRef(false);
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
  const [moveError, setMoveError] = useState<unknown>(null);
  const unauthorized = isUnauthorized(board.error);
  const moveConflict = isBoardError(
    moveError,
    409,
    "move_reference_unavailable"
  );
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

  useEffect(() => {
    if (!online) {
      refreshOnReconnect.current = true;
      currentWrite.current?.abort(unconfirmedWrite);
      void queryClient.cancelQueries({ queryKey: tasksKey });
      return;
    }
    if (!pending && refreshOnReconnect.current) {
      refreshOnReconnect.current = false;
      void refetchBoard({ cancelRefetch: false });
    }
  }, [online, pending, queryClient, refetchBoard, tasksKey]);

  const refreshBoard = async () => {
    if (!navigator.onLine || currentWrite.current) {
      return false;
    }
    const previousUpdateCount =
      queryClient.getQueryState(tasksKey)?.dataUpdateCount;
    const result = await refetchBoard({ cancelRefetch: false });
    const updateCount = queryClient.getQueryState(tasksKey)?.dataUpdateCount;
    return (
      result.isSuccess &&
      navigator.onLine &&
      previousUpdateCount !== updateCount
    );
  };

  const save = async (change: BoardChange) => {
    if (!navigator.onLine) {
      throw new Error(offlineMessage);
    }
    if (currentWrite.current) {
      return;
    }
    const controller = new AbortController();
    currentWrite.current = controller;
    setPending(true);
    setNotice("");
    const deadline = window.setTimeout(
      () => controller.abort(unconfirmedWrite),
      writeTimeoutMs
    );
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
          if (controller.signal.reason === unconfirmedWrite) {
            throw unconfirmedWrite;
          }
          return;
        }
        if (isUnauthorized(error)) {
          onUnauthorized();
          return;
        }
        throw error instanceof AuthRequestError ? error : unconfirmedWrite;
      })
      .finally(() => {
        window.clearTimeout(deadline);
        currentWrite.current = null;
        if (
          !controller.signal.aborted ||
          controller.signal.reason === unconfirmedWrite
        ) {
          setPending(false);
        }
      });
  };

  const submitMove = async (move: TaskMove, trigger?: HTMLElement) => {
    if (!navigator.onLine || currentWrite.current || !board.data) {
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
    setMoveError(null);
    setNotice("");
    setProvisionalBoard(proposed);
    try {
      await save({ ...move, type: "move" });
    } catch (error) {
      setMoveError(error);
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
            disabled={!online || logoutPending}
            onClick={() => {
              if (navigator.onLine) {
                onLogout();
              }
            }}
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
              disabled={pending}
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
        <BoardFeedback
          boardError={board.error}
          fetching={board.isFetching}
          hasBoard={Boolean(board.data)}
          logoutError={logoutError}
          moveConflict={moveConflict}
          moveError={moveError}
          moving={Boolean(provisionalBoard)}
          notice={notice}
          online={online}
          onRefresh={refreshBoard}
          onResolveMoveConflict={async () => {
            if (await refreshBoard()) {
              setMoveError(null);
              createButton.current?.focus();
            }
          }}
          pending={pending}
        />
        {visibleBoard ? (
          <BoardColumns
            board={visibleBoard}
            containerRef={columnsContainer}
            detailDisabled={!online || pending}
            movementDisabled={!online || pending || Boolean(provisionalBoard)}
            onMove={(move, trigger) => {
              void submitMove(move, trigger);
            }}
            onOpen={(task, trigger) => {
              if (!navigator.onLine) {
                return;
              }
              previousFocus.current = trigger;
              setNotice("");
              if (!moveConflict) {
                setMoveError(null);
              }
              setView(task);
            }}
          />
        ) : null}
      </div>
      {view ? (
        <TaskDialog
          online={online}
          onClose={() => setView(null)}
          onRefreshAfterUnavailable={async () => {
            const refreshed = await refreshBoard();
            if (refreshed) {
              previousFocus.current = null;
              setView(null);
            }
            return refreshed;
          }}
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
