import * as z from "zod";

const errorSchema = z.object({
  code: z.string(),
  fields: z.record(z.string(), z.string()).optional(),
  message: z.string(),
});

export class AuthRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, data?: z.infer<typeof errorSchema>) {
    super(
      data?.message ?? "No pudimos completar la solicitud. Inténtalo de nuevo."
    );
    this.name = "AuthRequestError";
    this.status = status;
    this.code = data?.code ?? "request_failed";
    this.fields = data?.fields ?? {};
  }
}

export const readRequestError = async (response: Response) => {
  const body: unknown = await response.json().catch(() => null);
  const error = errorSchema.safeParse(body);
  const retryAfter = Number(response.headers.get("Retry-After"));
  if (
    response.status === 429 &&
    Number.isSafeInteger(retryAfter) &&
    retryAfter > 0
  ) {
    const minutes = Math.ceil(retryAfter / 60);
    const wait = retryAfter <= 60 ? `${retryAfter} s` : `${minutes} min`;
    return new AuthRequestError(429, {
      code: "rate_limited",
      message: `Has realizado demasiados intentos. Vuelve a intentarlo en ${wait}.`,
    });
  }
  return new AuthRequestError(response.status, error.data);
};

export const isUnauthorized = (error: unknown) =>
  error instanceof AuthRequestError && error.status === 401;

export const authRequest = async (
  path: string,
  data?: Record<string, string>,
  signal?: AbortSignal
) => {
  const response = await fetch(`/api/v1/auth/${path}`, {
    cache: "no-store",
    credentials: "same-origin",
    ...(signal ? { signal } : {}),
    ...(data
      ? {
          body: JSON.stringify(data),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }
      : {}),
  });

  if (!response.ok) {
    throw await readRequestError(response);
  }
  return true;
};

export const requestErrorMessage = (error: unknown) =>
  error instanceof AuthRequestError
    ? error.message
    : "No pudimos conectar con Movio. Inténtalo de nuevo.";
