import { useLayoutEffect, useState } from "react";
import { Link, useLocation } from "react-router";

import { Button } from "@/components/ui/button";

import { ResendForm } from "./account-forms";
import { AuthRequestError, authRequest, requestErrorMessage } from "./auth-api";
import { AuthErrorMessage, AuthLayout, authLinkClass } from "./auth-layout";

export const VerificationPage = () => {
  const { hash } = useLocation();
  const [token, setToken] = useState(() =>
    new URLSearchParams(hash.slice(1)).get("token")
  );
  const [verified, setVerified] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const readFragment = () => {
      const { pathname, search, hash: browserHash } = window.location;
      if (pathname === "/verificar-correo" && browserHash) {
        window.history.replaceState(
          window.history.state,
          "",
          `${pathname}${search}`
        );
        return new URLSearchParams(browserHash.slice(1)).get("token");
      }
      return null;
    };
    readFragment();
    const onHashChange = () => {
      const nextToken = readFragment();
      if (nextToken) {
        setToken(nextToken);
        setError("");
        setVerified(false);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const verify = async () => {
    if (!token || pending) {
      return;
    }
    setPending(true);
    setError("");
    try {
      await authRequest("verification/confirm", { token });
      setToken(null);
      setVerified(true);
    } catch (error_) {
      setError(requestErrorMessage(error_));
      if (
        error_ instanceof AuthRequestError &&
        error_.code === "invalid_verification_link"
      ) {
        setToken(null);
      }
    }
    setPending(false);
  };

  if (verified) {
    return (
      <AuthLayout title="Correo verificado">
        <output className="block text-sm">
          Ya puedes iniciar sesión con tu cuenta.
        </output>
        <Link className={authLinkClass} to="/iniciar-sesion">
          Iniciar sesión
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      description={
        token
          ? "Confirma que esta dirección de correo te pertenece."
          : "Introduce tu correo para solicitar un enlace de verificación."
      }
      title="Verificar correo"
    >
      {error ? <AuthErrorMessage message={error} /> : null}
      {token ? (
        <Button
          className="w-full"
          disabled={pending}
          onClick={() => {
            void verify();
          }}
          type="button"
        >
          {pending ? "Verificando correo…" : "Verificar correo"}
        </Button>
      ) : (
        <ResendForm />
      )}
      <Link className={authLinkClass} to="/iniciar-sesion">
        Iniciar sesión
      </Link>
    </AuthLayout>
  );
};
