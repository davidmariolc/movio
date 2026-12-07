import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { AuthRequestError, requestErrorMessage } from "../auth/auth-api";
import { isBoardError } from "./board-api";
import type { BoardChange, TaskDetail } from "./board-api";

const edgeSpace = /^\p{White_Space}+|\p{White_Space}+$/gu;

const isValidText = (value: string) =>
  [...value].every((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point > 0 && (point < 0xd8_00 || point > 0xdf_ff);
  });

const taskFields = z.object({
  description: z
    .string()
    .refine(
      (value) => [...value].length <= 1000 && isValidText(value),
      "Escribe una descripción de hasta 1.000 caracteres válidos."
    ),
  title: z
    .string()
    .transform((value) => value.replaceAll(edgeSpace, ""))
    .refine(
      (value) =>
        value.length > 0 && [...value].length <= 100 && isValidText(value),
      "Escribe un título de entre 1 y 100 caracteres válidos."
    ),
});

type TaskFields = z.infer<typeof taskFields>;

const TaskFormActions = ({
  online,
  onCancel,
  onRefresh,
  submitting,
}: {
  online: boolean;
  onCancel: () => void;
  onRefresh?: () => Promise<boolean>;
  submitting: boolean;
}) => {
  const [refresh, setRefresh] = useState<"idle" | "pending" | "failed">("idle");
  const refreshing = refresh === "pending";
  return (
    <>
      {refresh === "failed" ? (
        <Alert variant="destructive">
          No pudimos actualizar el tablero. Inténtalo de nuevo.
        </Alert>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          disabled={submitting || refreshing}
          onClick={onCancel}
          type="button"
          variant="outline"
        >
          Cancelar
        </Button>
        {onRefresh ? (
          <Button
            disabled={!online || refreshing}
            onClick={async () => {
              setRefresh("pending");
              if (!(await onRefresh())) {
                setRefresh("failed");
              }
            }}
            type="button"
          >
            Actualizar tablero
          </Button>
        ) : (
          <Button disabled={!online || submitting} type="submit">
            {submitting ? "Guardando…" : "Guardar tarea"}
          </Button>
        )}
        {refreshing ? (
          <output className="sr-only">Actualizando tablero…</output>
        ) : null}
        {submitting ? (
          <output className="sr-only">Guardando tarea…</output>
        ) : null}
      </div>
    </>
  );
};

export const TaskForm = ({
  online,
  onCancel,
  onRefreshAfterUnavailable,
  onSave,
  task,
}: {
  online: boolean;
  onCancel: () => void;
  onRefreshAfterUnavailable?: () => Promise<boolean>;
  onSave: (change: BoardChange) => Promise<void>;
  task?: TaskDetail;
}) => {
  const id = useId();
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setFocus,
  } = useForm<TaskFields>({
    defaultValues: {
      description: task?.description ?? "",
      title: task?.title ?? "",
    },
    resolver: zodResolver(taskFields),
  });
  const [failure, setFailure] = useState<unknown>(null);
  const refreshUnavailableTask = isBoardError(failure, 404, "task_unavailable")
    ? onRefreshAfterUnavailable
    : undefined;
  const creationKeys = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    setFocus("title");
  }, [setFocus]);

  const submit = async (values: TaskFields) => {
    setFailure(null);
    const data = {
      description: values.description || null,
      title: values.title,
    };
    let change: BoardChange;
    if (task) {
      change = { data, taskId: task.id, type: "edit" };
    } else {
      const content = JSON.stringify(data);
      const key = creationKeys.current.get(content) ?? crypto.randomUUID();
      creationKeys.current.set(content, key);
      change = { data, key, type: "create" };
    }
    try {
      await onSave(change);
    } catch (error) {
      if (error instanceof AuthRequestError) {
        const { title, description } = error.fields;
        if (title) {
          setError("title", { message: title }, { shouldFocus: true });
        }
        if (description) {
          setError(
            "description",
            { message: description },
            { shouldFocus: !title }
          );
        }
        if (title || description) {
          return;
        }
      }
      setFailure(error);
    }
  };

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        if (!navigator.onLine || refreshUnavailableTask || isSubmitting) {
          event.preventDefault();
          return;
        }
        void handleSubmit(submit)(event);
      }}
    >
      <FieldGroup>
        <Field data-invalid={Boolean(errors.title)}>
          <FieldLabel htmlFor={`${id}-title`}>Título</FieldLabel>
          <Input
            {...register("title")}
            aria-describedby={errors.title ? `${id}-title-error` : undefined}
            aria-invalid={Boolean(errors.title)}
            id={`${id}-title`}
            readOnly={isSubmitting}
            required
          />
          {errors.title ? (
            <FieldError id={`${id}-title-error`}>
              {errors.title.message}
            </FieldError>
          ) : null}
        </Field>
        <Field data-invalid={Boolean(errors.description)}>
          <FieldLabel htmlFor={`${id}-description`}>
            Descripción (opcional)
          </FieldLabel>
          <textarea
            {...register("description")}
            aria-describedby={
              errors.description ? `${id}-description-error` : undefined
            }
            aria-invalid={Boolean(errors.description)}
            className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-ring"
            id={`${id}-description`}
            readOnly={isSubmitting}
            rows={4}
          />
          {errors.description ? (
            <FieldError id={`${id}-description-error`}>
              {errors.description.message}
            </FieldError>
          ) : null}
        </Field>
      </FieldGroup>
      {failure ? (
        <Alert variant="destructive">{requestErrorMessage(failure)}</Alert>
      ) : null}
      <TaskFormActions
        online={online}
        onCancel={onCancel}
        onRefresh={refreshUnavailableTask}
        submitting={isSubmitting}
      />
    </form>
  );
};
