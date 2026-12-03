import { Route, Routes } from "react-router";

import {
  LoginPage,
  RecoveryPage,
  RegistrationPage,
  ResetPasswordPage,
} from "./features/auth/account-forms";
import { PrivateEntry } from "./features/auth/private-entry";
import { VerificationPage } from "./features/auth/verification-page";
import { HomePage } from "./features/home/home-page";

export const AppRoutes = () => (
  <Routes>
    <Route element={<HomePage />} path="/" />
    <Route element={<RegistrationPage />} path="/registro" />
    <Route element={<LoginPage />} path="/iniciar-sesion" />
    <Route element={<VerificationPage />} path="/verificar-correo" />
    <Route element={<RecoveryPage />} path="/recuperar-contrasena" />
    <Route element={<ResetPasswordPage />} path="/restablecer-contrasena" />
    <Route element={<PrivateEntry />} path="/tablero" />
    <Route
      element={
        <main className="p-8">
          <h1>Página no encontrada</h1>
        </main>
      }
      path="*"
    />
  </Routes>
);
