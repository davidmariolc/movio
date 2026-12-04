import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";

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
  await expect(pending.getByRole("button")).toHaveText([duplicateTitle]);
  await expect(pending.getByText("1 tarea", { exact: true })).toBeVisible();

  await newTask.click();
  await title.fill(duplicateTitle);
  await save.click();
  await expect(create).toBeHidden();
  await expect(pending.getByRole("button")).toHaveText([duplicateTitle, duplicateTitle]);
  await pending.getByRole("button", { name: duplicateTitle }).first().click();
  await expect(page.getByText(maxDescription)).toBeVisible();
  await page.getByRole("button", { name: "Editar tarea" }).click();
  const edit = page.getByRole("dialog", { name: "Editar tarea" });
  const editTitle = edit.getByLabel("Título");
  await expect(editTitle).toBeFocused();
  await editTitle.fill("Tarea actualizada");
  await edit.getByRole("button", { name: "Guardar tarea" }).click();
  await expect(pending.getByRole("button")).toHaveText(["Tarea actualizada", duplicateTitle]);
  await page.reload();
  await expect(pending.getByRole("button")).toHaveText(["Tarea actualizada", duplicateTitle]);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);
  const remaining = pending.getByRole("button", { name: duplicateTitle });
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
  await expect(pending.getByRole("button")).toHaveText(["Tarea actualizada"]);
  await expect(pending.getByText("1 tarea", { exact: true })).toBeVisible();
  await page.reload();
  await expect(pending.getByRole("button")).toHaveText(["Tarea actualizada"]);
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
  baseURL, channel, page, playwright, request,
}) => {
  test.skip(!mailpitUrl, "Define MOVIO_MAILPIT_URL para incluir el flujo de cuenta.");
  const email = await verifiedAccount(page, request);
  const profile = await mkdtemp(join(tmpdir(), "movio-playwright-"));
  try {
    const initial = await playwright.chromium.launchPersistentContext(profile, { baseURL, channel });
    try {
      const tab = await initial.newPage();
      await login(tab, email);
      await expect(tab.getByRole("heading", { name: "Tu tablero" })).toBeVisible();
    } finally {
      await initial.close();
    }
    const reopened = await playwright.chromium.launchPersistentContext(profile, { baseURL, channel });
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
