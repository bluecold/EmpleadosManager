import {
  AlertTriangle,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Sparkles,
} from "lucide-react";
import Link from "next/link";

import {
  copyPreviousMonthPlanAction,
  generateMonthlyPlanAction,
} from "@/actions/planning.actions";
import {
  InteractivePlanningCell,
  MonthlySellerRotationForm,
  type BranchWithTemplatesOption,
  type PlannedCellData,
  type PlanningEmployeeOption,
} from "@/components/forms/planning-forms";
import { SwapRestDaysModal } from "@/components/forms/swap-rest-days-modal";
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
import { isEmployedOn } from "@/domain/week";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate, periodLabel, toDateInputValue, todayDbDate } from "@/lib/dates";
import { MONTH_LABELS, ROLE_LABELS, UTC_WEEKDAY_SHORT } from "@/lib/labels";
import { formatAmountInput } from "@/lib/money";
import { getMonthlyPlanningContext } from "@/lib/services/planning.service";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function stepMonth(month: number, year: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
}

export default async function MonthlyPlanningPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    year?: string;
    branch?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  await requireAdminPage();
  const {
    month: monthParam,
    year: yearParam,
    branch: branchFilter,
    saved,
    error,
  } = await searchParams;
  const today = todayDbDate();

  const month =
    monthParam && /^\d{1,2}$/.test(monthParam)
      ? Math.min(12, Math.max(1, Number(monthParam)))
      : today.getUTCMonth() + 1;
  const year =
    yearParam && /^\d{4}$/.test(yearParam)
      ? Number(yearParam)
      : today.getUTCFullYear();

  const ctx = await getMonthlyPlanningContext(month, year);
  const prev = stepMonth(month, year, -1);
  const next = stepMonth(month, year, 1);

  const branchOptions: BranchWithTemplatesOption[] = ctx.branches.map((b) => ({
    id: b.id,
    name: b.name,
    templates: b.shiftTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      startTime: t.startTime,
      endTime: t.endTime,
      hours: t.hours.toString(),
      daysOfWeek: t.daysOfWeek,
    })),
  }));

  const allEmployeeOptions: PlanningEmployeeOption[] = ctx.employees.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    role: e.role,
    branchId: e.branchId,
    branchName: e.branch.name,
    defaultHours: e.defaultHours ? formatAmountInput(e.defaultHours) : "7",
    defaultShift: e.defaultShift ?? "",
  }));

  // Si se filtra por sucursal: muestra empleados de esa sucursal + quienes tengan algún turno planificado allí en el mes
  const employeesCoveringBranch = new Set(
    branchFilter
      ? ctx.plannedShifts
          .filter((s) => s.branchId === branchFilter)
          .map((s) => s.employeeId)
      : [],
  );
  const visibleEmployees = branchFilter
    ? ctx.employees.filter(
        (e) => e.branchId === branchFilter || employeesCoveringBranch.has(e.id),
      )
    : ctx.employees;

  const shiftByEmpDate = new Map<string, PlannedCellData>();
  for (const s of ctx.plannedShifts) {
    shiftByEmpDate.set(`${s.employeeId}|${toDateInputValue(s.date)}`, {
      status: s.status,
      branchId: s.branchId,
      branchName: s.branch.name,
      shiftLabel: s.shiftLabel,
      startTime: s.startTime,
      endTime: s.endTime,
      plannedHours: s.plannedHours.toString(),
      manual: s.manual,
      notes: s.notes,
    });
  }

  const holidayByISO = new Map<string, string>();
  for (const h of ctx.holidays) {
    const iso = toDateInputValue(h.date);
    const prevName = holidayByISO.get(iso);
    holidayByISO.set(iso, prevName ? `${prevName} · ${h.name}` : h.name);
  }

  const isOnVacation = (empId: string, date: Date) =>
    ctx.vacations.some(
      (v) => v.employeeId === empId && date >= v.startDate && date <= v.endDate,
    );

  const monthHref = (m: number, y: number) =>
    `/planning?month=${m}&year=${y}${branchFilter ? `&branch=${branchFilter}` : ""}`;

  const firstISO = toDateInputValue(ctx.dates[0]);
  // Al entrar desde el nombre: la semana de hoy si se ve el mes actual; si no, la primera.
  const isCurrentMonth = today.getUTCMonth() + 1 === month && today.getUTCFullYear() === year;
  const weekAnchorISO = isCurrentMonth ? toDateInputValue(today) : firstISO;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Planificación mensual de turnos y francos
          </h1>
          <p className="text-sm text-muted-foreground">
            Definí turnos Mañana/Tarde, quién cubre los domingos del mes y las
            rotaciones entre sucursales. La grilla de asistencia diaria tomará este
            plan automáticamente.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SwapRestDaysModal
            employees={allEmployeeOptions.map((e) => ({
              id: e.id,
              fullName: e.fullName,
            }))}
            defaultDate={firstISO}
            returnTo="planning"
            branchId={branchFilter}
            month={month}
            year={year}
          />
          <Button variant="outline" asChild>
            <Link href="/branches">Configurar franjas por local</Link>
          </Button>
          <Button asChild>
            <Link href="/attendance">Ir a Asistencia</Link>
          </Button>
        </div>
      </div>

      <PageMessages saved={saved} error={error} />

      {/* Barra de período, filtro de sucursal y autocompletado */}
      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-4 pt-5">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="pl-month" className="text-xs text-muted-foreground">
                Mes
              </Label>
              <Select
                id="pl-month"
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
              <Label htmlFor="pl-year" className="text-xs text-muted-foreground">
                Año
              </Label>
              <Select
                id="pl-year"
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
            <div className="space-y-1">
              <Label htmlFor="pl-branch" className="text-xs text-muted-foreground">
                Vista de sucursal
              </Label>
              <Select
                id="pl-branch"
                name="branch"
                defaultValue={branchFilter ?? ""}
                className="w-52"
              >
                <option value="">Todas las ubicaciones</option>
                {ctx.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">
              Ver plan
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" asChild title="Mes anterior">
                <Link href={monthHref(prev.month, prev.year)} aria-label="Mes anterior">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <span className="rounded-lg border border-border bg-secondary/60 px-3 py-1.5 text-xs font-semibold">
                {periodLabel(month, year)}
              </span>
              <Button variant="outline" size="icon" asChild title="Mes siguiente">
                <Link
                  href={monthHref(next.month, next.year)}
                  aria-label="Mes siguiente"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            <form
              action={generateMonthlyPlanAction}
              className="flex items-center gap-2 rounded-lg border border-border bg-slate-50/70 px-2.5 py-1"
            >
              <input type="hidden" name="month" value={month} />
              <input type="hidden" name="year" value={year} />
              <input type="hidden" name="branchFilter" value={branchFilter ?? ""} />
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  name="overwrite"
                  className="size-3.5 accent-primary"
                />
                Reemplazar
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  name="includeManual"
                  className="size-3.5 accent-primary"
                />
                incluso cambios a mano
              </label>
              <Button type="submit" variant="secondary" size="sm">
                <Sparkles className="size-3.5" aria-hidden="true" /> Autocompletar por
                régimen
              </Button>
            </form>

            <form action={copyPreviousMonthPlanAction}>
              <input type="hidden" name="month" value={month} />
              <input type="hidden" name="year" value={year} />
              <input type="hidden" name="branchFilter" value={branchFilter ?? ""} />
              <Button type="submit" variant="outline" size="sm">
                <Copy className="size-3.5" aria-hidden="true" /> Copiar mes anterior
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {/* Semáforo de cobertura por sucursal */}
      {ctx.branches.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ctx.branches.map((b) => {
            const cov = ctx.coverageByBranch[b.id];
            const uncoveredCount = cov?.uncoveredDates.length ?? 0;
            const streakAlerts = cov?.consecutiveWorkAlerts ?? [];
            const ok = uncoveredCount === 0;
            return (
              <div
                key={b.id}
                className="rounded-xl border border-border/90 bg-card p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold">{b.name}</p>
                  {ok ? (
                    <Badge variant="success" dot>
                      Cubierta
                    </Badge>
                  ) : (
                    <Badge variant="warning" dot>
                      {uncoveredCount} días sin turno
                    </Badge>
                  )}
                </div>
                {!ok && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Sin personal:{" "}
                    <span className="font-mono">
                      {cov.uncoveredDates
                        .slice(0, 4)
                        .map((iso) => iso.slice(8, 10))
                        .join(", ")}
                      {uncoveredCount > 4 ? ` (+${uncoveredCount - 4})` : ""}
                    </span>
                  </p>
                )}
                {streakAlerts.length > 0 && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-800">
                    <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                    {streakAlerts[0].employeeName}: {streakAlerts[0].maxStreak} días
                    seguidos sin franco
                  </p>
                )}
                {ok && streakAlerts.length === 0 && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
                    <CalendarCheck2 className="size-3.5" aria-hidden="true" /> Todos
                    los días con cobertura asignada
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Asignador rápido mensual de vendedores 6x1 */}
      {ctx.branches.length > 0 && allEmployeeOptions.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Asignación mensual rápida (turnos Mañana/Tarde y domingos)
            </CardTitle>
            <CardDescription>
              Elegí un vendedor, su sucursal y turno de este mes, y qué día descansa
              (ej. si le toca cubrir todos los domingos de {MONTH_LABELS[month - 1]},
              asignale franco entre semana).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MonthlySellerRotationForm
              month={month}
              year={year}
              branchFilter={branchFilter}
              employees={allEmployeeOptions}
              branches={branchOptions}
            />
          </CardContent>
        </Card>
      )}

      {/* Grilla mensual completa */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/70 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Calendario {periodLabel(month, year)} ({visibleEmployees.length}{" "}
                empleados)
              </CardTitle>
              <CardDescription>
                Hacé clic en el <strong>nombre</strong> para editar su semana completa, o en
                un día para cambiar ese turno, mover un franco o asignar otra sucursal.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono font-semibold text-emerald-900">
                M 7h
              </span>
              Turno local propio
              <span className="rounded border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono font-semibold text-sky-900">
                T 7h
              </span>
              Cubre otra sucursal
              <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-600">
                FR
              </span>
              Franco
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Cambio a mano
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {visibleEmployees.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              No hay empleados activos para los filtros seleccionados.
            </p>
          ) : (
            <Table className="min-w-[1280px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-20 min-w-52 border-r border-border bg-slate-50">
                    Empleado
                  </TableHead>
                  <TableHead className="min-w-16 border-r border-border/60 text-right">
                    Hs mes
                  </TableHead>
                  {ctx.dates.map((date) => {
                    const iso = toDateInputValue(date);
                    const wd = date.getUTCDay();
                    const holidayName = holidayByISO.get(iso);
                    return (
                      <TableHead
                        key={iso}
                        title={holidayName ? `Feriado: ${holidayName}` : undefined}
                        className={cn(
                          "min-w-12 px-1 py-1.5 text-center",
                          wd === 0 && "bg-amber-50/80 text-amber-900",
                          holidayName && "bg-rose-50/80 text-rose-900",
                        )}
                      >
                        <span className="block text-[9px] font-semibold">
                          {UTC_WEEKDAY_SHORT[wd]}
                        </span>
                        <span className="block font-mono text-[11px] font-bold">
                          {date.getUTCDate()}
                        </span>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleEmployees.map((emp) => {
                  const empOpt = allEmployeeOptions.find((o) => o.id === emp.id)!;
                  let totalPlannedHours = 0;
                  for (const date of ctx.dates) {
                    const cell = shiftByEmpDate.get(
                      `${emp.id}|${toDateInputValue(date)}`,
                    );
                    if (cell?.status === "work") {
                      totalPlannedHours += Number(cell.plannedHours);
                    }
                  }

                  return (
                    <TableRow key={emp.id} className="group">
                      <TableCell className="sticky left-0 z-10 border-r border-border bg-card py-2 group-hover:bg-slate-50">
                        <div className="flex items-center gap-2">
                          <EmployeeAvatar name={emp.fullName} size="sm" />
                          <div className="min-w-0">
                            <Link
                              href={`/planning/week?employee=${emp.id}&date=${weekAnchorISO}`}
                              title="Editar la semana"
                              className="block truncate text-xs font-semibold hover:text-primary hover:underline"
                            >
                              {emp.fullName}
                            </Link>
                            <p className="truncate text-[10px] text-muted-foreground">
                              {ROLE_LABELS[emp.role]} · {emp.branch.name}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="border-r border-border/60 px-2 text-right font-mono text-xs font-semibold">
                        {totalPlannedHours > 0 ? `${totalPlannedHours}h` : "—"}
                      </TableCell>
                      {ctx.dates.map((date) => {
                        const iso = toDateInputValue(date);
                        if (!isEmployedOn(emp, date)) {
                          return (
                            <TableCell
                              key={iso}
                              className="bg-slate-50/70 p-1 text-center text-[10px] text-muted-foreground/40"
                            >
                              —
                            </TableCell>
                          );
                        }
                        const cell = shiftByEmpDate.get(`${emp.id}|${iso}`) ?? null;
                        const wd = date.getUTCDay();
                        return (
                          <TableCell
                            key={iso}
                            className={cn(
                              "p-0.5",
                              wd === 0 && "bg-amber-50/25",
                            )}
                          >
                            <InteractivePlanningCell
                              month={month}
                              year={year}
                              branchFilter={branchFilter}
                              employee={empOpt}
                              dateISO={iso}
                              dateLabel={`${UTC_WEEKDAY_SHORT[wd]} ${formatDate(date)}`}
                              isSunday={wd === 0}
                              isVacation={isOnVacation(emp.id, date)}
                              cell={cell}
                              branches={branchOptions}
                            />
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
