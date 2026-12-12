import { CalendarCheck2, FileSpreadsheet, ShieldCheck } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "./login-form";

const HIGHLIGHTS = [
  {
    icon: CalendarCheck2,
    title: "Asistencia, turnos y feriados",
    text: "Grilla semanal por sucursal con horas extras, recargos y adjuntos respaldatorios.",
  },
  {
    icon: FileSpreadsheet,
    title: "Liquidación mensual y SAC",
    text: "Cierre auditable con recibos en PDF, exportación Excel/CSV y control de pagos parciales.",
  },
  {
    icon: ShieldCheck,
    title: "Accesos por rol y sucursal",
    text: "Perfiles diferenciados para administración general y encargados operativos.",
  },
] as const;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  await searchParams;
  const configured = isSupabaseConfigured();

  return (
    <main className="grid min-h-screen bg-sidebar lg:grid-cols-12">
      {/* Columna editorial (escritorio) */}
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-sidebar-border p-10 text-sidebar-foreground lg:col-span-7 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-[#0d6e5b]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 size-80 rounded-full bg-emerald-500/10 blur-3xl"
        />

        <div className="relative flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 items-center justify-center rounded-xl bg-primary font-mono text-sm font-bold text-primary-foreground shadow-sm ring-1 ring-emerald-400/30"
          >
            EM
          </span>
          <div>
            <p className="text-base font-semibold tracking-tight text-white">
              EmpleadosManager
            </p>
            <p className="text-xs text-sidebar-muted">
              Tesorería, asistencia y legajos · PyME Argentina
            </p>
          </div>
        </div>

        <div className="relative max-w-xl space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-[#0d6e5b]/20 px-3 py-1 text-xs font-medium text-emerald-300">
              <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Gestión operativa de personal
            </span>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white xl:text-4xl">
              Control claro de asistencia, novedades y liquidación mensual.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Centralizá los partes diarios de cada sucursal, los adelantos, las
              vacaciones y los recibos internos de sueldo en un único panel auditable.
            </p>
          </div>

          <div className="grid gap-3 pt-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
                >
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#0d6e5b]/25 text-emerald-300 ring-1 ring-emerald-400/20"
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-white">{item.title}</p>
                    <p className="text-xs leading-relaxed text-sidebar-muted">
                      {item.text}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative text-xs text-sidebar-muted">
          EmpleadosManager · Plataforma interna de administración de personal
        </p>
      </section>

      {/* Columna de acceso */}
      <section className="flex flex-col items-center justify-center bg-background p-5 sm:p-8 lg:col-span-5">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-xl bg-primary font-mono text-sm font-bold text-primary-foreground shadow-xs"
            >
              EM
            </span>
            <div>
              <p className="text-base font-semibold tracking-tight text-foreground">
                EmpleadosManager
              </p>
              <p className="text-xs text-muted-foreground">
                Tesorería y gestión de personal
              </p>
            </div>
          </div>

          <Card className="border-border/90 shadow-sm">
            <CardHeader className="space-y-1.5">
              <CardTitle className="text-xl tracking-tight">Iniciar sesión</CardTitle>
              <CardDescription>
                Ingresá con tus credenciales para acceder al panel.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LoginForm configured={configured} />
              <p className="mt-4 text-center text-xs text-muted-foreground">
                Acceso restringido al personal autorizado.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  );
}
