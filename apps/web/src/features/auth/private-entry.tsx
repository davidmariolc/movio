import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "react-router";

import { Button } from "@/components/ui/button";

import { AuthRequestError, authRequest, requestErrorMessage } from "./auth-api";
import { AuthErrorMessage, AuthLayout } from "./auth-layout";

const sessionQueryKey = ["auth", "session"];

export const PrivateEntry = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: () => authRequest("logout", {}),
    networkMode: "always",
    onSuccess: () => {
      void navigate("/iniciar-sesion", { replace: true });
      queryClient.removeQueries({ queryKey: sessionQueryKey });
    },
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
  if (
    session.error instanceof AuthRequestError &&
    session.error.status === 401
  ) {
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
    <AuthLayout title="Tu tablero">
      {logout.isError ? (
        <AuthErrorMessage message={requestErrorMessage(logout.error)} />
      ) : null}
      <Button
        className="w-full"
        disabled={logout.isPending}
        onClick={() => logout.mutate()}
        type="button"
        variant="outline"
      >
        {logout.isPending ? "Cerrando sesión…" : "Cerrar sesión"}
      </Button>
    </AuthLayout>
  );
};
