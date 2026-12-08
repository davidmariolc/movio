import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, type Locator, type Page, expect, test } from "@playwright/test";

import { measureBoard } from "../board-performance";

const mailpitUrl = process.env.MOVIO_MAILPIT_URL;
const password = "Contraseña sintética para Movio 🔐";

interface CapturedMessage {
  ID: string;
  To: { Address: string }[];
}

const verificationLink = /https?:\/\/[^\s]+\/verificar-correo#token=[\w-]{43}/u;

const recoveryLink = /https?:\/\/[^\s]+\/restablecer-contrasena#token=[\w-]{43}/u;
const authPath = "/api/v1/auth";
const sessionPath = `${authPath}/session`;
const newPassword = "Contraseña recuperada para Movio 🔑";

const linksFor = async (
  request: APIRequestContext,
  email: string,
  pattern = verificationLink
) => {
  const response = await request.get(`${mailpitUrl}/api/v1/messages`);
  expect(response.ok()).toBe(true);
  const inbox: { messages: CapturedMessage[] | null } = await response.json();
  const messages = (inbox.messages ?? []).filter(({ To }) =>
    To.some(({ Address }) => Address === email)
  );
  return Promise.all(
    messages.map(async ({ ID }) => {
      const message = await request.get(`${mailpitUrl}/api/v1/message/${ID}`);
      expect(message.ok()).toBe(true);
      const content: { Text: string } = await message.json();
      return content.Text.match(pattern)?.[0] ?? "";
    })
  );
};

test("registra, recibe dos enlaces, verifica con el primero y accede a la entrada privada", async ({
  page,
  context,
  request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de cuenta.");
  const email = `cuenta-${randomUUID()}@example.com`;
  const privateUrl = "/tablero";
  const verification = page.getByRole("button", { name: "Verificar correo", exact: true });
  const sessionPath = "/api/v1/auth/session";

  await page.goto(privateUrl);
  await expect(page).toHaveURL(/\/iniciar-sesion$/u);
  expect((await page.request.get(sessionPath)).status()).toBe(401);
  await page.goto("/");
  await page.getByRole("link", { name: "Crear cuenta" }).click();
  const register = page.getByRole("button", { name: "Crear cuenta" });
  const emailField = page.getByLabel("Correo electrónico");
  const passwordField = page.getByLabel("Contraseña", { exact: true });
  const confirmation = page.getByLabel("Confirmar contraseña");

  await register.click();
  await expect(emailField).toBeFocused();
  await expect(emailField).toHaveAccessibleDescription("Introduce una dirección de correo válida.");
  await emailField.fill(email);
  await emailField.press("Tab");
  await expect(passwordField).toBeFocused();
  await passwordField.fill(password);
  await passwordField.press("Tab");
  await expect(confirmation).toBeFocused();
  await confirmation.fill(password);
  await confirmation.press("Enter");
  await expect(page.getByRole("status")).toContainText("recibirás un enlace");
  await expect.poll(() => linksFor(request, email).then((links) => links.length)).toBe(1);
  const [oldLink] = await linksFor(request, email);
  expect(oldLink).toMatch(verificationLink);
  expect(new URL(oldLink).origin).toBe(new URL(page.url()).origin);

  await page.getByRole("link", { name: "Iniciar sesión" }).click();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByRole("alert")).toContainText("Verifica tu correo");
  expect((await page.request.get(sessionPath)).status()).toBe(401);
  await page.getByRole("link", { name: "Solicitar otro enlace" }).click();
  await expect(page.getByRole("heading", { name: "Verificar correo" })).toBeVisible();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByRole("button", { name: "Solicitar otro enlace" }).click();
  await expect(page.getByRole("status")).toContainText("recibirás un enlace");
  await expect.poll(() => linksFor(request, email).then((links) => links.length)).toBe(2);
  const newLink = (await linksFor(request, email)).find((link) => link !== oldLink);
  expect(newLink).toMatch(verificationLink);

  await page.goto("/iniciar-sesion");
  const entry = await page.goto(oldLink);
  expect(entry?.status()).toBe(200);
  await expect(page).toHaveURL(/\/verificar-correo$/u);
  await expect(verification).toBeVisible();
  expect((await page.request.get(sessionPath)).status()).toBe(401);
  await verification.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Correo verificado" })).toBeVisible();

  for (const link of [oldLink, newLink!]) {
    const revisited = await context.newPage();
    await revisited.goto(link);
    await revisited.getByRole("button", { name: "Verificar correo", exact: true }).click();
    await expect(revisited.getByRole("alert")).toContainText("enlace no es válido");
    await expect(revisited.getByRole("button", { name: "Solicitar otro enlace" })).toBeVisible();
    await revisited.close();
  }

  await page.getByRole("link", { name: "Iniciar sesión" }).click();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/tablero$/u);
  await expect(page.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
  const session = await page.request.get(sessionPath);
  expect(session.status()).toBe(204);
  expect(session.headers()["cache-control"]).toBe("no-store");
  expect(await context.cookies()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "movio_session", httpOnly: true, sameSite: "Lax" }),
  ]));
});


const verifiedAccount = async (page: Page, request: APIRequestContext) => {
  const email = `cuenta-${randomUUID()}@example.com`;
  await page.goto("/registro");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByLabel("Confirmar contraseña").fill(password);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect.poll(() => linksFor(request, email).then((links) => links.length)).toBe(1);
  const [link] = await linksFor(request, email);
  expect(link).toMatch(verificationLink);
  await page.goto(link);
  await page.getByRole("button", { name: "Verificar correo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Correo verificado" })).toBeVisible();
  return email;
};

const login = async (page: Page, email: string, currentPassword = password) => {
  await page.goto("/iniciar-sesion");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(currentPassword);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
};

if (process.env.MOVIO_PERFORMANCE === "1") {
  test("mide el tablero con 500 tareas y conserva estado y orden", async ({ baseURL, browser, browserName, page, request }, info) => {
    test.skip(browserName !== "chromium" || !mailpitUrl || !baseURL, "El muestreo usa Chromium y Mailpit.");
    if (!baseURL) {
      throw new Error("Falta la URL base de pruebas.");
    }
    test.setTimeout(900_000);
    const email = await verifiedAccount(page, request);
    await login(page, email);
    await expect(page.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
    const result = await measureBoard(browser, page, baseURL);
    const body = JSON.stringify(result, null, 2);
    await info.attach("rendimiento", { body, contentType: "application/json" });
    console.log(body);
    expect(result.results.flatMap(({ profile, summary }) =>
      summary.filter(({ exceeded }) => exceeded > 0).map(({ operation, maximum }) => ({ profile, operation, maximum }))
    )).toEqual([]);
  });
}

const createTask = async (page: Page, title: string) => {
  await page.getByRole("button", { name: "Nueva tarea" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva tarea" });
  await dialog.getByLabel("Título").fill(title);
  await dialog.getByRole("button", { name: "Guardar tarea" }).click();
  await expect(dialog).toBeHidden();
};

const editTask = async (page: Page, title: string) => {
  await page.getByRole("button", { name: title, exact: true }).click();
  await page.getByRole("button", { name: "Editar tarea" }).click();
  return page.getByRole("dialog", { name: "Editar tarea" });
};

test("reconecta con el borrador abierto y recupera un alta cuya respuesta se perdió", async ({
  context, page, request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de tablero.");
  const email = await verifiedAccount(page, request);
  await login(page, email);
  await createTask(page, "Tarea guardada");

  const tasksPath = "/api/v1/tasks";
  const boardPath = "/api/v1/board";
  const pending = page.locator('[data-column-status="pending"]');
  const keys: (string | undefined)[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().endsWith(tasksPath)) {
      keys.push(sent.headers()["idempotency-key"]);
    }
  });
  await page.getByRole("button", { name: "Nueva tarea" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva tarea" });
  const title = dialog.getByLabel("Título");
  const description = dialog.getByLabel("Descripción (opcional)");
  const save = dialog.getByRole("button", { name: "Guardar tarea" });
  await title.fill("Borrador conservado");
  await description.fill("Descripción conservada");

  await context.setOffline(true);
  await expect(dialog.getByRole("alert")).toContainText("Estás sin conexión");
  await expect(pending.locator("[data-task-title]")).toHaveText(["Tarea guardada"]);
  await expect(save).toBeDisabled();
  await title.press("Enter");
  expect(keys).toHaveLength(0);
  const reconnected = page.waitForResponse((response) => response.url().endsWith(boardPath));
  await context.setOffline(false);
  expect((await reconnected).ok()).toBe(true);
  await expect(save).toBeEnabled();
  await expect(title).toHaveValue("Borrador conservado");
  await expect(description).toHaveValue("Descripción conservada");

  let committedId: string | undefined;
  await page.route(`**${tasksPath}`, async (route) => {
    const committed = await route.fetch();
    expect(committed.status()).toBe(201);
    const result: { id: string } = await committed.json();
    committedId = result.id;
    await route.abort("connectionreset");
  }, { times: 1 });
  await save.click();
  await expect(dialog.getByRole("alert").filter({ hasText: "No pudimos confirmar el guardado" })).toBeVisible();
  await expect(page.getByText("Tarea creada.", { exact: true })).toHaveCount(0);
  await expect(title).toHaveValue("Borrador conservado");
  await expect(description).toHaveValue("Descripción conservada");
  expect(committedId).toBeTruthy();

  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await context.setOffline(false);
  await expect(pending.locator("[data-task-title]")).toHaveText(["Tarea guardada", "Borrador conservado"]);
  expect(keys).toHaveLength(1);
  await expect(page.getByText("Tarea creada.", { exact: true })).toHaveCount(0);
  const replayed = page.waitForResponse((response) => response.url().endsWith(tasksPath));
  await save.click();
  const replayResponse = await replayed;
  expect(replayResponse.status()).toBe(200);
  expect((await replayResponse.json()).id).toBe(committedId);
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Tarea creada.")).toBeVisible();
  await expect(pending.getByText("2 tareas", { exact: true })).toBeVisible();
  await expect(pending.getByRole("button", { name: "Borrador conservado", exact: true })).toHaveCount(1);
});

test("recupera movimientos y ediciones desactualizados desde dos sesiones", async ({
  baseURL, browser, page, request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de tablero.");
  const email = await verifiedAccount(page, request);
  await login(page, email);
  for (const title of ["Tarea inicial", "Referencia", "Tarea a mover"]) {
    await createTask(page, title);
  }

  const anotherDevice = await browser.newContext({ baseURL });
  try {
    const other = await anotherDevice.newPage();
    await login(other, email);
    const firstEdit = await editTask(page, "Tarea inicial");
    const secondEdit = await editTask(other, "Tarea inicial");
    await firstEdit.getByLabel("Título").fill("Primera edición");
    await secondEdit.getByLabel("Título").fill("Última edición");
    await firstEdit.getByRole("button", { name: "Guardar tarea" }).click();
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await secondEdit.getByRole("button", { name: "Guardar tarea" }).click();
    await expect(other.getByText("Cambios guardados.")).toBeVisible();
    const pending = page.getByRole("region", { name: "Pendiente" });
    const pendingTitles = pending.locator("[data-task-title]");
    await page.reload();
    await expect(pendingTitles).toHaveText(["Última edición", "Referencia", "Tarea a mover"]);

    await other.getByRole("combobox", { name: "Estado de Referencia" }).selectOption("completed");
    await expect(other.getByText("Movimiento guardado.")).toBeVisible();
    const conflict = savedMovement(page);
    const up = page.getByRole("button", { name: "Subir Tarea a mover" });
    await up.focus();
    await page.keyboard.press("Enter");
    expect((await conflict).status()).toBe(409);
    await expect(page.getByRole("alert").filter({ hasText: "La posición ya no está disponible" })).toBeVisible();
    await expect(pendingTitles).toHaveText(["Última edición", "Referencia", "Tarea a mover"]);
    await expect(pending.getByText("3 tareas", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Actualizar tablero" }).click();
    await expect(pendingTitles).toHaveText(["Última edición", "Tarea a mover"]);
    await expect(page.getByRole("region", { name: "Finalizada" }).getByRole("button", { name: "Referencia", exact: true })).toBeVisible();
    await up.click();
    await expect(page.getByText("Movimiento guardado.")).toBeVisible();
    await page.reload();
    await expect(pendingTitles).toHaveText(["Tarea a mover", "Última edición"]);

    const stale = await editTask(page, "Última edición");
    await stale.getByLabel("Título").fill("Edición posterior al borrado");
    await other.getByRole("button", { name: "Última edición", exact: true }).click();
    await other.getByRole("button", { name: "Eliminar tarea" }).click();
    await other.getByRole("button", { name: "Confirmar eliminación" }).click();
    await expect(other.getByText("Tarea eliminada.")).toBeVisible();
    const missing = page.waitForResponse((response) => response.request().method() === "PUT");
    await stale.getByRole("button", { name: "Guardar tarea" }).click();
    expect((await missing).status()).toBe(404);
    await expect(stale.getByRole("alert").filter({ hasText: "Esta tarea ya no está disponible" })).toBeVisible();
    await expect(stale.getByLabel("Título")).toHaveValue("Edición posterior al borrado");
    await stale.getByRole("button", { name: "Actualizar tablero" }).click();
    await expect(stale).toBeHidden();
    await expect(page.getByRole("button", { name: "Nueva tarea" })).toBeFocused();
    await expect(pendingTitles).toHaveText(["Tarea a mover"]);
    await expect(pending.getByText("1 tarea", { exact: true })).toBeVisible();
  } finally {
    await anotherDevice.close();
  }
});

test("gestiona tareas privadas, conserva su orden y confirma el borrado", async ({
  page, request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de tablero.");
  const email = await verifiedAccount(page, request);
  await login(page, email);
  await expect(page).toHaveURL(/\/tablero$/u);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Pendiente", "En progreso", "Finalizada",
  ]);
  const pending = page.getByRole("region", { name: "Pendiente" });
  const pendingTitles = pending.locator("[data-task-title]");
  for (const name of ["Pendiente", "En progreso", "Finalizada"]) {
    await expect(page.getByRole("region", { name }).getByText("0 tareas", { exact: true })).toBeVisible();
  }

  const newTask = page.getByRole("button", { name: "Nueva tarea" });
  await newTask.click();
  const create = page.getByRole("dialog", { name: "Nueva tarea" });
  const title = create.getByLabel("Título");
  const description = create.getByLabel("Descripción (opcional)");
  const save = create.getByRole("button", { name: "Guardar tarea" });
  await expect(title).toBeFocused();
  for (const invalidTitle of ["", "   ", "a".repeat(101)]) {
    await title.fill(invalidTitle);
    await save.click();
    await expect(title).toHaveAccessibleDescription(/entre 1 y 100 caracteres/u);
  }
  const duplicateTitle = "a".repeat(100);
  const maxDescription = "b".repeat(1000);
  await title.fill(` ${duplicateTitle} `);
  await description.fill(`${maxDescription}b`);
  await save.click();
  await expect(description).toHaveAccessibleDescription(/hasta 1.000 caracteres/u);
  await description.fill(maxDescription);
  await save.click();
  await expect(create).toBeHidden();
  await expect(pendingTitles).toHaveText([duplicateTitle]);
  await expect(pending.getByText("1 tarea", { exact: true })).toBeVisible();

  await newTask.click();
  await title.fill(duplicateTitle);
  await save.click();
  await expect(create).toBeHidden();
  await expect(pendingTitles).toHaveText([duplicateTitle, duplicateTitle]);
  await pending.getByRole("button", { name: duplicateTitle, exact: true }).first().click();
  await expect(page.getByText(maxDescription)).toBeVisible();
  await page.getByRole("button", { name: "Editar tarea" }).click();
  const edit = page.getByRole("dialog", { name: "Editar tarea" });
  const editTitle = edit.getByLabel("Título");
  await expect(editTitle).toBeFocused();
  await editTitle.fill("Tarea actualizada");
  await edit.getByRole("button", { name: "Guardar tarea" }).click();
  await expect(pendingTitles).toHaveText(["Tarea actualizada", duplicateTitle]);
  await page.reload();
  await expect(pendingTitles).toHaveText(["Tarea actualizada", duplicateTitle]);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);
  const remaining = pending.getByRole("button", { name: duplicateTitle, exact: true });
  await remaining.focus();
  await page.keyboard.press("Enter");
  const remove = page.getByRole("button", { name: "Eliminar tarea" });
  await remove.focus();
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByText(/no se puede deshacer/u)).toBeVisible();
  await expect(confirm.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await confirm.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(page.getByText("Tarea eliminada.")).toBeVisible();
  await expect(newTask).toBeFocused();
  await expect(pendingTitles).toHaveText(["Tarea actualizada"]);
  await expect(pending.getByText("1 tarea", { exact: true })).toBeVisible();
  await page.reload();
  await expect(pendingTitles).toHaveText(["Tarea actualizada"]);
});

const savedMovement = (page: Page) =>
  page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().endsWith("/move")
  );

const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

const movePointer = async (page: Page, start: { x: number; y: number }, x: number, y: number) => {
  // Leave a frame between pointer events so the browser can apply each drag position.
  for (let step = 1; step <= 12; step += 1) {
    await page.mouse.move(start.x + (x - start.x) * step / 12, start.y + (y - start.y) * step / 12);
    await nextFrame(page);
  }
};

const startDrag = async (page: Page, title: string) => {
  const card = page.getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: title, exact: true }) });
  const handle = card.locator("[data-drag-handle]");
  await handle.scrollIntoViewIfNeeded();
  const point = await handle.boundingBox();
  if (!point) {
    throw new Error(`No se encontró el asa de ${title}.`);
  }
  await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
  await page.mouse.down();
  await page.mouse.move(point.x + point.width / 2 + 6, point.y + point.height / 2);
  await expect(card.locator(".opacity-50")).toBeVisible();
  return { x: point.x + point.width / 2 + 6, y: point.y + point.height / 2 };
};

const dropCard = async (page: Page, title: string, target: Locator, offset: number) => {
  const start = await startDrag(page, title);
  const point = await target.boundingBox();
  if (!point) {
    throw new Error("No se encontró el destino del arrastre.");
  }
  await movePointer(page, start, point.x + point.width / 2, point.y + offset);
  await expect(target.locator("xpath=ancestor-or-self::section[1]")).toHaveClass(/\bborder-primary\b/u);
  const saved = savedMovement(page);
  await page.mouse.up();
  expect((await saved).ok()).toBe(true);
  await expect(page.getByText("Movimiento guardado.")).toBeVisible();
};

test("mueve y reordena tarjetas con selector, arrastre y teclado", async ({ browserName, page, request }) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de tablero.");
  const email = await verifiedAccount(page, request);
  await login(page, email);
  const pending = page.getByRole("region", { name: "Pendiente" });
  const progress = page.getByRole("region", { name: "En progreso" });
  const completed = page.getByRole("region", { name: "Finalizada" });
  const titles = (column: Locator) => column.locator("[data-task-title]");
  const chooseStatus = async (title: string, status: string) => {
    const saved = savedMovement(page);
    await page.getByRole("combobox", { name: `Estado de ${title}` }).selectOption(status);
    expect((await saved).ok()).toBe(true);
    await expect(page.getByText("Movimiento guardado.")).toBeVisible();
  };
  const first = "Revisar expediente";
  const second = "Enviar informe";
  const third = "Preparar envío";
  const fourth = "Leer acta";
  const edited = "Enviar informe firmado";

  for (const title of [first, second, third, fourth]) {
    await page.getByRole("button", { name: "Nueva tarea" }).click();
    const dialog = page.getByRole("dialog", { name: "Nueva tarea" });
    await dialog.getByLabel("Título").fill(title);
    await dialog.getByRole("button", { name: "Guardar tarea" }).click();
    await expect(dialog).toBeHidden();
  }

  await chooseStatus(first, "completed");
  await expect(titles(completed)).toHaveText([first]);
  await chooseStatus(first, "pending");
  await expect(titles(pending)).toHaveText([second, third, fourth, first]);
  await chooseStatus(second, "completed");
  await chooseStatus(third, "completed");
  await expect(titles(completed)).toHaveText([second, third]);

  await dropCard(page, fourth, completed.getByRole("listitem").nth(1), 12);
  await expect(titles(completed)).toHaveText([second, fourth, third]);
  await dropCard(page, first, progress, 80);
  await expect(titles(progress)).toHaveText([first]);
  await expect(progress.getByText("1 tarea", { exact: true })).toBeVisible();
  await expect(pending.getByText("0 tareas", { exact: true })).toBeVisible();
  await dropCard(page, third, completed.getByRole("listitem").first(), 12);
  await expect(titles(completed)).toHaveText([third, second, fourth]);
  const lastTask = completed.getByRole("listitem").last();
  const lastBounds = await lastTask.boundingBox();
  if (!lastBounds) {
    throw new Error("No se encontró la última tarea.");
  }
  await dropCard(page, second, lastTask, lastBounds.height - 10);
  await expect(titles(completed)).toHaveText([third, fourth, second]);
  await dropCard(page, second, completed.getByRole("listitem").nth(1), 12);
  await expect(titles(completed)).toHaveText([third, second, fourth]);

  const writes: string[] = [];
  page.on("request", (outgoing) => {
    if (outgoing.url().endsWith("/move")) {
      writes.push(outgoing.url());
    }
  });
  const point = await pending.boundingBox();
  if (!point) {
    throw new Error("No se encontró la columna Pendiente.");
  }
  await movePointer(page, await startDrag(page, fourth), point.x + 40, point.y + 90);
  await expect(pending.getByText("1 tarea", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(pending.getByText("0 tareas", { exact: true })).toBeVisible();
  await movePointer(page, await startDrag(page, fourth), 18, 18);
  await expect(page.locator("[data-column-status].border-primary")).toHaveCount(0);
  await page.mouse.up();
  const samePosition = await lastTask.boundingBox();
  if (!samePosition) {
    throw new Error("No se encontró la tarjeta en su posición original.");
  }
  await movePointer(page, await startDrag(page, fourth), samePosition.x + samePosition.width / 2, samePosition.y + 30);
  await page.mouse.up();
  await expect(titles(completed)).toHaveText([third, second, fourth]);
  const detailTrigger = completed.getByRole("button", { name: fourth, exact: true });
  await detailTrigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(detailTrigger).toBeFocused();
  expect(writes).toHaveLength(0);

  const up = page.getByRole("button", { name: `Subir ${second}` });
  await up.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Movimiento guardado.")).toBeVisible();
  await expect(titles(completed)).toHaveText([second, third, fourth]);
  const open = completed.getByRole("button", { name: second, exact: true });
  await expect(open).toBeFocused();
  const down = page.getByRole("button", { name: `Bajar ${second}` });
  await down.focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Movimiento guardado.")).toBeVisible();
  await expect(titles(completed)).toHaveText([third, second, fourth]);
  await expect(down).toBeFocused();
  await open.click();
  await page.getByRole("button", { name: "Editar tarea" }).click();
  const edit = page.getByRole("dialog", { name: "Editar tarea" });
  await edit.getByLabel("Título").fill(edited);
  await edit.getByRole("button", { name: "Guardar tarea" }).click();
  await expect(edit).toBeHidden();
  await page.getByRole("combobox", { name: `Estado de ${edited}` }).selectOption("completed");
  await expect(titles(completed)).toHaveText([third, edited, fourth]);
  expect(writes).toHaveLength(2);

  await page.reload();
  await expect(titles(completed)).toHaveText([third, edited, fourth]);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await login(page, email);
  await expect(titles(completed)).toHaveText([third, edited, fourth]);
  if (browserName === "chromium") {
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  const movePattern = "**/api/v1/tasks/*/move";
  await page.route(movePattern, async (route) => {
    await route.fulfill({
      status: 409,
      json: { code: "move_reference_unavailable", message: "La posición ya no está disponible." },
    });
  });
  const blocked = page.getByRole("button", { name: `Subir ${edited}` });
  await blocked.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "La posición ya no está disponible." })).toBeVisible();
  await expect(titles(completed)).toHaveText([third, edited, fourth]);
  await expect(blocked).toBeFocused();
  if (browserName === "chromium") {
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page.unroute(movePattern);

  await page.setViewportSize({ width: 390, height: 844 });
  const columns = page.locator("[data-board-columns]");
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);
  for (const column of [pending, progress, completed]) {
    await column.scrollIntoViewIfNeeded();
    await expect(column.getByRole("heading")).toBeInViewport();
  }
  expect(await columns.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await chooseStatus(first, "completed");
  await completed.scrollIntoViewIfNeeded();
  await expect(titles(completed)).toHaveText([third, edited, fourth, first]);
  await expect(completed.getByText("4 tareas", { exact: true })).toBeInViewport();
  if (browserName === "chromium") {
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test.describe("Validación de dispositivos", () => {
  for (const { name, width, height } of [
    { name: "tablet", width: 768, height: 1024 },
    { name: "móvil", width: 390, height: 844 },
  ]) {
    test(`gestiona tareas con entrada táctil en ${name}`, async ({ browser, browserName, baseURL, request }) => {
      test.skip(browserName !== "chromium" || !mailpitUrl, "El perfil táctil usa Chromium y Mailpit.");
      const touch = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: true });
      try {
        const page = await touch.newPage();
        const email = await verifiedAccount(page, request);
        await login(page, email);
        await page.getByRole("button", { name: "Nueva tarea" }).tap();
        const title = page.getByLabel("Título");
        await title.fill("Tarea táctil");
        await page.getByRole("button", { name: "Guardar tarea" }).tap();
        const pending = page.getByRole("region", { name: "Pendiente" });
        await pending.getByRole("button", { name: "Tarea táctil", exact: true }).tap();
        await page.getByRole("button", { name: "Editar tarea" }).tap();
        await title.fill("Tarea táctil editada");
        await page.getByRole("button", { name: "Guardar tarea" }).tap();
        const selector = pending.getByRole("combobox", { name: "Estado de Tarea táctil editada" });
        await selector.selectOption("completed");
        await expect(page.getByText("Movimiento guardado.")).toBeVisible();

        const completed = page.getByRole("region", { name: "Finalizada" });
        const moved = completed.getByRole("button", { name: "Tarea táctil editada", exact: true });
        await moved.tap();
        if (name === "móvil") {
          expect(await page.locator("[data-board-columns]").evaluate(({ scrollLeft }) => scrollLeft)).toBeGreaterThan(0);
        }
        await page.getByRole("button", { name: "Eliminar tarea" }).tap();
        await page.getByRole("button", { name: "Confirmar eliminación" }).tap();
        await expect(page.getByText("Tarea eliminada.")).toBeVisible();
        await page.reload();
        await expect(completed.getByText("0 tareas", { exact: true })).toBeVisible();
      } finally {
        await touch.close();
      }
    });
  }
});

test("comprueba con axe los formularios de cuenta", async ({ browserName, page }) => {
  test.skip(browserName !== "chromium", "La revisión con axe usa Chromium.");
  for (const path of ["/registro", "/iniciar-sesion", "/verificar-correo", "/recuperar-contrasena"]) {
    const response = await page.goto(path);
    expect(response?.ok()).toBe(true);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.getByRole("textbox", { name: "Correo electrónico" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test("cierra solo la sesión actual y al recuperar revoca las dos sesiones abiertas", async ({
  baseURL, browser, page, request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de cuenta.");
  const email = await verifiedAccount(page, request);
  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await login(page, email);
    await expect(page.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
    await login(other, email);
    await expect(other.getByRole("heading", { name: "Tu tablero" })).toBeVisible();

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/iniciar-sesion$/u);
    expect((await page.request.get(sessionPath)).status()).toBe(401);
    expect((await other.request.get(sessionPath)).status()).toBe(204);

    await login(page, email);
    await expect(page.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
    await page.goto("/iniciar-sesion");
    await page.getByRole("link", { name: "Olvidé mi contraseña" }).click();
    await expect(page.getByRole("heading", { name: "Recuperar contraseña" })).toBeVisible();
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByRole("button", { name: "Enviar enlace" }).click();
    await expect(page.getByRole("status")).toContainText("Si corresponde");
    await expect.poll(() => linksFor(request, email, recoveryLink).then((links) => links.filter(Boolean).length)).toBe(1);
    const link = (await linksFor(request, email, recoveryLink)).find(Boolean);
    if (!link) {
      throw new Error("No llegó el enlace de recuperación.");
    }
    await page.goto(link);
    await expect(page).toHaveURL(/\/restablecer-contrasena$/u);
    await page.getByLabel("Contraseña nueva", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirmar contraseña").fill(newPassword);
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(page.getByRole("heading", { name: "Contraseña actualizada" })).toBeVisible();
    expect((await page.request.get(sessionPath)).status()).toBe(401);
    expect((await other.request.get(sessionPath)).status()).toBe(401);
    await other.reload();
    await expect(other).toHaveURL(/\/iniciar-sesion$/u);

    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Restablecer contraseña" })).toBeVisible();
    await page.getByLabel("Contraseña nueva", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirmar contraseña").fill(newPassword);
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(page.getByRole("link", { name: "Solicitar otro enlace" })).toBeVisible();
    await login(page, email);
    await expect(page.getByRole("alert")).toContainText("incorrectos");
    await login(page, email, newPassword);
    await expect(page.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
  } finally {
    await otherContext.close();
  }
});

test("recupera la sesión al reabrir el mismo perfil y vuelve al acceso al recibir 401", async ({
  baseURL, browserName, channel, page, playwright, request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de cuenta.");
  const email = await verifiedAccount(page, request);
  const profile = await mkdtemp(join(tmpdir(), "movio-playwright-"));
  try {
    const browserType = playwright[browserName];
    const initial = await browserType.launchPersistentContext(profile, { baseURL, channel });
    try {
      const tab = await initial.newPage();
      await login(tab, email);
      await expect(tab.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
    } finally {
      await initial.close();
    }
    const reopened = await browserType.launchPersistentContext(profile, { baseURL, channel });
    try {
      const tab = await reopened.newPage();
      await tab.goto("/tablero");
      await expect(tab.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
      expect((await tab.request.get(sessionPath)).status()).toBe(204);
      await tab.route(`**${sessionPath}/activity`, (route) =>
        route.fulfill({
          status: 401,
          json: { code: "session_required", message: "Inicia sesión para continuar." },
        })
      );
      await tab.reload();
      await expect(tab).toHaveURL(/\/iniciar-sesion$/u);
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
});
