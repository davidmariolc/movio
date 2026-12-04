import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { isUnauthorized, requestErrorMessage } from "../auth/auth-api";
import {
  boardQueryKey,
  boardReadOptions,
  getBoard,
  writeBoard,
} from "./board-api";
import type { BoardChange, TaskCard } from "./board-api";
import { BoardColumns } from "./board-columns";
import { TaskDialog } from "./task-dialog";

const successMessage: Record<BoardChange["type"], string> = {
  create: "Tarea creada.",
  delete: "Tarea eliminada.",
  edit: "Cambios guardados.",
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
  const previousFocus = useRef<HTMLButtonElement | null>(null);
  const [view, setView] = useState<"create" | TaskCard | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const unauthorized = isUnauthorized(board.error);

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
            refetchType: "none",
          });
        }
      }
      setNotice(successMessage[change.type]);
      setView(null);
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
      <div className="mx-auto grid max-w-7xl gap-5 px-5 py-8 sm:px-8 lg:gap-8 lg:py-10">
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
        {notice ? (
          <output className="text-sm font-medium text-primary">{notice}</output>
        ) : null}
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
        {board.data ? (
          <BoardColumns
            board={board.data}
            onOpen={(task, trigger) => {
              previousFocus.current = trigger;
              setNotice("");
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
