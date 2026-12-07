import * as z from "zod";

import {
  AuthRequestError,
  authRequest,
  readRequestError,
} from "../auth/auth-api";

export const taskStatuses = ["pending", "in_progress", "completed"] as const;
const taskStatus = z.enum(taskStatuses);
const taskCard = z.object({
  id: z.uuid(),
  title: z.string(),
});
const taskDetail = taskCard.extend({
  description: z.string().nullable(),
  status: taskStatus,
});
const board = z.object({
  columns: z.array(z.object({ status: taskStatus, tasks: z.array(taskCard) })),
});
const created = z.object({ board, id: z.uuid() });

export type TaskStatus = z.infer<typeof taskStatus>;
export type TaskCard = z.infer<typeof taskCard>;
export type TaskDetail = z.infer<typeof taskDetail>;
export type Board = z.infer<typeof board>;

export interface TaskInput {
  description: string | null;
  title: string;
}

export interface TaskPlacement {
  beforeTaskId: string | null;
  status: TaskStatus;
}

export type TaskMove =
  | ({ mode: "position"; taskId: string } & TaskPlacement)
  | { mode: "status"; status: TaskStatus; taskId: string };

export type BoardChange =
  | { data: TaskInput; key: string; type: "create" }
  | { data: TaskInput; taskId: string; type: "edit" }
  | { taskId: string; type: "delete" }
  | (TaskMove & { type: "move" });

const request = async <Output>(
  path: string,
  schema: z.ZodType<Output>,
  signal: AbortSignal,
  options?: RequestInit
) => {
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
    signal,
  });
  if (!response.ok) {
    throw await readRequestError(response);
  }
  return schema.parse(await response.json());
};

export const getBoard = (signal: AbortSignal) =>
  request("/board", board, signal);

export const getTaskDetail = async (taskId: string, signal: AbortSignal) => {
  await authRequest("session/activity", {}, signal);
  return request(`/tasks/${taskId}`, taskDetail, signal);
};

export const writeBoard = async (change: BoardChange, signal: AbortSignal) => {
  if (change.type === "create") {
    const result = await request("/tasks", created, signal, {
      body: JSON.stringify(change.data),
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": change.key,
      },
      method: "POST",
    });
    return result.board;
  }
  const path = `/tasks/${change.taskId}`;
  if (change.type === "move") {
    const { mode, status } = change;
    return request(`${path}/move`, board, signal, {
      body: JSON.stringify({
        mode,
        status,
        ...(mode === "position" ? { before_task_id: change.beforeTaskId } : {}),
      }),
      headers: { "Content-Type": "application/json" },
      method: "PATCH",
    });
  }
  if (change.type === "delete") {
    return request(path, board, signal, { method: "DELETE" });
  }
  return request(path, board, signal, {
    body: JSON.stringify(change.data),
    headers: { "Content-Type": "application/json" },
    method: "PUT",
  });
};

export const boardQueryKey = ["board"] as const;

export const isBoardError = (error: unknown, status: number, code: string) =>
  error instanceof AuthRequestError &&
  error.status === status &&
  error.code === code;

export const boardReadOptions = {
  gcTime: 0,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
  retry: false,
  staleTime: Number.POSITIVE_INFINITY,
} as const;
