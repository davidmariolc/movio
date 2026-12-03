import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";

import { HomePage } from "./home-page";

afterEach(cleanup);

test("muestra el encabezado de Movio", () => {
  render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>
  );

  expect(screen.getByRole("heading", { level: 1, name: "Movio" })).toBeTruthy();
});
