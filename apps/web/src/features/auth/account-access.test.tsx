import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { BrowserRouter, MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";

import { AppRoutes } from "../../app-routes";

const password = "Contraseña de prueba 🔒";
const email = "persona@example.com";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const renderAt = (route: string) => {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const change = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value },
  });
};

test("etiqueta los campos, lleva el foco al error e indica la espera durante el alta", async () => {
  let accepted = false;
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementationOnce(async () => {
      await vi.waitUntil(() => accepted);
      return new Response(null, { status: 202 });
    });
  vi.stubGlobal("fetch", fetch);
  renderAt("/registro");

  const submit = screen.getByRole("button", { name: "Crear cuenta" });
  change("Correo electrónico", email);
  change("Contraseña", password);
  change("Confirmar contraseña", `${password} `);
  fireEvent.click(submit);
  const error = await screen.findByText("Las contraseñas deben coincidir.");
  const confirmation = screen.getByLabelText("Confirmar contraseña");
  expect(document.activeElement).toBe(confirmation);
  expect(confirmation.getAttribute("aria-invalid")).toBe("true");
  expect(confirmation.getAttribute("aria-describedby")).toBe(error.id);
  expect(confirmation.getAttribute("autocomplete")).toBe("new-password");
  expect(fetch).not.toHaveBeenCalled();

  change("Confirmar contraseña", password);
  fireEvent.click(submit);
  const pending = await screen.findByRole("button", {
    name: "Creando cuenta…",
  });
  expect(pending.hasAttribute("disabled")).toBe(true);
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/auth/register",
    expect.objectContaining({
      body: JSON.stringify({
        email,
        password,
        password_confirmation: password,
      }),
      method: "POST",
    })
  );
  accepted = true;
  await screen.findByRole("status");
});

test("ofrece reenvío al intentar iniciar sesión con correo pendiente", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json(
        { code: "verification_required", message: "Verifica tu correo." },
        { status: 403 }
      )
    );
  vi.stubGlobal("fetch", fetch);
  renderAt("/iniciar-sesion");
  change("Correo electrónico", email);
  change("Contraseña", password);
  fireEvent.click(screen.getByRole("button", { name: "Iniciar sesión" }));
  const guidance = await screen.findByRole("alert");
  expect(guidance.textContent).toBe("Verifica tu correo.");
  fireEvent.click(screen.getByRole("link", { name: "Solicitar otro enlace" }));
  await screen.findByRole("button", { name: "Solicitar otro enlace" });
});

test("quita el fragmento, conserva el token ante fallos y ofrece reenvío si venció", async () => {
  const token = "token-sintetico";
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValueOnce(new TypeError("Sin conexión"))
    .mockResolvedValueOnce(
      Response.json(
        {
          code: "invalid_verification_link",
          message: "El enlace ya no está disponible.",
        },
        { status: 400 }
      )
    );
  vi.stubGlobal("fetch", fetch);
  window.history.replaceState(null, "", `/verificar-correo#token=${token}`);
  render(
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
  expect(window.location.hash).toBe("");
  expect(fetch).not.toHaveBeenCalled();

  const confirm = screen.getByRole("button", { name: "Verificar correo" });
  fireEvent.click(confirm);
  const networkError = await screen.findByRole("alert");
  expect(networkError.textContent).toContain("No pudimos conectar");
  fireEvent.click(confirm);
  const expired = await screen.findByRole("alert");
  expect(expired.textContent).toBe("El enlace ya no está disponible.");
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [path, options] of fetch.mock.calls) {
    expect(path).toBe("/api/v1/auth/verification/confirm");
    expect(options?.body).toBe(JSON.stringify({ token }));
  }
  expect(
    screen.getByRole("button", { name: "Solicitar otro enlace" })
  ).toBeTruthy();
});

test("espera la sesión del servidor, permite reintentar y muestra la entrada solo con autorización", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValueOnce(new TypeError("Sin conexión"))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockImplementation(() => Promise.resolve(Response.json({ columns: [] })));
  vi.stubGlobal("fetch", fetch);
  renderAt("/tablero");
  expect(screen.queryByRole("heading", { name: "Tu tablero" })).toBeNull();
  const retry = await screen.findByRole("button", { name: "Reintentar" });
  fireEvent.click(retry);
  expect(
    await screen.findByRole("heading", { name: "Tu tablero" })
  ).toBeTruthy();
});

test("redirige la navegación privada cuando la API responde 401", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { code: "session_required", message: "Inicia sesión." },
          { status: 401 }
        )
      )
  );
  renderAt("/tablero");
  await waitFor(() => {
    expect(
      screen.getByRole("heading", { name: "Iniciar sesión" })
    ).toBeTruthy();
  });
  expect(screen.queryByRole("heading", { name: "Tu tablero" })).toBeNull();
});

test("mantiene el tablero al fallar el cierre y sale cuando el servidor lo confirma", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockImplementation((path) => {
      if (path === "/api/v1/board") {
        return Promise.resolve(Response.json({ columns: [] }));
      }
      return Promise.reject(new TypeError("Sin conexión"));
    });
  vi.stubGlobal("fetch", fetch);
  renderAt("/tablero");
  const logout = await screen.findByRole("button", { name: "Cerrar sesión" });
  expect(fetch).toHaveBeenNthCalledWith(
    1,
    "/api/v1/auth/session/activity",
    expect.objectContaining({ method: "POST" })
  );
  fireEvent.click(logout);
  const connectionError = await screen.findByText(/No pudimos conectar/u);
  expect(connectionError.getAttribute("role")).toBe("alert");
  expect(screen.getByRole("heading", { name: "Tu tablero" })).toBeTruthy();
  fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
  fireEvent.click(logout);
  await screen.findByRole("heading", { name: "Iniciar sesión" });
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/auth/logout",
    expect.objectContaining({ method: "POST" })
  );
});

test("solicita un enlace de recuperación y muestra un mensaje neutral", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 202 }));
  vi.stubGlobal("fetch", fetch);
  renderAt("/iniciar-sesion");
  fireEvent.click(screen.getByRole("link", { name: "Olvidé mi contraseña" }));
  change("Correo electrónico", email);
  fireEvent.click(screen.getByRole("button", { name: "Enviar enlace" }));
  const notice = await screen.findByRole("status");
  expect(notice.textContent).toContain("Si corresponde");
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/auth/password-recovery/request",
    expect.objectContaining({ body: JSON.stringify({ email }), method: "POST" })
  );
});

test("quita el fragmento, conserva el formulario al reintentar y ofrece otro enlace si el anterior venció", async () => {
  const token = "enlace-de-prueba";
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValueOnce(new TypeError("Sin conexión"))
    .mockResolvedValueOnce(
      Response.json(
        {
          code: "invalid_recovery_link",
          message: "Este enlace no es válido o ya no está disponible.",
        },
        { status: 400 }
      )
    );
  vi.stubGlobal("fetch", fetch);
  window.history.replaceState(
    null,
    "",
    `/restablecer-contrasena#token=${token}`
  );
  render(
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
  expect(window.location.hash).toBe("");
  const save = screen.getByRole("button", { name: "Guardar contraseña" });
  change("Contraseña nueva", password);
  change("Confirmar contraseña", `${password} `);
  fireEvent.click(save);
  await screen.findByText("Las contraseñas deben coincidir.");
  const confirmation = screen.getByLabelText("Confirmar contraseña");
  expect(document.activeElement).toBe(confirmation);
  expect(fetch).not.toHaveBeenCalled();

  change("Confirmar contraseña", password);
  fireEvent.click(save);
  await screen.findByText(/No pudimos conectar/u);
  expect(confirmation).toHaveProperty("value", password);
  fireEvent.click(save);
  await screen.findByRole("link", { name: "Solicitar otro enlace" });
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/auth/password-recovery/confirm",
    expect.objectContaining({
      body: JSON.stringify({
        password,
        password_confirmation: password,
        token,
      }),
      method: "POST",
    })
  );
  expect(screen.getByRole("link", { name: "Iniciar sesión" })).toBeTruthy();
});
