import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Lock,
  Send,
  Settings2,
  Store,
  Trophy,
} from "lucide-react";
import Link from "next/link";

import { syncPerformanceBonusesAction } from "@/actions/performance.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import {
  BranchSalesForm,
  PerformanceConfigForm,
  SellerReviewForm,
} from "@/components/forms/performance-forms";
import { PageMessages } from "@/components/page-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmployeeAvatar } from "@/components/ui/employee-avatar";
import { KpiCard } from "@/components/ui/kpi-card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { requireAdminPage } from "@/lib/auth-guard";
import { periodLabel, todayDbDate } from "@/lib/dates";
import { MONTH_LABELS } from "@/lib/labels";
import { formatAmountInput, formatARS } from "@/lib/money";
import { getMonthlyPerformanceContext } from "@/lib/services/performance.service";

export const dynamic = "force-dynamic";

function stepMonth(month: number, year: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
}

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    year?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  await requireAdminPage();
  const { month: monthParam, year: yearParam, saved, error } = await searchParams;
  const today = todayDbDate();

  const month =
    monthParam && /^\d{1,2}$/.test(monthParam)
      ? Math.min(12, Math.max(1, Number(monthParam)))
      : today.getUTCMonth() + 1;
  const year =
    yearParam && /^\d{4}$/.test(yearParam)
      ? Number(yearParam)
      : today.getUTCFullYear();

  const ctx = await getMonthlyPerformanceContext(month, year);
  const prev = stepMonth(month, year, -1);
  const next = stepMonth(month, year, 1);
  const payrollClosed = ctx.payroll?.status === "closed";

  const commercialBranches = ctx.branchRows.filter((b) => !b.isOffice);
  const branchesToShow =
    commercialBranches.length > 0 ? commercialBranches : ctx.branchRows;

  const totalTargetNum = Number(ctx.summary.totalTarget);
  const totalActualNum = Number(ctx.summary.totalActual);
  const globalCompliance =
    totalTargetNum > 0
      ? Math.round((totalActualNum / totalTargetNum) * 1000) / 10
      : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Trophy className="size-6 text-primary" aria-hidden="true" /> Desempeño de
            vendedores
          </h1>
          <p className="text-sm text-muted-foreground">
            Cálculo objetivo del bono mensual como porcentaje del sueldo por horas
            (Ventas Sucursal {ctx.config.weightBranchSales}% + Ventas Individuales{" "}
            {ctx.config.weightIndividualSales}% + Operativo{" "}
            {ctx.config.weightOperational}%).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!payrollClosed && ctx.sellerRows.length > 0 && (
            <ConfirmForm
              action={syncPerformanceBonusesAction}
              variant="primary"
              confirmLabel="Enviar a liquidación"
              message={`¿Enviar los bonos calculados de ${periodLabel(month, year)} (total ${formatARS(ctx.summary.totalBonuses)}) al módulo de Adelantos/Bonos? Si ya se habían enviado, se actualizan sin duplicar.`}
            >
              <input type="hidden" name="month" value={month} />
              <input type="hidden" name="year" value={year} />
              <Button type="submit">
                <Send className="size-4" aria-hidden="true" /> Enviar bonos a
                liquidación
              </Button>
            </ConfirmForm>
          )}
          <Button variant="outline" asChild>
            <Link href="/payroll">Ir a Liquidación</Link>
          </Button>
        </div>
      </div>

      <PageMessages saved={saved} error={error} />

      {payrollClosed && (
        <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          La liquidación de {periodLabel(month, year)} ya está cerrada. Podés
          consultar el desempeño del período, pero no volver a enviar bonos a esa
          liquidación.
        </p>
      )}

      {/* Selector de período */}
      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-3 pt-5">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="pf-month" className="text-xs text-muted-foreground">
                Mes
              </Label>
              <Select
                id="pf-month"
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
              <Label htmlFor="pf-year" className="text-xs text-muted-foreground">
                Año
              </Label>
              <Select
                id="pf-year"
                name="year"
                defaultValue={String(year)}
                className="w-24"
              >
                {[year - 1, year, year + 1].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">
              Ver período
            </Button>
          </form>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" asChild title="Mes anterior">
              <Link
                href={`/performance?month=${prev.month}&year=${prev.year}`}
                aria-label="Mes anterior"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <span className="rounded-lg border border-border bg-secondary/60 px-3 py-1.5 text-xs font-semibold">
              {periodLabel(month, year)}
            </span>
            <Button variant="outline" size="icon" asChild title="Mes siguiente">
              <Link
                href={`/performance?month=${next.month}&year=${next.year}`}
                aria-label="Mes siguiente"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* KPIs del período */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Ventas reales totales"
          accent={globalCompliance >= 100 ? "emerald" : "slate"}
          value={formatARS(ctx.summary.totalActual)}
          hint={
            totalTargetNum > 0
              ? `${globalCompliance}% del objetivo (${formatARS(ctx.summary.totalTarget)})`
              : "Cargá los objetivos de cada sucursal"
          }
        />
        <KpiCard
          label="Total bonos calculados"
          accent="jade"
          valueTone="jade"
          value={formatARS(ctx.summary.totalBonuses)}
          hint={`Tope base: ${formatAmountInput(ctx.config.bonusMaxPercent)}% del sueldo`}
        />
        <KpiCard
          label="Vendedores en período"
          accent="slate"
          value={ctx.summary.sellersCount}
          hint="Solo rol Vendedor (administrativos excluidos)"
        />
        <KpiCard
          label="Enviados a liquidación"
          accent={ctx.summary.syncedCount > 0 ? "emerald" : "amber"}
          value={`${ctx.summary.syncedCount} / ${ctx.summary.sellersCount}`}
          hint="Vinculados en Adelantos y bonos"
        />
      </div>

      {/* Configuración plegable */}
      <Card>
        <CardContent className="pt-5">
          <details className="group">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-foreground">
              <span className="flex items-center gap-2">
                <Settings2 className="size-4 text-primary" aria-hidden="true" />
                Configurar fórmula, pesos y criterios operativos
              </span>
              <ChevronDown
                className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="mt-4 border-t border-border/70 pt-4">
              <PerformanceConfigForm
                month={month}
                year={year}
                initial={{
                  bonusMaxPercent: formatAmountInput(ctx.config.bonusMaxPercent),
                  weightBranchSales: ctx.config.weightBranchSales,
                  weightIndividualSales: ctx.config.weightIndividualSales,
                  weightOperational: ctx.config.weightOperational,
                  tierPartialMin: ctx.config.tierPartialMin,
                  tierPartialMultiplier: ctx.config.tierPartialMultiplier,
                  tierFullMin: ctx.config.tierFullMin,
                  tierBonusMin: ctx.config.tierBonusMin,
                  tierBonusMultiplier: ctx.config.tierBonusMultiplier,
                  criterion1Label: ctx.config.criterion1Label,
                  criterion2Label: ctx.config.criterion2Label,
                  criterion3Label: ctx.config.criterion3Label,
                }}
              />
            </div>
          </details>
        </CardContent>
      </Card>

      {/* Bloque 1: Ventas por sucursal */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="size-4 text-primary" aria-hidden="true" /> 1. Objetivos y
            ventas por sucursal
          </CardTitle>
          <CardDescription>
            Cargá el objetivo y la venta real del mes en cada local. El sistema divide
            el objetivo entre las horas totales de vendedores del local para calcular el
            objetivo proporcional de cada vendedor (equitativo entre turnos de 4 hs y 7
            hs).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {branchesToShow.map((b) => (
            <div
              key={b.branchId}
              className="space-y-3 rounded-xl border border-border/90 bg-slate-50/50 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{b.branchName}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {b.totalSellerHours} hs vend.
                    {b.targetPerHour > 0
                      ? ` · Obj. ${formatARS(b.targetPerHour)}/h`
                      : ""}
                  </p>
                </div>
                {Number(b.targetAmount) > 0 ? (
                  <Badge
                    variant={
                      b.compliancePercent >= ctx.config.tierFullMin
                        ? "success"
                        : b.compliancePercent >= ctx.config.tierPartialMin
                          ? "warning"
                          : "secondary"
                    }
                    dot
                  >
                    {b.compliancePercent}%
                  </Badge>
                ) : (
                  <Badge variant="outline">Sin objetivo</Badge>
                )}
              </div>

              <BranchSalesForm
                month={month}
                year={year}
                branchId={b.branchId}
                initialTarget={
                  Number(b.targetAmount) > 0 ? formatAmountInput(b.targetAmount) : ""
                }
                initialActual={
                  Number(b.actualAmount) > 0 ? formatAmountInput(b.actualAmount) : ""
                }
                suggestedTarget={b.suggestedTarget}
                suggestedTargetFormatted={formatAmountInput(b.suggestedTarget)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Bloque 2: Evaluación por vendedor */}
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            2. Evaluación individual de vendedores ({ctx.sellerRows.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            La puntualidad y la ponderación entre sucursales se calculan solas con los
            datos de Asistencia.
          </p>
        </div>

        {ctx.sellerRows.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-sm text-muted-foreground">
              No hay empleados con rol Vendedor activos en {periodLabel(month, year)}.
            </CardContent>
          </Card>
        ) : (
          ctx.sellerRows.map((row) => (
            <Card key={row.employeeId}>
              <CardHeader className="border-b border-border/70 pb-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <EmployeeAvatar name={row.fullName} size="md" />
                    <div>
                      <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                        <Link
                          href={`/employees/${row.employeeId}`}
                          className="hover:text-primary hover:underline"
                        >
                          {row.fullName}
                        </Link>
                        {row.review?.advanceBonusId && (
                          <Badge variant="success">
                            <CheckCircle2 className="size-3" aria-hidden="true" /> En
                            liquidación
                          </Badge>
                        )}
                        {row.usingPlannedProjection && (
                          <Badge variant="outline">Proyección por plan</Badge>
                        )}
                      </CardTitle>
                      <CardDescription className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono">
                          {row.totalHours} hs · Base {formatARS(row.baseSalaryAmount)}
                        </span>
                        {row.branchWork.length > 0 && (
                          <span>
                            ·{" "}
                            {row.branchWork
                              .map((bw) => `${bw.branchName} (${bw.hours}h)`)
                              .join(" / ")}
                          </span>
                        )}
                      </CardDescription>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">
                      Bono calculado (
                      <span className="font-mono font-semibold text-foreground">
                        {row.calc.finalBonusPercent.replace(".", ",")}%
                      </span>
                      )
                    </p>
                    <p className="font-mono text-xl font-bold text-primary">
                      {formatARS(row.calc.bonusAmount)}
                    </p>
                  </div>
                </div>

                {/* Desglose transparente de los 3 pilares */}
                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-border/70 bg-slate-50/70 px-3 py-2">
                    <p className="text-muted-foreground">
                      Sucursal ({ctx.config.weightBranchSales}%)
                    </p>
                    <p className="font-mono font-semibold text-foreground">
                      {row.calc.branchCompliancePercent}% cumpl. →{" "}
                      <span className="text-primary">{row.calc.branchMultiplier}%</span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-slate-50/70 px-3 py-2">
                    <p className="text-muted-foreground">
                      Individual ({ctx.config.weightIndividualSales}%) · Obj.{" "}
                      <span className="font-mono">
                        {formatARS(row.calc.individualTarget)}
                      </span>
                    </p>
                    <p className="font-mono font-semibold text-foreground">
                      {row.calc.individualCompliancePercent}% cumpl. →{" "}
                      <span className="text-primary">
                        {row.calc.individualMultiplier}%
                      </span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-slate-50/70 px-3 py-2">
                    <p className="text-muted-foreground">
                      Operativo ({ctx.config.weightOperational}%) · Puntualidad{" "}
                      <span className="font-mono">{row.calc.punctualityScore}%</span>
                    </p>
                    <p className="font-mono font-semibold text-foreground">
                      Promedio →{" "}
                      <span className="text-primary">
                        {row.calc.operationalScore}%
                      </span>{" "}
                      <span className="font-sans font-normal text-muted-foreground">
                        ({row.unjustifiedAbsences} falt. · {row.lateArrivals} tard.)
                      </span>
                    </p>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-4">
                <SellerReviewForm
                  month={month}
                  year={year}
                  employeeId={row.employeeId}
                  initialSales={
                    row.review && Number(row.review.individualSales) > 0
                      ? formatAmountInput(row.review.individualSales)
                      : ""
                  }
                  initialOverride={
                    row.review?.individualTargetOverride
                      ? formatAmountInput(row.review.individualTargetOverride)
                      : ""
                  }
                  autoTargetFormatted={
                    row.calc.individualTarget > 0
                      ? formatAmountInput(row.calc.individualTarget.toFixed(2))
                      : ""
                  }
                  c1Label={ctx.config.criterion1Label}
                  c2Label={ctx.config.criterion2Label}
                  c3Label={ctx.config.criterion3Label}
                  c1Score={row.review?.criterion1Score ?? 100}
                  c2Score={row.review?.criterion2Score ?? 100}
                  c3Score={row.review?.criterion3Score ?? 100}
                  initialNotes={row.review?.notes ?? ""}
                />
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
