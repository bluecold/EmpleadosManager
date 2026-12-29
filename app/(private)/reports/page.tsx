import {
  Banknote,
  Calculator,
  FileSpreadsheet,
  FileText,
  Lock,
  PenLine,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";

import { PageMessages } from "@/components/page-messages";
import { LaborCostCard } from "@/components/reports/labor-cost-card";
import { LiabilitiesView } from "@/components/reports/liabilities-view";
import { ReportTabs } from "@/components/reports/report-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { EmployeeAvatar } from "@/components/ui/employee-avatar";
import { KpiCard } from "@/components/ui/kpi-card";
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
import { getLaborCostReport } from "@/lib/services/labor-cost.service";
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
  searchParams: Promise<{
    tab?: string;
    month?: string;
    year?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  await requireAdminPage();
  const { tab, month: monthParam, year: yearParam, saved, error } = await searchParams;

  if (tab === "liabilities") {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reportes y tesorería</h1>
          <p className="text-sm text-muted-foreground">
            Lo que se le debe hoy al personal y el próximo aguinaldo.
          </p>
        </div>
        <ReportTabs current="liabilities" />
        <LiabilitiesView />
      </div>
    );
  }

  const today = todayDbDate();
  const hasExplicitPeriod =
    Boolean(monthParam && /^\d{1,2}$/.test(monthParam)) &&
    Boolean(yearParam && /^\d{4}$/.test(yearParam));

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

  const laborCost = payroll ? await getLaborCostReport(month, year) : null;
  const branchCosts = payroll ? summarizeBranchCosts(payroll.items) : [];
  const cash = payroll ? summarizeCash(payroll.items) : null;
  const pending = payroll ? extractPendingPayments(payroll.items) : [];

  const periodQuery = `month=${month}&year=${year}`;
  const years = [year - 1, year, year + 1];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reportes y tesorería</h1>
          <p className="text-sm text-muted-foreground">
            Costo laboral por sucursal, distribución de caja y evolución histórica.
          </p>
        </div>
        {payroll && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href={`/api/reports/export?${periodQuery}&format=csv`}>
                <FileText className="size-4" aria-hidden="true" /> CSV
              </a>
            </Button>
            <Button asChild>
              <a href={`/api/reports/export?${periodQuery}&format=xlsx`}>
                <FileSpreadsheet className="size-4" aria-hidden="true" /> Exportar Excel
              </a>
            </Button>
          </div>
        )}
      </div>

      <PageMessages saved={saved} error={error} />

      <ReportTabs current="treasury" />

      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-3 pt-5">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="month" className="text-xs text-muted-foreground">
                Mes
              </Label>
              <Select
                id="month"
                name="month"
                defaultValue={String(month)}
                className="w-36"
              >
                {MONTH_LABELS.map((label, i) => (
                  <option key={label} value={i + 1}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="year" className="text-xs text-muted-foreground">
                Año
              </Label>
              <Select
                id="year"
                name="year"
                defaultValue={String(year)}
                className="w-24"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">
              <Calculator className="size-4" aria-hidden="true" /> Consultar
            </Button>
          </form>
          <div className="flex items-center gap-2 text-sm font-medium">
            <span>{periodLabel(month, year)}</span>
            {payroll &&
              (payroll.status === "closed" ? (
                <Badge variant="success">
                  <Lock className="size-3" aria-hidden="true" /> Cerrada
                </Badge>
              ) : (
                <Badge variant="warning">
                  <PenLine className="size-3" aria-hidden="true" /> Borrador
                </Badge>
              ))}
          </div>
        </CardContent>
      </Card>

      {!payroll ? (
        <Card>
          <CardContent className="space-y-3 pt-6 text-sm">
            <p>No hay liquidación generada para {periodLabel(month, year)}.</p>
            <Button asChild>
              <Link href="/payroll">Generar pre-liquidación</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Neto del período"
              accent="jade"
              value={formatARS(cash!.netTotal)}
              hint={`${payroll.items.length} empleados liquidados`}
            />
            <KpiCard
              label="Pagado en efectivo"
              accent="emerald"
              icon={<Banknote />}
              value={formatARS(cash!.paidCash)}
              hint={
                <span className="font-mono">
                  resta {formatARS(cash!.pendingCashExpected)}
                </span>
              }
            />
            <KpiCard
              label="Pagado por transferencia"
              accent="emerald"
              value={formatARS(cash!.paidTransfer)}
              hint={
                <span className="font-mono">
                  resta {formatARS(cash!.pendingTransferExpected)}
                </span>
              }
            />
            <KpiCard
              label="Pendiente total"
              accent={Number(cash!.pendingTotal) > 0 ? "crimson" : "emerald"}
              valueTone={Number(cash!.pendingTotal) > 0 ? "crimson" : "emerald"}
              value={formatARS(cash!.pendingTotal)}
              hint={
                <span className="font-mono">
                  mixtos {formatARS(cash!.pendingMixed)}
                </span>
              }
            />
          </div>

          {laborCost && <LaborCostCard report={laborCost} month={month} year={year} />}

          <Card className="overflow-hidden">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-base">Liquidación por sucursal</CardTitle>
              <CardDescription>
                Según la sucursal de cada ítem al liquidar (incluye ajustes manuales en el neto).
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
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
                      <TableCell className="font-mono">{b.employeeCount}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatARS(b.haberes)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-red-700">
                        − {formatARS(b.descuentos)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {formatARS(b.manualAdjustment)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatARS(b.netTotal)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-emerald-700">
                        {formatARS(b.paid)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-mono",
                          Number(b.pending) > 0
                            ? "font-medium text-red-700"
                            : "text-muted-foreground",
                        )}
                      >
                        {formatARS(b.pending)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-base">
                Pendientes de cobro ({pending.length})
              </CardTitle>
              <CardDescription>
                Alias/CBU a mano para copiar con un clic antes de transferir.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {pending.length === 0 ? (
                <p className="p-6 text-sm font-medium text-emerald-700">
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
                          <div className="flex items-center gap-2.5">
                            <EmployeeAvatar name={p.fullName} size="sm" />
                            <div>
                              <Link
                                href={`/payroll/${payroll.id}`}
                                className="font-medium hover:text-primary hover:underline"
                              >
                                {p.fullName}
                              </Link>
                              <p className="font-mono text-xs text-muted-foreground">
                                DNI {p.dni}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{p.branchName}</TableCell>
                        <TableCell>
                          {p.paymentAlias ? (
                            <span className="inline-flex items-center gap-1">
                              <code className="select-all rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-xs">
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
                        <TableCell>
                          {PAYMENT_METHOD_LABELS[p.preferredPaymentMethod]}
                        </TableCell>
                        <TableCell className="text-right font-mono text-muted-foreground">
                          {formatARS(p.netTotal)}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold text-red-700">
                          {formatARS(p.remaining)}
                        </TableCell>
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
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border/70 pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4 text-primary" aria-hidden="true" /> Evolución
              histórica comparativa (últimos {comparison.months.length} períodos)
            </CardTitle>
            <CardDescription>
              Comparación mes a mes del costo salarial neto, variación porcentual,
              ausentismo y desglose por sucursal.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 pt-5">
            <div className="space-y-2">
              {comparison.months.map((m) => {
                const netNum = Number(m.netTotal);
                const pct =
                  maxNetComparison > 0
                    ? Math.max(4, Math.round((netNum / maxNetComparison) * 100))
                    : 0;
                const isSelected = m.periodMonth === month && m.periodYear === year;
                return (
                  <div
                    key={m.payrollId}
                    className="grid items-center gap-2.5 text-xs sm:grid-cols-[148px_1fr_160px]"
                  >
                    <Link
                      href={`/reports?month=${m.periodMonth}&year=${m.periodYear}`}
                      className={cn(
                        "truncate hover:text-primary hover:underline",
                        isSelected
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {periodLabel(m.periodMonth, m.periodYear)}
                    </Link>
                    <div className="h-3.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className={cn(
                          "h-full rounded-full motion-safe:transition-[width]",
                          isSelected ? "bg-primary" : "bg-primary/45",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1.5 font-mono">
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
                          {m.deltaNetPercent > 0
                            ? `+${m.deltaNetPercent}%`
                            : `${m.deltaNetPercent}%`}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="-mx-6 border-t border-border/70">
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
                          className="hover:text-primary hover:underline"
                        >
                          {periodLabel(m.periodMonth, m.periodYear)}
                        </Link>
                        {m.status === "draft" && (
                          <Badge variant="warning" className="ml-1.5">
                            Borrador
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-mono">{m.employeeCount}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatARS(m.haberes)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-red-700">
                        − {formatARS(m.descuentos)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatARS(m.netTotal)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {m.deltaNetPercent == null
                          ? "—"
                          : m.deltaNetPercent > 0
                            ? `+${m.deltaNetPercent}%`
                            : `${m.deltaNetPercent}%`}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {m.unjustifiedAbsences} / {m.lateArrivals}
                      </TableCell>
                      {comparison.branchNames.map((bName) => (
                        <TableCell key={bName} className="text-right font-mono">
                          {m.byBranch[bName] ? formatARS(m.byBranch[bName]) : "—"}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
