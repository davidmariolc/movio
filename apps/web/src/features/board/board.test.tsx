import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";

import { AppRoutes } from "../../app-routes";
import { boardQueryKey } from "./board-api";
import type { TaskCard, TaskDetail } from "./board-api";

const first: TaskDetail = {
  description: "Completar la primera sección",
  id: "116fe3de-54ac-4a4e-a917-b61ea4505d36",
  status: "pending",
  title: "Revisar el informe",
};
const second: TaskDetail = {
  description: null,
  id: "312faf65-7f51-4a12-988a-89bba88af12b",
  status: "completed",
  title: "Enviar el acta",
};
const third: TaskDetail = {
  description: null,
  id: "17759ca7-cf97-46ed-9b25-0a156b5e0910",
  status: "pending",
  title: "Preparar el resumen",
};

const board = (tasks: TaskDetail[] = []) => ({
  columns: ["pending", "in_progress", "completed"].map((status) => ({
    status,
    tasks: tasks
      .filter((task) => task.status === status)
      .map(({ id, title }): TaskCard => ({ id, title })),
  })),
});

const noContent = () => new Response(null, { status: 204 });
const failure = (status: number, message: string) =>
  Response.json({ code: "test_error", message }, { status });

const renderBoard = (fetch: typeof globalThis.fetch) => {
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/tablero"]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
};

const submit = () => {
  fireEvent.click(screen.getByRole("button", { name: "Guardar tarea" }));
};
const openTask = async (task: TaskCard) => {
  fireEvent.click(await screen.findByRole("button", { name: task.title }));
};
const fill = (label: string | RegExp, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("presenta tres columnas vacías con orientación y contadores en cero", async () => {
  renderBoard((path) =>
    Promise.resolve(
      path === "/api/v1/board" ? Response.json(board()) : noContent()
    )
  );
  await screen.findByRole("button", { name: "Nueva tarea" });
  const columns = screen.getAllByRole("heading", { level: 2 });
  expect(columns.map((heading) => heading.textContent)).toEqual([
    "Pendiente",
    "En progreso",
    "Finalizada",
  ]);
  for (const heading of columns) {
    const region = within(
      screen.getByRole("region", { name: heading.textContent ?? "" })
    );
    expect(region.getByText("0")).toBeTruthy();
    expect(region.getByText(/crea una tarea|aquí aparecerán/iu)).toBeTruthy();
  }
});

test("abre el detalle de tarjetas con y sin descripción", async () => {
  renderBoard((path) => {
    if (path === "/api/v1/board") {
      return Promise.resolve(Response.json(board([first, second])));
    }
    if (path === `/api/v1/tasks/${first.id}`) {
      return Promise.resolve(Response.json(first));
    }
    if (path === `/api/v1/tasks/${second.id}`) {
      return Promise.resolve(Response.json(second));
    }
    return Promise.resolve(noContent());
  });
  await openTask(first);
  expect(await screen.findByText(first.description ?? "")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Cerrar$/u }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await openTask(second);
  await within(screen.getByRole("dialog")).findByText("Finalizada");
  expect(
    within(screen.getByRole("dialog")).queryByText("Descripción")
  ).toBeNull();
});

test("valida límites, conserva el borrador y solo añade la tarjeta al confirmar", async () => {
  const keys: (string | null)[] = [];
  const title = "🌱".repeat(100);
  const description = "🌱".repeat(1000);
  const result = { ...first, description, title };
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation((path, options) => {
      if (path === "/api/v1/board") {
        return Promise.resolve(Response.json(board()));
      }
      if (path === "/api/v1/tasks") {
        keys.push(new Headers(options?.headers).get("Idempotency-Key"));
        expect(options?.body).toBe(JSON.stringify({ description, title }));
        if (keys.length === 1) {
          return Promise.reject(new TypeError("Sin respuesta"));
        }
        return Promise.resolve(
          Response.json(
            { board: board([result]), id: result.id },
            { status: 201 }
          )
        );
      }
      return Promise.resolve(noContent());
    });
  renderBoard(fetch);
  fireEvent.click(await screen.findByRole("button", { name: "Nueva tarea" }));
  const titleField = screen.getByLabelText("Título");
  submit();
  const titleError = await screen.findByText(/título de entre 1 y 100/u);
  expect(titleField.getAttribute("aria-describedby")).toBe(titleError.id);
  expect(document.activeElement).toBe(titleField);
  fill("Título", `${title}🌱`);
  fill(/Descripción/u, `${description}🌱`);
  submit();
  await screen.findByText(/descripción de hasta 1.000/u);
  expect(keys).toHaveLength(0);
  fill("Título", `\u0085${title}\u3000`);
  fill(/Descripción/u, description);
  submit();
  await screen.findByText(/No pudimos conectar/u);
  expect((titleField as HTMLInputElement).value).toBe(`\u0085${title}\u3000`);
  expect(screen.queryByText("Tarea creada.")).toBeNull();
  submit();
  await screen.findByText("Tarea creada.");
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
  const column = within(screen.getByRole("region", { name: "Pendiente" }));
  expect(column.getByText("1")).toBeTruthy();
  expect(column.getByRole("button", { name: title })).toBeTruthy();
});

test("edita una tarea con datos confirmados y conserva su columna", async () => {
  const updated = { ...first, description: null, title: "Informe actualizado" };
  renderBoard((path, options) => {
    if (path === "/api/v1/board") {
      return Promise.resolve(Response.json(board([first])));
    }
    if (path === `/api/v1/tasks/${first.id}`) {
      if (options?.method === "PUT") {
        expect(options.body).toBe(
          JSON.stringify({ description: null, title: updated.title })
        );
        return Promise.resolve(Response.json(board([updated])));
      }
      return Promise.resolve(Response.json(first));
    }
    return Promise.resolve(noContent());
  });
  await openTask(first);
  fireEvent.click(await screen.findByRole("button", { name: "Editar tarea" }));
  expect((screen.getByLabelText("Título") as HTMLInputElement).value).toBe(
    first.title
  );
  fill("Título", updated.title);
  fill(/Descripción/u, "");
  submit();
  await screen.findByText("Cambios guardados.");
  expect(
    within(screen.getByRole("region", { name: "Pendiente" })).getByRole(
      "button",
      { name: updated.title }
    )
  ).toBeTruthy();
});

test("cancelar el borrado conserva la tarjeta y confirmar restaura el foco", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation((path, options) => {
      if (path === "/api/v1/board") {
        return Promise.resolve(Response.json(board([first])));
      }
      if (path === `/api/v1/tasks/${first.id}`) {
        return Promise.resolve(
          options?.method === "DELETE"
            ? Response.json(board())
            : Response.json(first)
        );
      }
      return Promise.resolve(noContent());
    });
  renderBoard(fetch);
  await openTask(first);
  const remove = await screen.findByRole("button", { name: "Eliminar tarea" });
  fireEvent.click(remove);
  const dialog = within(await screen.findByRole("alertdialog"));
  expect(dialog.getByText(/no se puede deshacer/u)).toBeTruthy();
  const cancel = dialog.getByRole("button", { name: "Cancelar" });
  await waitFor(() => expect(document.activeElement).toBe(cancel));
  fireEvent.keyDown(cancel, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  const restored = await screen.findByRole("button", {
    name: "Eliminar tarea",
  });
  await waitFor(() => expect(document.activeElement).toBe(restored));
  expect(
    fetch.mock.calls.some(([, options]) => options?.method === "DELETE")
  ).toBe(false);
  fireEvent.click(restored);
  const confirmation = within(await screen.findByRole("alertdialog"));
  fireEvent.click(
    confirmation.getByRole("button", { name: "Confirmar eliminación" })
  );
  await screen.findByText("Tarea eliminada.");
  expect(screen.queryByRole("button", { name: first.title })).toBeNull();
  const newTask = screen.getByRole("button", { name: "Nueva tarea" });
  await waitFor(() => expect(document.activeElement).toBe(newTask));
});

test("un 401 del detalle lleva al inicio de sesión y retira el tablero de caché", async () => {
  const client = renderBoard((path) => {
    if (path === "/api/v1/board") {
      return Promise.resolve(Response.json(board([first])));
    }
    if (path === `/api/v1/tasks/${first.id}`) {
      return Promise.resolve(failure(401, "Inicia sesión para continuar."));
    }
    return Promise.resolve(noContent());
  });
  await openTask(first);
  await screen.findByRole("heading", { name: "Iniciar sesión" });
  expect(screen.queryByRole("button", { name: first.title })).toBeNull();
  expect(client.getQueriesData({ queryKey: boardQueryKey })).toEqual([]);
});

test("descarta la respuesta tardía de una cuenta al iniciar sesión con otra", async () => {
  let boardRequests = 0;
  let lateSignal: AbortSignal | null | undefined;
  let releaseLateResponse = false;
  let lateResponseDelivered = false;
  const lateResponse = async () => {
    await vi.waitUntil(() => releaseLateResponse, { timeout: 4000 });
    lateResponseDelivered = true;
    return Response.json(board([first]));
  };
  const client = renderBoard((path, options) => {
    if (path !== "/api/v1/board") {
      return Promise.resolve(noContent());
    }
    boardRequests += 1;
    if (boardRequests === 1) {
      lateSignal = options?.signal;
      return lateResponse();
    }
    return Promise.resolve(Response.json(board([second])));
  });
  const logout = await screen.findByRole("button", { name: "Cerrar sesión" });
  await waitFor(() => expect(lateSignal).toBeDefined());
  fireEvent.click(logout);
  await screen.findByRole("heading", { name: "Iniciar sesión" });
  expect(lateSignal?.aborted).toBe(true);
  expect(client.getQueriesData({ queryKey: boardQueryKey })).toEqual([]);
  fill("Correo electrónico", "otra@example.com");
  fill("Contraseña", "Contraseña de prueba válida");
  fireEvent.click(screen.getByRole("button", { name: "Iniciar sesión" }));
  await screen.findByRole("button", { name: second.title });
  releaseLateResponse = true;
  await waitFor(() => expect(lateResponseDelivered).toBe(true));
  expect(screen.queryByRole("button", { name: first.title })).toBeNull();
  expect(
    client.getQueriesData({ queryKey: boardQueryKey }).map(([, data]) => data)
  ).toEqual([board([second])]);
});

test("muestra el movimiento provisional y confirma solo al recibir la respuesta", async () => {
  const original = board([first, second]);
  const moved = board([second, { ...first, status: "completed" }]);
  let confirmed = false;
  const delayedResponse = async () => {
    await vi.waitUntil(() => confirmed);
    return Response.json(moved);
  };
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation((path, options) => {
      if (path === "/api/v1/board") {
        return Promise.resolve(Response.json(original));
      }
      if (path === `/api/v1/tasks/${first.id}/move`) {
        expect(options?.method).toBe("PATCH");
        expect(options?.body).toBe(
          JSON.stringify({ mode: "status", status: "completed" })
        );
        return delayedResponse();
      }
      return Promise.resolve(noContent());
    });
  const client = renderBoard(fetch);
  const selector = await screen.findByRole("combobox", {
    name: `Estado de ${first.title}`,
  });
  selector.focus();
  fireEvent.change(selector, { target: { value: "pending" } });
  expect(
    fetch.mock.calls.filter(([, options]) => options?.method === "PATCH")
  ).toHaveLength(0);
  fireEvent.change(selector, { target: { value: "completed" } });

  const destination = within(
    screen.getByRole("region", { name: "Finalizada" })
  );
  const movedSelector = destination.getByRole<HTMLSelectElement>("combobox", {
    name: `Estado de ${first.title}`,
  });
  expect(movedSelector.disabled).toBe(true);
  expect(destination.getByText("2")).toBeTruthy();
  expect(destination.getAllByRole("listitem")[1]?.textContent).toContain(
    first.title
  );
  expect(screen.getByText("Guardando movimiento…")).toBeTruthy();
  expect(screen.queryByText("Movimiento guardado.")).toBeNull();
  expect(client.getQueriesData({ queryKey: boardQueryKey })[0]?.[1]).toEqual(
    original
  );
  fireEvent.change(movedSelector, { target: { value: "in_progress" } });
  confirmed = true;
  await screen.findByText("Movimiento guardado.");
  expect(
    fetch.mock.calls.filter(([, options]) => options?.method === "PATCH")
  ).toHaveLength(1);
  expect(movedSelector.value).toBe("completed");
  expect(movedSelector.disabled).toBe(false);
  expect(document.activeElement).toBe(movedSelector);
  expect(client.getQueriesData({ queryKey: boardQueryKey })[0]?.[1]).toEqual(
    moved
  );
});

test("restaura estado, orden y contadores cuando el movimiento falla", async () => {
  const original = board([first, third]);
  const client = renderBoard((path) => {
    if (path === "/api/v1/board") {
      return Promise.resolve(Response.json(original));
    }
    if (path === `/api/v1/tasks/${first.id}/move`) {
      return Promise.resolve(
        failure(409, "La posición ya no está disponible.")
      );
    }
    return Promise.resolve(noContent());
  });
  const selector = await screen.findByRole("combobox", {
    name: `Estado de ${first.title}`,
  });
  selector.focus();
  fireEvent.change(selector, { target: { value: "completed" } });
  await screen.findByText("La posición ya no está disponible.");
  const pending = within(screen.getByRole("region", { name: "Pendiente" }));
  expect(pending.getByText("2")).toBeTruthy();
  expect(pending.getAllByRole("listitem")[0]?.textContent).toContain(
    first.title
  );
  expect(
    within(screen.getByRole("region", { name: "Finalizada" })).getByText("0")
  ).toBeTruthy();
  expect(document.activeElement).toBe(
    pending.getByRole("combobox", { name: `Estado de ${first.title}` })
  );
  expect(client.getQueriesData({ queryKey: boardQueryKey })[0]?.[1]).toEqual(
    original
  );
  expect(screen.queryByText("Movimiento guardado.")).toBeNull();
});

test("sube y baja una tarjeta con la referencia esperada y conserva el foco", async () => {
  const requests: unknown[] = [];
  renderBoard((path, options) => {
    if (path === "/api/v1/board") {
      return Promise.resolve(Response.json(board([first, third])));
    }
    if (path === `/api/v1/tasks/${third.id}/move`) {
      requests.push(options?.body);
      const tasks = requests.length === 1 ? [third, first] : [first, third];
      return Promise.resolve(Response.json(board(tasks)));
    }
    return Promise.resolve(noContent());
  });
  const up = await screen.findByRole<HTMLButtonElement>("button", {
    name: `Subir ${third.title}`,
  });
  const down = screen.getByRole<HTMLButtonElement>("button", {
    name: `Bajar ${third.title}`,
  });
  expect(down.disabled).toBe(true);
  up.focus();
  fireEvent.click(up);
  await screen.findByText("Movimiento guardado.");
  expect(up.disabled).toBe(true);
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: third.title })
  );
  down.focus();
  fireEvent.click(down);
  await screen.findByText("Movimiento guardado.");
  expect(down.disabled).toBe(true);
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: third.title })
  );
  expect(requests).toEqual([
    JSON.stringify({
      mode: "position",
      status: "pending",
      before_task_id: first.id,
    }),
    JSON.stringify({
      mode: "position",
      status: "pending",
      before_task_id: null,
    }),
  ]);
});

test("un 401 del movimiento retira el tablero privado", async () => {
  const client = renderBoard((path) => {
    if (path === "/api/v1/board") {
      return Promise.resolve(Response.json(board([first])));
    }
    if (path === `/api/v1/tasks/${first.id}/move`) {
      return Promise.resolve(failure(401, "Inicia sesión para continuar."));
    }
    return Promise.resolve(noContent());
  });
  const selector = await screen.findByRole("combobox", {
    name: `Estado de ${first.title}`,
  });
  fireEvent.change(selector, { target: { value: "completed" } });
  await screen.findByRole("heading", { name: "Iniciar sesión" });
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(client.getQueriesData({ queryKey: boardQueryKey })).toEqual([]);
});
