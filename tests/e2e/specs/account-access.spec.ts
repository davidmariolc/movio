import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, test } from "@playwright/test";

const mailpitUrl = process.env.MOVIO_MAILPIT_URL;
const password = "Contraseña sintética para Movio 🔐";

interface CapturedMessage {
  ID: string;
  To: { Address: string }[];
}

const verificationLink = /https?:\/\/[^\s]+\/verificar-correo#token=[\w-]{43}/u;

const linksFor = async (request: APIRequestContext, email: string) => {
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
      return content.Text.match(verificationLink)?.[0] ?? "";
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
  await page.keyboard.press("Tab");
  await expect(passwordField).toBeFocused();
  await passwordField.fill(password);
  await page.keyboard.press("Tab");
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
