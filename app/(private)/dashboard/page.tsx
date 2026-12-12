import {
  ArrowRight,
  CalendarRange,
  Coins,
  FileText,
  Lock,
  PenLine,
  ReceiptText,
  TriangleAlert,
  Users,
} from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { KpiCard } from "@/components/ui/kpi-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth-guard";
import { periodLabel } from "@/lib/dates";
import { formatARS } from "@/lib/money";
import {
  getLatestPayrollWithItems,
  summarizeBranchCosts,
  summarizeCash,
} from "@/lib/services/reports.service";

export const dynamic = "force-dynamic";

const QUICK_LINKS = [
  {
    href: "/attendance",
    title: "Asistencia semanal",
    description: "Grilla Lun–Dom y carga rápida por sucursal",
    icon: CalendarRange,
  },
  {
    href: "/advances",
    title: "Adelantos y bonos",
    description: "Registrar vales, premios y conceptos del mes",
    icon: Coins,
  },
  {
    href: "/payroll",
    title: "Liquidaciones",
    description: "Generar pre-liquidación, cerrar y registrar pagos",
    icon: ReceiptText,
  },
  {
    href: "/employees",
    title: "Legajos",
    description: "Altas, aumentos de sueldo, alias y bajas",
    icon: Users,
  },
] as const;

export default async function DashboardPage() {
  await requireAdminPage();
  let payroll: Awaited<ReturnType<typeof getLatestPayrollWithItems>> = null;
  let dbError: string | null = null;
  try {
    payroll = await getLatestPayrollWithItems();
  } catch {
    dbError =
      "No se pudo conectar con la base de datos. Verificá DATABASE_URL en las variables de entorno.";
  }

  const cash = payroll ? summarizeCash(payroll.items) : null;
  const branchCosts = payroll ? summarizeBranchCosts(payroll.items) : [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Resumen operativo y estado de tesorería de la última liquidación.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {payroll && (
            <Button asChild>
              <Link href={`/payroll/${payroll.id}`}>
                Ver liquidación <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href="/reports">
              <FileText className="size-4" aria-hidden="true" /> Reportes
            </Link>
          </Button>
        </div>
      </div>

      {dbError && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {dbError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-start gap-3 rounded-xl border border-border/90 bg-card p-4 shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{item.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            </Link>
          );
        })}
      </div>

      {payroll && cash ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Último período"
              accent="slate"
              mono={false}
              value={
                <span className="flex flex-wrap items-center gap-2 text-lg sm:text-xl">
                  <span>{periodLabel(payroll.periodMonth, payroll.periodYear)}</span>
                  {payroll.status === "closed" ? (
                    <Badge variant="success">
                      <Lock className="size-3" aria-hidden="true" /> Cerrada
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <PenLine className="size-3" aria-hidden="true" /> Borrador
                    </Badge>
                  )}
                </span>
              }
              hint={`${payroll.items.length} empleados liquidados`}
            />

            <KpiCard
              label="Neto a pagar"
              accent="jade"
              value={formatARS(cash.netTotal)}
              hint="Total liquidado del período"
            />

            <KpiCard
              label="Pagado"
              accent="emerald"
              valueTone="emerald"
              value={formatARS(cash.paidTotal)}
              hint={
                <span className="font-mono">
                  ef. {formatARS(cash.paidCash)} · tr. {formatARS(cash.paidTransfer)}
                </span>
              }
            />

            <KpiCard
              label="Pendiente de pago"
              accent={Number(cash.pendingTotal) > 0 ? "crimson" : "emerald"}
              valueTone={Number(cash.pendingTotal) > 0 ? "crimson" : "emerald"}
              value={formatARS(cash.pendingTotal)}
              hint={
                <span className="font-mono">
                  ef. {formatARS(cash.pendingCashExpected)} · tr.{" "}
                  {formatARS(cash.pendingTransferExpected)}
                  {Number(cash.pendingMixed) > 0 && ` · mix ${formatARS(cash.pendingMixed)}`}
                </span>
              }
            />
          </div>

          <Card className="overflow-hidden">
            <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-border/70 pb-4">
              <div>
                <CardTitle className="text-base">Costo laboral por sucursal</CardTitle>
                <CardDescription>
                  {periodLabel(payroll.periodMonth, payroll.periodYear)}
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/reports">Ver reportes</Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sucursal</TableHead>
                    <TableHead>Empleados</TableHead>
                    <TableHead className="text-right">Neto</TableHead>
                    <TableHead className="text-right">Pendiente</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branchCosts.map((b) => (
                    <TableRow key={b.branchName}>
                      <TableCell className="font-medium">{b.branchName}</TableCell>
                      <TableCell className="font-mono">{b.employeeCount}</TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatARS(b.netTotal)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono ${
                          Number(b.pending) > 0
                            ? "font-medium text-red-700"
                            : "text-muted-foreground"
                        }`}
                      >
                        {formatARS(b.pending)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      ) : (
        !dbError && (
          <Card>
            <CardContent className="space-y-3 pt-6 text-sm">
              <p>Todavía no hay liquidaciones generadas.</p>
              <Button asChild>
                <Link href="/payroll">Generar la primera pre-liquidación</Link>
              </Button>
            </CardContent>
          </Card>
        )
      )}
    </div>
  );
}
