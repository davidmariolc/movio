import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { HomePage } from "./home-page";

afterEach(cleanup);

test("muestra el encabezado de Movio", () => {
  render(<HomePage />);

  expect(screen.getByRole("heading", { level: 1, name: "Movio" })).toBeTruthy();
});
