import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router";

import { Button } from "@/components/ui/button";

import { AuthRequestError, authRequest, requestErrorMessage } from "./auth-api";
import { AuthErrorMessage, AuthLayout } from "./auth-layout";

export const PrivateEntry = () => {
  const session = useQuery({
    gcTime: 0,
    queryFn: ({ signal }) => authRequest("session", undefined, signal),
    queryKey: ["auth", "session"],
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
      <p className="text-sm text-muted-foreground">Tu sesión está activa.</p>
    </AuthLayout>
  );
};
