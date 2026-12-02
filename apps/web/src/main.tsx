import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { HomePage } from "./features/home/home-page";

import "./styles.css";

const container = document.querySelector("#root");

if (!container) {
  throw new Error("No se encontró el contenedor de Movio.");
}

createRoot(container).render(
  <StrictMode>
    <HomePage />
  </StrictMode>
);
