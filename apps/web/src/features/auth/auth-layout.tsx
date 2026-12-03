import type { ReactNode } from "react";
import { Link } from "react-router";

import { Alert } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const AuthLayout = ({
  title,
  children,
  description,
}: {
  title: string;
  children: ReactNode;
  description?: string;
}) => (
  <main className="grid min-h-dvh place-items-center bg-stone-100 px-5 py-12 text-stone-950">
    <section aria-labelledby="auth-title" className="w-full max-w-md">
      <Card>
        <CardHeader>
          <Link
            className="text-sm font-semibold tracking-tight text-primary"
            to="/"
          >
            Movio
          </Link>
          <CardTitle asChild className="mt-5">
            <h1 id="auth-title">{title}</h1>
          </CardTitle>
          {description ? (
            <CardDescription className="mt-3">{description}</CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="mt-7">{children}</CardContent>
      </Card>
    </section>
  </main>
);

export const AuthErrorMessage = ({ message }: { message: string }) => (
  <Alert variant="inline">{message}</Alert>
);

export const authLinkClass =
  "self-start font-semibold text-primary underline decoration-emerald-700 underline-offset-2";
