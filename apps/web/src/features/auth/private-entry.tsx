import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useCallback } from "react";
import { Navigate, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";

import { boardQueryKey } from "../board/board-api";
import { authRequest, isUnauthorized, requestErrorMessage } from "./auth-api";
import { AuthErrorMessage, AuthLayout } from "./auth-layout";

const sessionQueryKey = ["auth", "session"];
const BoardPage = lazy(() =>
  import("../board/board-page").then((module) => ({
    default: module.BoardPage,
  }))
);

export const PrivateEntry = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const leave = useCallback(() => {
    void queryClient.cancelQueries({ queryKey: boardQueryKey });
    queryClient.removeQueries({ queryKey: boardQueryKey });
    void navigate("/iniciar-sesion", { replace: true });
    queryClient.removeQueries({ queryKey: sessionQueryKey });
  }, [navigate, queryClient]);
  const logout = useMutation({
    mutationFn: () => authRequest("logout", {}),
    networkMode: "always",
    onError: (error) => {
      if (isUnauthorized(error)) {
        leave();
      }
    },
    onSuccess: leave,
  });
  const session = useQuery({
    gcTime: 0,
    queryFn: ({ signal }) => authRequest("session/activity", {}, signal),
    queryKey: sessionQueryKey,
    refetchOnMount: "always",
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: false,
  });

  if (session.isFetching) {
    return (
      <AuthLayout title="Comprobando el acceso">
        <output>Validando tu sesión…</output>
      </AuthLayout>
    );
  }
  if (isUnauthorized(session.error)) {
    return <Navigate replace to="/iniciar-sesion" />;
  }
  if (session.isError || session.isPending) {
    return (
      <AuthLayout title="No pudimos comprobar el acceso">
        <AuthErrorMessage message={requestErrorMessage(session.error)} />
        <Button
          className="w-full"
          onClick={() => {
            void session.refetch();
          }}
          type="button"
        >
          Reintentar
        </Button>
      </AuthLayout>
    );
  }
  return (
    <Suspense
      fallback={
        <AuthLayout title="Tu tablero">
          <output>Cargando tablero…</output>
        </AuthLayout>
      }
    >
      <BoardPage
        logoutError={logout.error}
        logoutPending={logout.isPending}
        onLogout={() => logout.mutate()}
        onUnauthorized={leave}
      />
    </Suspense>
  );
};
