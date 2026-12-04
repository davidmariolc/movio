import { useQuery } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { isUnauthorized, requestErrorMessage } from "../auth/auth-api";
import { boardQueryKey, boardReadOptions, getTaskDetail } from "./board-api";
import type { BoardChange, TaskCard } from "./board-api";
import { statusLabel } from "./board-columns";
import { TaskForm } from "./task-form";

const overlay = "fixed inset-0 z-40 bg-stone-950/45";
const panel =
  "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-1/2 gap-4 overflow-auto rounded-xl border border-border bg-background p-5 shadow-xl outline-none sm:p-6";
const titleStyle = "text-xl font-semibold wrap-break-word tracking-tight";

const DeleteTask = ({
  onCancel,
  onSave,
  pending,
  task,
}: {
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
          disabled={pending}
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
  onClose,
  onDeleteChange,
  onSave,
  onUnauthorized,
  pending,
  scope,
  task,
}: {
  deleting: boolean;
  onClose: () => void;
  onDeleteChange: (deleting: boolean) => void;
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
          onCancel={() => {
            returningToDetail.current = "edit";
            setEditing(false);
          }}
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
      {detail.isPending && !detail.isError ? (
        <output>Cargando tarea…</output>
      ) : null}
      {detail.isError ? (
        <div className="grid gap-2">
          <Alert variant="destructive">
            {requestErrorMessage(detail.error)}
          </Alert>
          <Button
            className="justify-self-start"
            onClick={() => {
              void detail.refetch();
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
  onClose,
  onSave,
  onUnauthorized,
  pending,
  restoreFocus,
  scope,
  task,
}: {
  onClose: () => void;
  onSave: (change: BoardChange) => Promise<void>;
  onUnauthorized: () => void;
  pending: boolean;
  restoreFocus: () => void;
  scope: string;
  task?: TaskCard;
}) => {
  const [deleting, setDeleting] = useState(false);
  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open && !pending && !deleting) {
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
            if (pending || deleting) {
              event.preventDefault();
              if (!pending) {
                setDeleting(false);
              }
            }
          }}
          onInteractOutside={(event) => {
            if (pending || deleting) {
              event.preventDefault();
            }
          }}
          role={deleting ? "alertdialog" : "dialog"}
        >
          {task ? (
            <TaskDetails
              deleting={deleting}
              onClose={onClose}
              onDeleteChange={setDeleting}
              onSave={onSave}
              onUnauthorized={onUnauthorized}
              pending={pending}
              scope={scope}
              task={task}
            />
          ) : (
            <>
              <Dialog.Title className={titleStyle}>Nueva tarea</Dialog.Title>
              <TaskForm onCancel={onClose} onSave={onSave} />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
