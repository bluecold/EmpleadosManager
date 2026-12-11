import { Wallet } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  await searchParams; // (setup se resuelve por env, no por query)
  const configured = isSupabaseConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Wallet className="size-5" />
          </div>
          <CardTitle>Gestión de Sueldos</CardTitle>
          <CardDescription>
            Liquidación interna · Comercio PyME (Argentina)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm configured={configured} />
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Acceso restringido al personal autorizado.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
