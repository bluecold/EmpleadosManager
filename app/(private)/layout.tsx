import { ShieldAlert } from "lucide-react";

import { AppSidebar, MobileNav } from "@/components/layout/app-sidebar";
import { LogoutButton } from "@/components/layout/logout-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccessContext } from "@/lib/auth-guard";

export default async function PrivateLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await getAccessContext();

  if (ctx && !ctx.active) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <ShieldAlert className="size-5" aria-hidden="true" /> Cuenta desactivada
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Tu cuenta ({ctx.email}) se encuentra desactivada. Consultá con el
              administrador del sistema para restaurar el acceso.
            </p>
            <LogoutButton />
          </CardContent>
        </Card>
      </main>
    );
  }

  const role = ctx?.role ?? "admin";
  const branchName = ctx?.branchName ?? null;

  return (
    <div className="flex min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Saltar al contenido
      </a>
      <AppSidebar userEmail={ctx?.email} role={role} branchName={branchName} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav role={role} userEmail={ctx?.email} branchName={branchName} />
        <main
          id="main-content"
          className="flex-1 bg-background px-4 py-5 md:px-7 md:py-6"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
