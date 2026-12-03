import { Link } from "react-router";

import { Button } from "@/components/ui/button";

export const HomePage = () => (
  <main className="grid min-h-dvh place-items-center bg-stone-50 px-6 text-stone-950">
    <div className="space-y-6 text-center">
      <h1 className="text-5xl font-semibold tracking-tight">Movio</h1>
      <nav
        aria-label="Cuenta"
        className="flex items-center justify-center gap-4 text-sm font-semibold"
      >
        <Button asChild size="sm">
          <Link to="/registro">Crear cuenta</Link>
        </Button>
        <Link className="underline underline-offset-4" to="/iniciar-sesion">
          Iniciar sesión
        </Link>
      </nav>
    </div>
  </main>
);
