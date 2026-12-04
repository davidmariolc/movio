import type { Board, TaskMove } from "./board-api";

export const moveTask = (board: Board, move: TaskMove): Board | undefined => {
  const origin = board.columns.find((column) =>
    column.tasks.some((task) => task.id === move.taskId)
  );
  const task = origin?.tasks.find(({ id }) => id === move.taskId);
  const destination = board.columns.find(
    ({ status }) => status === move.status
  );
  if (!(origin && task && destination)) {
    return undefined;
  }
  if (move.mode === "status" && origin === destination) {
    return undefined;
  }

  const remaining = destination.tasks.filter(({ id }) => id !== task.id);
  const beforeTaskId = move.mode === "position" ? move.beforeTaskId : null;
  const index =
    beforeTaskId === null
      ? remaining.length
      : remaining.findIndex(({ id }) => id === beforeTaskId);
  if (
    index < 0 ||
    (origin === destination && destination.tasks[index] === task)
  ) {
    return undefined;
  }

  remaining.splice(index, 0, task);
  return {
    columns: board.columns.map((column) => {
      if (column === destination) {
        return { ...column, tasks: remaining };
      }
      if (column === origin) {
        return {
          ...column,
          tasks: column.tasks.filter(({ id }) => id !== task.id),
        };
      }
      return column;
    }),
  };
};
