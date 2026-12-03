import { zodResolver } from "@hookform/resolvers/zod";
import { useLayoutEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { FieldValues, UseFormRegisterReturn } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import * as z from "zod";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { AuthRequestError, authRequest, requestErrorMessage } from "./auth-api";
import { AuthErrorMessage, AuthLayout, authLinkClass } from "./auth-layout";

const emailSchema = z.object({
  email: z.email("Introduce una dirección de correo válida."),
});
const loginSchema = emailSchema.extend({
  password: z.string().min(1, "Introduce tu contraseña."),
});
const newPasswordFields = z.object({
  password: z.string().refine((value) => {
    const characterCount = [...value].length;
    return characterCount >= 15 && characterCount <= 128;
  }, "Usa entre 15 y 128 caracteres."),
  password_confirmation: z.string(),
});
const passwordsMatch = ({
  password,
  password_confirmation: confirmation,
}: z.infer<typeof newPasswordFields>) => password === confirmation;
const confirmationError = {
  message: "Las contraseñas deben coincidir.",
  path: ["password_confirmation"],
};
const registerSchema = emailSchema
  .extend(newPasswordFields.shape)
  .refine(passwordsMatch, confirmationError);
const resetSchema = newPasswordFields.refine(passwordsMatch, confirmationError);
const recoveryPath = "/recuperar-contrasena";
const resetPath = "/restablecer-contrasena";
const verificationNotice =
  "Si corresponde, recibirás un enlace de verificación por correo.";

const AuthField = ({
  label,
  field,
  error,
  type,
  autoComplete,
}: {
  label: string;
  field: UseFormRegisterReturn;
  error?: string;
  type: "email" | "password";
  autoComplete: "email" | "current-password" | "new-password";
}) => (
  <Field data-invalid={Boolean(error)}>
    <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
    <Input
      {...field}
      aria-describedby={error ? `${field.name}-error` : undefined}
      aria-invalid={Boolean(error)}
      autoComplete={autoComplete}
      id={field.name}
      required
      type={type}
    />
    {error ? <FieldError id={`${field.name}-error`}>{error}</FieldError> : null}
  </Field>
);

const useAccountForm = <Values extends FieldValues>(
  schema: z.ZodType<Values, Values>
) => {
  const form = useForm<Values, unknown, Values>({
    resolver: zodResolver(schema),
  });
  const [feedback, setFeedback] = useState("");
  const [verificationRequired, setVerificationRequired] = useState(false);

  const submit = (
    route: string,
    onSuccess: () => void,
    options?: {
      payload?: Record<string, string>;
      onRequestError?: (error: AuthRequestError) => void;
    }
  ) =>
    form.handleSubmit(async (values) => {
      setFeedback("");
      setVerificationRequired(false);
      try {
        await authRequest(route, { ...values, ...options?.payload });
        onSuccess();
      } catch (error) {
        if (error instanceof AuthRequestError) {
          setVerificationRequired(error.code === "verification_required");
          options?.onRequestError?.(error);
          for (const [name, message] of Object.entries(error.fields)) {
            if (
              name === "email" ||
              name === "password" ||
              name === "password_confirmation"
            ) {
              form.setError(
                name as Parameters<typeof form.setError>[0],
                { message },
                { shouldFocus: true }
              );
            }
          }
        }
        setFeedback(requestErrorMessage(error));
      }
    });

  return { feedback, form, setFeedback, submit, verificationRequired };
};

export const RegistrationPage = () => {
  const { form, feedback, submit } = useAccountForm(registerSchema);
  const [accepted, setAccepted] = useState(false);
  const { errors, isSubmitting } = form.formState;

  return (
    <AuthLayout
      description="Crea tu cuenta para acceder a tu tablero."
      title="Crear cuenta"
    >
      {accepted ? (
        <output className="block text-sm text-emerald-900">
          {verificationNotice}
        </output>
      ) : (
        <form noValidate onSubmit={submit("register", () => setAccepted(true))}>
          <FieldGroup>
            <AuthField
              autoComplete="email"
              error={errors.email?.message}
              field={form.register("email")}
              label="Correo electrónico"
              type="email"
            />
            <AuthField
              autoComplete="new-password"
              error={errors.password?.message}
              field={form.register("password")}
              label="Contraseña"
              type="password"
            />
            <AuthField
              autoComplete="new-password"
              error={errors.password_confirmation?.message}
              field={form.register("password_confirmation")}
              label="Confirmar contraseña"
              type="password"
            />
            {feedback ? <AuthErrorMessage message={feedback} /> : null}
            <Button className="w-full" disabled={isSubmitting} type="submit">
              {isSubmitting ? "Creando cuenta…" : "Crear cuenta"}
            </Button>
          </FieldGroup>
        </form>
      )}
      <p className="text-sm">
        <Link className={authLinkClass} to="/iniciar-sesion">
          Iniciar sesión
        </Link>
        {accepted ? (
          <>
            {" "}
            ·{" "}
            <Link className={authLinkClass} to="/verificar-correo">
              Solicitar otro enlace
            </Link>
          </>
        ) : null}
      </p>
    </AuthLayout>
  );
};

export const LoginPage = () => {
  const { form, feedback, submit, verificationRequired } =
    useAccountForm(loginSchema);
  const navigate = useNavigate();
  const { errors, isSubmitting } = form.formState;

  return (
    <AuthLayout title="Iniciar sesión">
      <form
        noValidate
        onSubmit={submit("login", () => {
          void navigate("/tablero", { replace: true });
        })}
      >
        <FieldGroup>
          <AuthField
            autoComplete="email"
            error={errors.email?.message}
            field={form.register("email")}
            label="Correo electrónico"
            type="email"
          />
          <AuthField
            autoComplete="current-password"
            error={errors.password?.message}
            field={form.register("password")}
            label="Contraseña"
            type="password"
          />
          {feedback ? <AuthErrorMessage message={feedback} /> : null}
          {verificationRequired ? (
            <Link className={authLinkClass} to="/verificar-correo">
              Solicitar otro enlace
            </Link>
          ) : null}
          <Button className="w-full" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Iniciando sesión…" : "Iniciar sesión"}
          </Button>
        </FieldGroup>
      </form>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link className={authLinkClass} to={recoveryPath}>
          Olvidé mi contraseña
        </Link>
        <Link className={authLinkClass} to="/registro">
          Crear cuenta
        </Link>
      </div>
    </AuthLayout>
  );
};

export const ResendForm = () => {
  const { form, feedback, submit } = useAccountForm(emailSchema);
  const [accepted, setAccepted] = useState(false);
  const { errors, isSubmitting } = form.formState;

  return (
    <form
      noValidate
      onSubmit={submit("verification/resend", () => setAccepted(true))}
    >
      <FieldGroup>
        <AuthField
          autoComplete="email"
          error={errors.email?.message}
          field={form.register("email")}
          label="Correo electrónico"
          type="email"
        />
        {feedback ? <AuthErrorMessage message={feedback} /> : null}
        {accepted && !feedback ? (
          <output className="block text-sm text-emerald-900">
            {verificationNotice}
          </output>
        ) : null}
        <Button className="w-full" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Enviando solicitud…" : "Solicitar otro enlace"}
        </Button>
      </FieldGroup>
    </form>
  );
};

export const RecoveryPage = () => {
  const { feedback, form, submit } = useAccountForm(emailSchema);
  const [accepted, setAccepted] = useState(false);
  const { errors, isSubmitting } = form.formState;

  return (
    <AuthLayout title="Recuperar contraseña">
      {accepted ? (
        <output className="block text-sm">
          Si corresponde, recibirás un enlace para restablecer tu contraseña.
        </output>
      ) : (
        <form
          noValidate
          onSubmit={submit("password-recovery/request", () =>
            setAccepted(true)
          )}
        >
          <FieldGroup>
            <AuthField
              autoComplete="email"
              error={errors.email?.message}
              field={form.register("email")}
              label="Correo electrónico"
              type="email"
            />
            {feedback ? <AuthErrorMessage message={feedback} /> : null}
            <Button className="w-full" disabled={isSubmitting} type="submit">
              {isSubmitting ? "Enviando solicitud…" : "Enviar enlace"}
            </Button>
          </FieldGroup>
        </form>
      )}
      <Link className={authLinkClass} to="/iniciar-sesion">
        Iniciar sesión
      </Link>
    </AuthLayout>
  );
};

export const ResetPasswordPage = () => {
  const { hash } = useLocation();
  const { feedback, form, setFeedback, submit } = useAccountForm(resetSchema);
  const clearFields = form.reset;
  const [token, setToken] = useState(() =>
    new URLSearchParams(hash.slice(1)).get("token")
  );
  const [changed, setChanged] = useState(false);
  const { errors, isSubmitting } = form.formState;

  useLayoutEffect(() => {
    const takeFragment = () => {
      const { pathname, search, hash: fragment } = window.location;
      if (pathname !== resetPath || !fragment) {
        return null;
      }
      window.history.replaceState(window.history.state, "", pathname + search);
      return new URLSearchParams(fragment.slice(1)).get("token");
    };

    takeFragment();
    const onHashChange = () => {
      const nextToken = takeFragment();
      if (nextToken) {
        setToken(nextToken);
        setChanged(false);
        setFeedback("");
        clearFields();
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [clearFields, setFeedback]);

  const reset = token
    ? submit(
        "password-recovery/confirm",
        () => {
          setToken(null);
          setChanged(true);
        },
        {
          payload: { token },
          onRequestError: (error) => {
            if (error.code === "invalid_recovery_link" || error.fields.token) {
              setToken(null);
              clearFields();
            }
          },
        }
      )
    : undefined;

  return (
    <AuthLayout
      title={changed ? "Contraseña actualizada" : "Restablecer contraseña"}
    >
      {changed ? (
        <output className="block text-sm">
          Ya puedes iniciar sesión con tu contraseña nueva.
        </output>
      ) : null}
      {!changed && reset ? (
        <form noValidate onSubmit={reset}>
          <FieldGroup>
            <AuthField
              autoComplete="new-password"
              error={errors.password?.message}
              field={form.register("password")}
              label="Contraseña nueva"
              type="password"
            />
            <AuthField
              autoComplete="new-password"
              error={errors.password_confirmation?.message}
              field={form.register("password_confirmation")}
              label="Confirmar contraseña"
              type="password"
            />
            {feedback ? <AuthErrorMessage message={feedback} /> : null}
            <Button className="w-full" disabled={isSubmitting} type="submit">
              {isSubmitting ? "Guardando contraseña…" : "Guardar contraseña"}
            </Button>
          </FieldGroup>
        </form>
      ) : null}
      {!changed && !reset ? (
        <>
          <AuthErrorMessage
            message={
              feedback || "Este enlace no es válido o ya no está disponible."
            }
          />
          <Link className={authLinkClass} to={recoveryPath}>
            Solicitar otro enlace
          </Link>
        </>
      ) : null}
      <Link className={authLinkClass} to="/iniciar-sesion">
        Iniciar sesión
      </Link>
    </AuthLayout>
  );
};
