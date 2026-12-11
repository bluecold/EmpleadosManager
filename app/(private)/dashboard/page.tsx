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
            Resumen operativo y estado de la última liquidación interna.
          </p>
        </div>
        <div className="flex gap-2">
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
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {dbError}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group rounded-lg border bg-card p-4 shadow-sm transition-colors hover:border-foreground/25 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Icon className="size-4 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden="true" />
                {item.title}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
            </Link>
          );
        })}
      </div>

      {payroll && cash ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Último período</p>
                <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                  {periodLabel(payroll.periodMonth, payroll.periodYear)}
                  {payroll.status === "closed" ? (
                    <Badge variant="success">
                      <Lock className="mr-1 size-3" aria-hidden="true" /> Cerrada
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <PenLine className="mr-1 size-3" aria-hidden="true" /> Borrador
                    </Badge>
                  )}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {payroll.items.length} empleados
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Neto a pagar</p>
                <p className="text-lg font-bold tabular-nums">{formatARS(cash.netTotal)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Pagado</p>
                <p className="text-lg font-bold text-emerald-700 tabular-nums">
                  {formatARS(cash.paidTotal)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  efectivo {formatARS(cash.paidCash)} · transf. {formatARS(cash.paidTransfer)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Pendiente</p>
                <p className="text-lg font-bold text-red-700 tabular-nums">
                  {formatARS(cash.pendingTotal)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  efectivo {formatARS(cash.pendingCashExpected)} · transf.{" "}
                  {formatARS(cash.pendingTransferExpected)}
                  {Number(cash.pendingMixed) > 0 && ` · mixto ${formatARS(cash.pendingMixed)}`}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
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
            <CardContent>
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
                      <TableCell className="tabular-nums">{b.employeeCount}</TableCell>
                      <TableCell className="text-right font-bold tabular-nums">
                        {formatARS(b.netTotal)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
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
