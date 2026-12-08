import { useQuery } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { isUnauthorized, requestErrorMessage } from "../auth/auth-api";
import { boardQueryKey, boardReadOptions, getTaskDetail } from "./board-api";
import type { BoardChange, TaskCard } from "./board-api";
import { statusLabel } from "./board-columns";
import { offlineMessage } from "./board-connection";
import { TaskForm } from "./task-form";

const overlay = "fixed inset-0 z-40 bg-stone-950/45";
const panel =
  "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-1/2 gap-4 overflow-auto rounded-xl border border-border bg-background p-5 shadow-xl outline-none sm:p-6";
const titleStyle = "text-xl font-semibold wrap-break-word tracking-tight";

const DeleteTask = ({
  online,
  onCancel,
  onSave,
  pending,
  task,
}: {
  online: boolean;
  onCancel: () => void;
  onSave: (change: BoardChange) => Promise<void>;
  pending: boolean;
  task: TaskCard;
}) => {
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState("");
  useLayoutEffect(() => {
    cancelButton.current?.focus();
  }, []);

  const confirm = async () => {
    if (!navigator.onLine) {
      return;
    }
    setFailure("");
    try {
      await onSave({ taskId: task.id, type: "delete" });
    } catch (error) {
      setFailure(requestErrorMessage(error));
    }
  };

  return (
    <>
      <Dialog.Title className={titleStyle}>¿Eliminar tarea?</Dialog.Title>
      <Dialog.Description className="text-sm leading-relaxed wrap-break-word text-muted-foreground">
        «{task.title}» se eliminará definitivamente. Esta acción no se puede
        deshacer.
      </Dialog.Description>
      {failure ? <Alert variant="destructive">{failure}</Alert> : null}
      {pending ? <output className="sr-only">Eliminando tarea…</output> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          disabled={pending}
          onClick={onCancel}
          ref={cancelButton}
          type="button"
          variant="outline"
        >
          Cancelar
        </Button>
        <Button
          disabled={!online || pending}
          onClick={() => {
            void confirm();
          }}
          type="button"
          variant="destructive"
        >
          {pending ? "Eliminando…" : "Confirmar eliminación"}
        </Button>
      </div>
    </>
  );
};

const TaskDetails = ({
  deleting,
  online,
  onClose,
  onDeleteChange,
  onRefreshAfterUnavailable,
  onSave,
  onUnauthorized,
  pending,
  scope,
  task,
}: {
  deleting: boolean;
  online: boolean;
  onClose: () => void;
  onDeleteChange: (deleting: boolean) => void;
  onRefreshAfterUnavailable: () => Promise<boolean>;
  onSave: (change: BoardChange) => Promise<void>;
  onUnauthorized: () => void;
  pending: boolean;
  scope: string;
  task: TaskCard;
}) => {
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const returningToDetail = useRef<"edit" | "delete" | null>(null);
  const detail = useQuery({
    ...boardReadOptions,
    enabled: online,
    queryFn: ({ signal }) => getTaskDetail(task.id, signal),
    queryKey: [...boardQueryKey, scope, "detail", task.id],
  });
  const unauthorized = isUnauthorized(detail.error);
  useEffect(() => {
    if (unauthorized) {
      onUnauthorized();
    }
  }, [onUnauthorized, unauthorized]);
  useLayoutEffect(() => {
    if (!editing && !deleting && returningToDetail.current) {
      const target =
        returningToDetail.current === "edit" ? editButton : deleteButton;
      returningToDetail.current = null;
      target.current?.focus();
    }
  }, [deleting, editing]);

  if (unauthorized) {
    return (
      <Dialog.Title className={titleStyle}>
        Vuelve a iniciar sesión
      </Dialog.Title>
    );
  }
  if (deleting) {
    return (
      <DeleteTask
        online={online}
        onCancel={() => onDeleteChange(false)}
        onSave={onSave}
        pending={pending}
        task={detail.data ?? task}
      />
    );
  }
  if (detail.data && editing) {
    return (
      <>
        <Dialog.Title className={titleStyle}>Editar tarea</Dialog.Title>
        <TaskForm
          online={online}
          onCancel={() => {
            returningToDetail.current = "edit";
            setEditing(false);
          }}
          onRefreshAfterUnavailable={onRefreshAfterUnavailable}
          onSave={onSave}
          task={detail.data}
        />
      </>
    );
  }

  return (
    <>
      <Dialog.Title className={titleStyle}>
        {detail.data?.title ?? task.title}
      </Dialog.Title>
      {detail.isFetching ? <output>Cargando tarea…</output> : null}
      {detail.isError ? (
        <div className="grid gap-2">
          <Alert variant="destructive">
            {requestErrorMessage(detail.error)}
          </Alert>
          <Button
            className="justify-self-start"
            disabled={!online || detail.isFetching}
            onClick={() => {
              if (navigator.onLine) {
                void detail.refetch();
              }
            }}
            type="button"
            variant="outline"
          >
            Reintentar
          </Button>
        </div>
      ) : null}
      {detail.data ? (
        <dl className="grid gap-4 text-sm">
          <div>
            <dt className="font-semibold">Estado</dt>
            <dd className="mt-1 text-muted-foreground">
              {statusLabel[detail.data.status]}
            </dd>
          </div>
          {detail.data.description ? (
            <div>
              <dt className="font-semibold">Descripción</dt>
              <dd className="mt-1 wrap-break-word whitespace-pre-wrap text-muted-foreground">
                {detail.data.description}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} type="button" variant="outline">
          Cerrar
        </Button>
        {detail.data && !detail.isError ? (
          <>
            <Button
              disabled={!online}
              onClick={() => {
                returningToDetail.current = "delete";
                onDeleteChange(true);
              }}
              ref={deleteButton}
              type="button"
              variant="destructive"
            >
              Eliminar tarea
            </Button>
            <Button
              onClick={() => setEditing(true)}
              ref={editButton}
              type="button"
            >
              Editar tarea
            </Button>
          </>
        ) : null}
      </div>
    </>
  );
};

export const TaskDialog = ({
  online,
  onClose,
  onRefreshAfterUnavailable,
  onSave,
  onUnauthorized,
  pending,
  restoreFocus,
  scope,
  task,
}: {
  online: boolean;
  onClose: () => void;
  onRefreshAfterUnavailable: () => Promise<boolean>;
  onSave: (change: BoardChange) => Promise<void>;
  onUnauthorized: () => void;
  pending: boolean;
  restoreFocus: () => void;
  scope: string;
  task?: TaskCard;
}) => {
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const busy = pending || refreshing;
  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open && !busy && !deleting) {
          onClose();
        }
      }}
      open
    >
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content
          {...(deleting ? {} : { "aria-describedby": undefined })}
          aria-modal="true"
          className={panel}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
          onEscapeKeyDown={(event) => {
            if (busy || deleting) {
              event.preventDefault();
              if (!busy) {
                setDeleting(false);
              }
            }
          }}
          onInteractOutside={(event) => {
            if (busy || deleting) {
              event.preventDefault();
            }
          }}
          role={deleting ? "alertdialog" : "dialog"}
        >
          <Alert aria-atomic="true" className={online ? "sr-only" : undefined}>
            {online ? null : offlineMessage}
          </Alert>
          {task ? (
            <TaskDetails
              deleting={deleting}
              online={online}
              onClose={onClose}
              onDeleteChange={setDeleting}
              onRefreshAfterUnavailable={() => {
                setRefreshing(true);
                return onRefreshAfterUnavailable().finally(() => {
                  setRefreshing(false);
                });
              }}
              onSave={onSave}
              onUnauthorized={onUnauthorized}
              pending={pending}
              scope={scope}
              task={task}
            />
          ) : (
            <>
              <Dialog.Title className={titleStyle}>Nueva tarea</Dialog.Title>
              <TaskForm online={online} onCancel={onClose} onSave={onSave} />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
