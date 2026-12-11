import {
  Banknote,
  Calculator,
  FileSpreadsheet,
  FileText,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";

import { PageMessages } from "@/components/page-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth-guard";
import { periodLabel, todayDbDate } from "@/lib/dates";
import { MONTH_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { formatARS } from "@/lib/money";
import {
  extractPendingPayments,
  getLatestPayrollWithItems,
  getPayrollItemsByPeriod,
  listMonthlyComparison,
  summarizeBranchCosts,
  summarizeCash,
} from "@/lib/services/reports.service";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string; saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { month: monthParam, year: yearParam, saved, error } = await searchParams;
  const today = todayDbDate();
  const hasExplicitPeriod =
    Boolean(monthParam && /^\d{1,2}$/.test(monthParam)) &&
    Boolean(yearParam && /^\d{4}$/.test(yearParam));

  // Paraleliza la carga del período seleccionado y la serie histórica comparativa.
  let month: number;
  let year: number;
  let payroll: Awaited<ReturnType<typeof getPayrollItemsByPeriod>>;
  let comparison: Awaited<ReturnType<typeof listMonthlyComparison>>;

  if (hasExplicitPeriod) {
    month = Math.min(12, Math.max(1, Number(monthParam)));
    year = Number(yearParam);
    [payroll, comparison] = await Promise.all([
      getPayrollItemsByPeriod(month, year),
      listMonthlyComparison(12),
    ]);
  } else {
    [payroll, comparison] = await Promise.all([
      getLatestPayrollWithItems(),
      listMonthlyComparison(12),
    ]);
    month =
      monthParam && /^\d{1,2}$/.test(monthParam)
        ? Math.min(12, Math.max(1, Number(monthParam)))
        : (payroll?.periodMonth ?? today.getUTCMonth() + 1);
    year =
      yearParam && /^\d{4}$/.test(yearParam)
        ? Number(yearParam)
        : (payroll?.periodYear ?? today.getUTCFullYear());
    if (payroll && (payroll.periodMonth !== month || payroll.periodYear !== year)) {
      payroll = await getPayrollItemsByPeriod(month, year);
    }
  }

  const maxNetComparison = comparison.months.reduce(
    (max, m) => Math.max(max, Number(m.netTotal)),
    0,
  );

  const branchCosts = payroll ? summarizeBranchCosts(payroll.items) : [];
  const cash = payroll ? summarizeCash(payroll.items) : null;
  const pending = payroll ? extractPendingPayments(payroll.items) : [];

  const periodQuery = `month=${month}&year=${year}`;
  const years = [year - 1, year, year + 1];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
          <p className="text-sm text-muted-foreground">
            Costo laboral por sucursal y caja del período: efectivo vs. transferencia.
          </p>
        </div>
        {payroll && (
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <a href={`/api/reports/export?${periodQuery}&format=csv`}>
                <FileText className="size-4" /> CSV
              </a>
            </Button>
            <Button asChild>
              <a href={`/api/reports/export?${periodQuery}&format=xlsx`}>
                <FileSpreadsheet className="size-4" /> Excel
              </a>
            </Button>
          </div>
        )}
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-6">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="month">Mes</Label>
              <Select id="month" name="month" defaultValue={String(month)} className="w-36">
                {MONTH_LABELS.map((label, i) => (
                  <option key={label} value={i + 1}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="year">Año</Label>
              <Select id="year" name="year" defaultValue={String(year)} className="w-24">
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">
              <Calculator className="size-4" /> Ver reporte
            </Button>
          </form>
          <span className="text-sm font-medium">
            Período: {periodLabel(month, year)}
            {payroll && (payroll.status === "closed" ? " · cerrada" : " · borrador")}
          </span>
        </CardContent>
      </Card>

      {!payroll ? (
        <Card>
          <CardContent className="space-y-3 pt-6 text-sm">
            <p>No hay liquidación para este período.</p>
            <Button asChild>
              <Link href="/payroll">Generar la pre-liquidación</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Neto del período</p>
                <p className="text-lg font-bold tabular-nums">{formatARS(cash!.netTotal)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{payroll.items.length} empleados</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Banknote className="size-3.5" aria-hidden="true" /> Pagado en efectivo
                </p>
                <p className="text-lg font-bold tabular-nums">{formatARS(cash!.paidCash)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  falta {formatARS(cash!.pendingCashExpected)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Pagado por transferencia</p>
                <p className="text-lg font-bold tabular-nums">{formatARS(cash!.paidTransfer)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  falta {formatARS(cash!.pendingTransferExpected)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-xs text-muted-foreground">Pendiente total</p>
                <p
                  className={cn(
                    "text-lg font-bold tabular-nums",
                    Number(cash!.pendingTotal) > 0 ? "text-red-700" : "text-emerald-700",
                  )}
                >
                  {formatARS(cash!.pendingTotal)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  de los cuales mixtos {formatARS(cash!.pendingMixed)}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Costo laboral por sucursal</CardTitle>
              <CardDescription>
                Según la sucursal de cada ítem al liquidar (incluye ajustes manuales en el neto).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sucursal</TableHead>
                    <TableHead>Empl.</TableHead>
                    <TableHead className="text-right">Haberes</TableHead>
                    <TableHead className="text-right">Descuentos</TableHead>
                    <TableHead className="text-right">Ajuste manual</TableHead>
                    <TableHead className="text-right">Neto</TableHead>
                    <TableHead className="text-right">Pagado</TableHead>
                    <TableHead className="text-right">Pendiente</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branchCosts.map((b) => (
                    <TableRow key={b.branchName}>
                      <TableCell className="font-medium">{b.branchName}</TableCell>
                      <TableCell className="tabular-nums">{b.employeeCount}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatARS(b.haberes)}</TableCell>
                      <TableCell className="text-right text-red-700 tabular-nums">− {formatARS(b.descuentos)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatARS(b.manualAdjustment)}</TableCell>
                      <TableCell className="text-right font-bold tabular-nums">{formatARS(b.netTotal)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatARS(b.paid)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatARS(b.pending)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pendientes de cobro ({pending.length})</CardTitle>
              <CardDescription>
                Alias/CBU a mano para copiar con un clic antes de transferir.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {pending.length === 0 ? (
                <p className="text-sm text-emerald-700">
                  Nada pendiente: todo el período está pagado.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Empleado</TableHead>
                      <TableHead>Sucursal</TableHead>
                      <TableHead>Alias / CBU</TableHead>
                      <TableHead>Preferencia</TableHead>
                      <TableHead className="text-right">Neto</TableHead>
                      <TableHead className="text-right">Resta</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pending.map((p) => (
                      <TableRow key={p.itemId}>
                        <TableCell>
                          <Link href={`/payroll/${payroll.id}`} className="font-medium hover:underline">
                            {p.fullName}
                          </Link>
                          <p className="text-xs text-muted-foreground tabular-nums">DNI {p.dni}</p>
                        </TableCell>
                        <TableCell>{p.branchName}</TableCell>
                        <TableCell>
                          {p.paymentAlias ? (
                            <span className="inline-flex items-center gap-1">
                              <code className="select-all rounded bg-muted px-1.5 py-0.5 text-xs">
                                {p.paymentAlias}
                              </code>
                              <CopyButton
                                text={p.paymentAlias}
                                label={`Copiar alias de ${p.fullName}`}
                              />
                            </span>
                          ) : (
                            <Badge variant="warning">Sin alias cargado</Badge>
                          )}
                        </TableCell>
                        <TableCell>{PAYMENT_METHOD_LABELS[p.preferredPaymentMethod]}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatARS(p.netTotal)}</TableCell>
                        <TableCell className="text-right font-bold tabular-nums">{formatARS(p.remaining)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {comparison.months.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4" aria-hidden="true" /> Evolución histórica comparativa (últimos {comparison.months.length} períodos)
            </CardTitle>
            <CardDescription>
              Comparación mes a mes del costo salarial neto, variación porcentual, ausentismo y
              desglose por sucursal.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              {comparison.months.map((m) => {
                const netNum = Number(m.netTotal);
                const pct =
                  maxNetComparison > 0
                    ? Math.max(4, Math.round((netNum / maxNetComparison) * 100))
                    : 0;
                const isSelected = m.periodMonth === month && m.periodYear === year;
                return (
                  <div key={m.payrollId} className="grid items-center gap-2 text-xs sm:grid-cols-[140px_1fr_140px]">
                    <Link
                      href={`/reports?month=${m.periodMonth}&year=${m.periodYear}`}
                      className={cn(
                        "truncate hover:underline",
                        isSelected ? "font-bold text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {periodLabel(m.periodMonth, m.periodYear)}
                    </Link>
                    <div className="h-4 w-full overflow-hidden rounded bg-muted">
                      <div
                        className={cn(
                          "h-full rounded transition-all",
                          isSelected ? "bg-primary" : "bg-primary/50",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1.5 tabular-nums">
                      <span className="font-medium">{formatARS(m.netTotal)}</span>
                      {m.deltaNetPercent != null && (
                        <span
                          className={cn(
                            "text-[11px]",
                            m.deltaNetPercent > 0
                              ? "text-amber-700"
                              : m.deltaNetPercent < 0
                                ? "text-emerald-700"
                                : "text-muted-foreground",
                          )}
                        >
                          {m.deltaNetPercent > 0 ? `+${m.deltaNetPercent}%` : `${m.deltaNetPercent}%`}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Período</TableHead>
                  <TableHead>Empl.</TableHead>
                  <TableHead className="text-right">Haberes</TableHead>
                  <TableHead className="text-right">Descuentos</TableHead>
                  <TableHead className="text-right">Neto</TableHead>
                  <TableHead className="text-right">Var. %</TableHead>
                  <TableHead className="text-right">Faltas / Tardes</TableHead>
                  {comparison.branchNames.map((bName) => (
                    <TableHead key={bName} className="text-right">
                      {bName}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparison.months.map((m) => (
                  <TableRow key={m.payrollId}>
                    <TableCell className="whitespace-nowrap font-medium">
                      <Link
                        href={`/reports?month=${m.periodMonth}&year=${m.periodYear}`}
                        className="hover:underline"
                      >
                        {periodLabel(m.periodMonth, m.periodYear)}
                      </Link>
                      {m.status === "draft" && (
                        <Badge variant="warning" className="ml-1.5">
                          Borrador
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">{m.employeeCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatARS(m.haberes)}</TableCell>
                    <TableCell className="text-right text-red-700 tabular-nums">
                      − {formatARS(m.descuentos)}
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">
                      {formatARS(m.netTotal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {m.deltaNetPercent == null
                        ? "—"
                        : m.deltaNetPercent > 0
                          ? `+${m.deltaNetPercent}%`
                          : `${m.deltaNetPercent}%`}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {m.unjustifiedAbsences} / {m.lateArrivals}
                    </TableCell>
                    {comparison.branchNames.map((bName) => (
                      <TableCell key={bName} className="text-right tabular-nums">
                        {m.byBranch[bName] ? formatARS(m.byBranch[bName]) : "—"}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
