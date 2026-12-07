import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { requestErrorMessage } from "../auth/auth-api";
import { offlineMessage } from "./board-connection";

export const BoardFeedback = ({
  boardError,
  fetching,
  hasBoard,
  logoutError,
  moveConflict,
  moveError,
  moving,
  notice,
  online,
  onRefresh,
  onResolveMoveConflict,
  pending,
}: {
  boardError: unknown;
  fetching: boolean;
  hasBoard: boolean;
  logoutError: unknown;
  moveConflict: boolean;
  moveError: unknown;
  moving: boolean;
  notice: string;
  online: boolean;
  onRefresh: () => Promise<boolean>;
  onResolveMoveConflict: () => Promise<void>;
  pending: boolean;
}) => {
  const status =
    moving && !moveError ? notice || "Guardando movimiento…" : notice;
  const refreshDisabled = !online || pending || fetching;

  return (
    <>
      {logoutError ? (
        <Alert variant="destructive">{requestErrorMessage(logoutError)}</Alert>
      ) : null}
      {online ? null : <Alert>{offlineMessage}</Alert>}
      <output
        aria-atomic="true"
        className={status ? "text-sm font-medium text-primary" : "sr-only"}
      >
        {status}
      </output>
      {moveError ? (
        <div className="grid gap-2">
          <Alert variant="destructive">{requestErrorMessage(moveError)}</Alert>
          {moveConflict ? (
            <Button
              className="justify-self-start"
              disabled={refreshDisabled}
              onClick={onResolveMoveConflict}
              type="button"
              variant="outline"
            >
              Actualizar tablero
            </Button>
          ) : null}
        </div>
      ) : null}
      {fetching ? (
        <output className="text-sm text-muted-foreground">
          {hasBoard ? "Actualizando tablero…" : "Cargando tablero…"}
        </output>
      ) : null}
      {boardError ? (
        <div className="grid gap-3">
          <Alert variant="destructive">{requestErrorMessage(boardError)}</Alert>
          {moveConflict ? null : (
            <Button
              className="justify-self-start"
              disabled={refreshDisabled}
              onClick={() => {
                void onRefresh();
              }}
              type="button"
              variant="outline"
            >
              Reintentar
            </Button>
          )}
        </div>
      ) : null}
    </>
  );
};
