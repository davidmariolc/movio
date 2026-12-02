import { expect, test } from "@playwright/test";

test("sirve la página y sus recursos desde el mismo origen", async ({ page }) => {
  const assets: { kind: string; ok: boolean; origin: string }[] = [];
  page.on("response", (response) => {
    const kind = response.request().resourceType();
    if (kind === "script" || kind === "stylesheet") {
      assets.push({ kind, ok: response.ok(), origin: new URL(response.url()).origin });
    }
  });

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Movio" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  const origin = new URL(page.url()).origin;
  expect(assets.map(({ kind }) => kind)).toEqual(expect.arrayContaining(["script", "stylesheet"]));
  expect(assets.every((asset) => asset.ok && asset.origin === origin)).toBe(true);
});

test("sirve la comprobación HTTP de la API", async ({ request }) => {
  const response = await request.get("/api/v1/health");

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/json");
  expect(await response.json()).toEqual({ status: "ok" });
});

test("devuelve un error JSON para una ruta API desconocida", async ({ request }) => {
  const response = await request.get("/api/v1/no-existe");

  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toContain("application/json");
});
