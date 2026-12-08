import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";

const taskPath = "/api/v1/tasks";
const boardPath = "/api/v1/board";
const repetitions = 20;
const statuses = ["pending", "in_progress", "completed"] as const;
const counts = [167, 167, 166];
const profiles = [
  { name: "escritorio", viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  { name: "móvil", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const network = {
  offline: false,
  latency: 120,
  downloadThroughput: 1_250_000,
  uploadThroughput: 375_000,
};
const limits = {
  carga: 3000,
  creación: 1000,
  edición: 1000,
  eliminación: 1000,
  estado: 1000,
  orden: 100,
};

type Operation = keyof typeof limits;
type Task = { id: string; title: string };
type Column = { status: (typeof statuses)[number]; tasks: Task[] };
type Measurement = { trigger: string; event: "click" | "change"; message?: string; firstCard?: string };

const readBoard = async (page: Page): Promise<Column[]> => {
  const response = await page.request.get(boardPath);
  expect(response.ok()).toBe(true);
  return (await response.json()).columns;
};

const verifyBoard = async (page: Page, expected: Column[]) => {
  const columns = page.locator("[data-column-status]");
  await expect(columns).toHaveCount(expected.length);
  for (const [index, column] of expected.entries()) {
    const visible = columns.nth(index);
    await expect(visible).toHaveAttribute("data-column-status", column.status);
    await expect(visible.getByText(column.tasks.length + " tareas", { exact: true })).toBeVisible();
    await expect(visible.locator("[data-task-title]")).toHaveText(column.tasks.map(({ title }) => title));
    const ids = await visible.locator("[data-task-id]").evaluateAll((cards) =>
      cards.map((card) => card.getAttribute("data-task-id"))
    );
    expect(ids).toEqual(column.tasks.map(({ id }) => id));
  }
};

const startMeasurement = async (page: Page, measurement: Measurement) => {
  await page.evaluate(({ trigger, event, message, firstCard }) => {
    const state = { end: null as number | null };
    Object.assign(window, { movioTiming: state });
    const handler = (input: Event) => {
      if (!(input.target instanceof Element) || !input.target.closest(trigger)) {
        return;
      }
      document.removeEventListener(event, handler, true);
      const start = performance.now();
      const checkFrame = () => {
        const matched = firstCard
          ? document.querySelector('[data-column-status="pending"] [data-task-id]')
              ?.getAttribute("data-task-id") === firstCard
          : Array.from(document.querySelectorAll("output")).some((output) =>
              output.textContent === message && output.getClientRects().length > 0
            );
        if (matched) {
          state.end = performance.now() - start;
        } else if (performance.now() - start < 10_000) {
          requestAnimationFrame(checkFrame);
        }
      };
      requestAnimationFrame(checkFrame);
    };
    document.addEventListener(event, handler, true);
  }, measurement);
};

const finishMeasurement = async (page: Page): Promise<number> => {
  const recorded = await page.waitForFunction(() =>
    (window as Window & { movioTiming?: { end: number | null } }).movioTiming?.end ?? false,
    undefined, { timeout: 11_000 }
  );
  return await recorded.jsonValue() as number;
};

export const measureBoard = async (browser: Browser, page: Page, baseURL: string) => {
  const origin = new URL(baseURL).origin;
  const headers = { Origin: origin };
  const create = async (title: string): Promise<Task> => {
    const response = await page.request.post(taskPath, {
      headers: { ...headers, "Idempotency-Key": randomUUID() },
      data: { title, description: "Descripción sintética para la validación." },
    });
    expect(response.status()).toBe(201);
    return { id: (await response.json()).id, title };
  };
  const move = async (id: string, status: Column["status"], before?: string) => {
    const data = before ? { mode: "position", status, before_task_id: before } : { mode: "status", status };
    expect((await page.request.patch(taskPath + "/" + id + "/move", { headers, data })).ok()).toBe(true);
  };
  for (const [index, status] of statuses.entries()) {
    for (let number = 0; number < counts[index]; number += 1) {
      const task = await create("Tarea de referencia " + (index + 1) + "-" + (number + 1));
      if (status !== "pending") {
        await move(task.id, status);
      }
    }
  }

  const baseline = await readBoard(page);
  const ids = baseline.flatMap((column) => column.tasks.map((task) => task.id));
  expect(new Set(ids).size).toBe(500);
  expect(baseline.map((column) => column.tasks.length)).toEqual(counts);
  console.log("Muestra lista: 500 tareas únicas en PostgreSQL.");
  const storageState = await page.context().storageState();
  const results = [];
  for (const { name, ...options } of profiles) {
    const context = await browser.newContext({ ...options, baseURL, storageState });
    try {
      const tab = await context.newPage();
      tab.setDefaultTimeout(10_000);
      const cdp = await context.newCDPSession(tab);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", network);
      const samples: Record<Operation, number[]> = {
        carga: [], creación: [], edición: [], eliminación: [], estado: [], orden: [],
      };
      const newTask = tab.getByRole("button", { name: "Nueva tarea" });
      const checkLoad = async () => {
        await cdp.send("Network.clearBrowserCache");
        await tab.goto("/tablero", { waitUntil: "commit" });
        const timing = await tab.waitForFunction(() =>
          document.querySelectorAll("[data-task-id]").length === 500 &&
            Array.from(document.querySelectorAll("button")).some((button) =>
              button.textContent?.trim() === "Nueva tarea" && !button.disabled
            ) ? performance.now() : false
        );
        samples.carga.push(await timing.jsonValue() as number);
      };
      await tab.goto("/tablero");
      await verifyBoard(tab, baseline);
      const observedHealthMs = await tab.evaluate(async () => {
        const start = performance.now();
        const response = await fetch("/api/v1/health", { cache: "no-store" });
        if (!response.ok) {
          throw new Error("No se pudo verificar el perfil de red.");
        }
        await response.json();
        return performance.now() - start;
      });
      expect(observedHealthMs).toBeGreaterThanOrEqual(network.latency - 5);

      const [first, second] = baseline[0].tasks;
      const firstButton = tab.getByRole("button", { name: first.title, exact: true });
      const firstCard = '[data-task-id="' + first.id + '"]';
      const secondCard = '[data-task-id="' + second.id + '"]';
      const confirmMove = () => expect(tab.getByText("Movimiento guardado.")).toBeVisible();
      const reload = async () => {
        await tab.reload({ waitUntil: "domcontentloaded" });
        await expect(newTask).toBeEnabled();
      };
      const measure = async (operation: Operation, timing: Measurement, action: () => Promise<unknown>) => {
        await startMeasurement(tab, timing);
        await action();
        samples[operation].push(await finishMeasurement(tab));
      };
      const click = { event: "click" } as const;
      const save = () => tab.getByRole("button", { name: "Guardar tarea" }).click();
      for (let repetition = 0; repetition < repetitions; repetition += 1) {
        await checkLoad();

        await newTask.click();
        const title = tab.getByLabel("Título");
        const temporaryTitle = "Muestra de escritura " + repetition;
        await title.fill(temporaryTitle);
        await measure("creación", { ...click, trigger: 'button[type="submit"]', message: "Tarea creada." }, save);
        const temporary = (await readBoard(page))[0].tasks.find((task) => task.title === temporaryTitle);
        if (!temporary) {
          throw new Error("El alta confirmada no aparece en la API.");
        }

        await firstButton.click();
        await tab.getByRole("button", { name: "Editar tarea" }).click();
        await title.fill(first.title + " editada");
        await measure("edición", { ...click, trigger: 'button[type="submit"]', message: "Cambios guardados." }, save);
        expect((await page.request.put(taskPath + "/" + first.id, {
          headers, data: { title: first.title, description: "Descripción sintética para la validación." },
        })).ok()).toBe(true);
        // Keep the disposable card near the top for the deletion measurement.
        await move(temporary.id, "pending", second.id);
        await reload();

        await tab.getByRole("button", { name: temporaryTitle, exact: true }).click();
        await tab.getByRole("button", { name: "Eliminar tarea" }).click();
        const confirm = tab.getByRole("button", { name: "Confirmar eliminación" });
        await measure("eliminación", { ...click, trigger: '[role="alertdialog"] button', message: "Tarea eliminada." },
          () => confirm.click());
        expect((await page.request.get(taskPath + "/" + temporary.id)).status()).toBe(404);

        const selector = firstCard + ' [data-move-control="status"]';
        await measure("estado", { event: "change", trigger: selector, message: "Movimiento guardado." },
          () => tab.locator(selector).selectOption("completed"));
        await move(first.id, "pending", second.id);
        await reload();

        const up = secondCard + ' [data-move-control="up"]';
        await measure("orden", { ...click, trigger: up, firstCard: second.id }, () => tab.locator(up).click());
        await confirmMove();
        await move(first.id, "pending", second.id);
        await reload();
        if ((repetition + 1) % 5 === 0) {
          console.log("Perfil " + name + ": " + (repetition + 1) + "/" + repetitions + " rondas.");
        }
      }
      await verifyBoard(tab, baseline);
      expect(await readBoard(page)).toEqual(baseline);
      const summary = Object.entries(samples).map(([operation, values]) => {
        const sorted = [...values].sort((left, right) => left - right);
        const maximum = sorted[sorted.length - 1];
        const limit = limits[operation as Operation];
        return {
          operation, limit, samples: values, p95: sorted[Math.ceil(0.95 * sorted.length) - 1], maximum,
          exceeded: values.filter((value) => value > limit).length,
        };
      });
      const result = { profile: name, ...options, observedHealthMs, summary };
      results.push(result);
      console.log("Mediciones del perfil " + name + ": " + JSON.stringify(result));
    } finally {
      await context.close();
    }
  }
  return { counts, network, repetitions, results };
};
