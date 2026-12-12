import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  PenLine,
  Plane,
} from "lucide-react";
import Link from "next/link";

import { MarkNormalForm } from "@/components/forms/mark-normal-form";
import { SwapRestDaysModal } from "@/components/forms/swap-rest-days-modal";
import { PageMessages } from "@/components/page-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmployeeAvatar } from "@/components/ui/employee-avatar";
import { Input } from "@/components/ui/input";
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
import {
  addDays,
  isEmployedOn,
  startOfWeekMonday,
  WEEKDAY_LABELS_ES,
} from "@/domain/week";
import { requireAttendanceAccess } from "@/lib/auth-guard";
import { formatDate, parseDateInput, toDateInputValue, todayDbDate } from "@/lib/dates";
import { ATTENDANCE_STATUS_SHORT_LABELS } from "@/lib/labels";
import { formatAmountInput } from "@/lib/money";
import { getWeeklyGrid } from "@/lib/services/attendance.service";
import { listActiveBranches } from "@/lib/services/branches.service";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATUS_CLASSES: Record<string, string> = {
  worked: "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80",
  day_off: "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200/70",
  compensatory_off: "border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100/80",
  absent_unjustified: "border-red-200 bg-red-50 text-red-900 hover:bg-red-100/80",
  absent_justified: "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/80",
  vacation: "border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100/80",
};

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    branch?: string;
    week?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  const ctx = await requireAttendanceAccess();
  const isManager = ctx.role === "branch_manager";
  const { branch: branchParam, week: weekParam, saved, error } = await searchParams;
  const weekAnchor = parseDateInput(weekParam) ?? todayDbDate();
  const monday = startOfWeekMonday(weekAnchor);
  const sunday = addDays(monday, 6);
  const weekISO = toDateInputValue(monday);
  const prevWeek = toDateInputValue(addDays(monday, -7));
  const nextWeek = toDateInputValue(addDays(monday, 7));
  const thisWeek = toDateInputValue(startOfWeekMonday(todayDbDate()));

  const requestedBranch = isManager ? (ctx.branchId ?? "") : branchParam;

  const [branches, prefetchedGrid] = await Promise.all([
    listActiveBranches(),
    requestedBranch ? getWeeklyGrid(requestedBranch, monday) : Promise.resolve(null),
  ]);
  const branchId = isManager
    ? (ctx.branchId ?? "")
    : (branches.find((b) => b.id === branchParam)?.id ?? branches[0]?.id ?? "");

  const grid = !branchId
    ? null
    : branchId === requestedBranch && prefetchedGrid
      ? prefetchedGrid
      : await getWeeklyGrid(branchId, monday);

  const recordByKey = new Map<
    string,
    NonNullable<typeof grid>["attendances"][number]
  >();
  const planByKey = new Map<
    string,
    NonNullable<typeof grid>["plannedShifts"][number]
  >();
  const holidayNamesByISO = new Map<string, string[]>();

  if (grid) {
    for (const a of grid.attendances) {
      recordByKey.set(`${a.employeeId}|${toDateInputValue(a.date)}`, a);
    }
    for (const p of grid.plannedShifts) {
      planByKey.set(`${p.employeeId}|${toDateInputValue(p.date)}`, p);
    }
    for (const h of grid.holidays) {
      const key = toDateInputValue(h.date);
      const list = holidayNamesByISO.get(key) ?? [];
      list.push(h.name);
      holidayNamesByISO.set(key, list);
    }
  }

  const vacationsByEmployee = new Map<
    string,
    { startDate: Date; endDate: Date }[]
  >();
  if (grid) {
    for (const v of grid.vacations) {
      const list = vacationsByEmployee.get(v.employeeId) ?? [];
      list.push({ startDate: v.startDate, endDate: v.endDate });
      vacationsByEmployee.set(v.employeeId, list);
    }
  }
  const onVacation = (employeeId: string, date: Date) =>
    (vacationsByEmployee.get(employeeId) ?? []).some(
      (v) => date >= v.startDate && date <= v.endDate,
    );

  const weekHref = (week: string) => `/attendance?branch=${branchId}&week=${week}`;
  const currentBranchName =
    branches.find((b) => b.id === branchId)?.name ?? ctx.branchName ?? "Sucursal";

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Asistencia y turnos</h1>
          <p className="text-sm text-muted-foreground">
            Vista Plan vs. Real por sucursal. Confirmá la semana según el plan
            mensual (incluyendo francos) y registrá cambios de franco o excepciones.
          </p>
        </div>
        {branches.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {!isManager && (
              <Button variant="outline" asChild>
                <Link
                  href={`/planning?month=${monday.getUTCMonth() + 1}&year=${monday.getUTCFullYear()}&branch=${branchId}`}
                >
                  <CalendarClock className="size-4" aria-hidden="true" /> Plan del mes
                </Link>
              </Button>
            )}
            <SwapRestDaysModal
              employees={(grid?.employees ?? []).map((e) => ({
                id: e.id,
                fullName: e.fullName,
              }))}
              defaultDate={weekISO}
              returnTo="attendance"
              branchId={branchId}
              weekStart={weekISO}
              defaultSyncAttendance
            />
            <MarkNormalForm branchId={branchId} weekStart={weekISO} mode="week" />
            <Button variant="outline" asChild>
              <Link
                href={`/attendance/record?branch=${branchId}&week=${weekISO}&date=${weekISO}`}
              >
                <PenLine className="size-4" aria-hidden="true" /> Cargar un día
              </Link>
            </Button>
          </div>
        )}
      </div>

      <PageMessages saved={saved} error={error} />

      {branches.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 pt-6 text-sm">
            <p>Primero necesitás una sucursal activa.</p>
            <Button asChild>
              <Link href="/branches">Crear sucursal</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/80 bg-slate-50/60 p-4">
            <form method="get" className="flex flex-wrap items-end gap-3">
              {isManager ? (
                <div className="space-y-1">
                  <span className="block text-xs font-medium text-muted-foreground">
                    Sucursal
                  </span>
                  <Badge variant="outline" className="h-9 rounded-lg px-3 text-sm">
                    {currentBranchName}
                  </Badge>
                  <input type="hidden" name="branch" value={branchId} />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="branch" className="text-xs text-muted-foreground">
                    Sucursal
                  </Label>
                  <Select
                    id="branch"
                    name="branch"
                    defaultValue={branchId}
                    className="w-52"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="week" className="text-xs text-muted-foreground">
                  Semana (cualquier día)
                </Label>
                <Input
                  id="week"
                  name="week"
                  type="date"
                  defaultValue={toDateInputValue(weekAnchor)}
                />
              </div>
              <Button type="submit" variant="secondary">
                Ir
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-border bg-card px-3 py-1.5 font-mono text-xs font-medium text-foreground">
                {formatDate(monday)} — {formatDate(sunday)}
              </span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" asChild title="Semana anterior">
                  <Link href={weekHref(prevWeek)} aria-label="Semana anterior">
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href={weekHref(thisWeek)}>Hoy</Link>
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  asChild
                  title="Semana siguiente"
                >
                  <Link href={weekHref(nextWeek)} aria-label="Semana siguiente">
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>

          <CardContent className="p-0">
            {!grid || grid.employees.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No hay empleados asignados ni planificados en {currentBranchName} en
                esta semana.
              </div>
            ) : (
              <Table className="min-w-[1040px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="sticky left-0 z-10 min-w-56 bg-slate-50">
                      Empleado ({grid.employees.length})
                    </TableHead>
                    {WEEKDAY_LABELS_ES.map((label, i) => {
                      const day = grid.weekDays[i];
                      const iso = toDateInputValue(day);
                      const holidayNames = holidayNamesByISO.get(iso);
                      return (
                        <TableHead key={iso} className="min-w-28 py-2 text-center">
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="font-mono text-[11px] text-foreground">
                              {label} {day.getUTCDate()}/{day.getUTCMonth() + 1}
                            </span>
                            {holidayNames && (
                              <span
                                className="max-w-28 truncate text-[10px] font-medium normal-case text-amber-700"
                                title={holidayNames.join(" · ")}
                              >
                                {holidayNames.join(" · ")}
                              </span>
                            )}
                            <MarkNormalForm
                              branchId={branchId}
                              weekStart={weekISO}
                              date={iso}
                              mode="day"
                              compact
                            />
                          </div>
                        </TableHead>
                      );
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grid.employees.map((emp) => {
                    const compBalance =
                      grid.compensatoryByEmployee[emp.id] ?? "0.00";
                    const compNum = Number(compBalance);
                    return (
                      <TableRow key={emp.id} className="group">
                        <TableCell className="sticky left-0 z-10 border-r border-border/60 bg-card transition-colors group-hover:bg-slate-50">
                          <div className="flex items-center gap-2.5">
                            <EmployeeAvatar name={emp.fullName} size="sm" />
                            <div className="min-w-0">
                              {isManager ? (
                                <span className="block truncate font-medium">
                                  {emp.fullName}
                                </span>
                              ) : (
                                <Link
                                  href={`/employees/${emp.id}`}
                                  className="block truncate font-medium hover:text-primary hover:underline"
                                >
                                  {emp.fullName}
                                </Link>
                              )}
                              <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                                <span>
                                  {emp.role === "administrativo" ? "Admin" : "Vend."}
                                  {emp.branchId !== branchId ? " · cubre acá" : ""}
                                </span>
                                {compNum !== 0 && (
                                  <span
                                    className={cn(
                                      "rounded px-1 font-mono text-[10px] font-semibold",
                                      compNum > 0
                                        ? "bg-amber-100 text-amber-900"
                                        : "bg-red-100 text-red-900",
                                    )}
                                    title="Saldo de horas/francos a compensar"
                                  >
                                    {compNum > 0 ? "+" : ""}
                                    {formatAmountInput(compBalance)}h comp.
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        {grid.weekDays.map((day) => {
                          const iso = toDateInputValue(day);
                          const record = recordByKey.get(`${emp.id}|${iso}`);
                          const plan = planByKey.get(`${emp.id}|${iso}`);
                          const vacation = onVacation(emp.id, day);
                          const employed = isEmployedOn(emp, day);

                          if (!employed) {
                            return (
                              <TableCell
                                key={iso}
                                className="bg-slate-50/70 text-center text-muted-foreground/50"
                              >
                                —
                              </TableCell>
                            );
                          }

                          if (vacation && !record) {
                            return (
                              <TableCell key={iso} className="p-1.5">
                                <Link
                                  href="/vacations"
                                  title="En vacaciones (ver módulo Vacaciones)"
                                  className="flex items-center justify-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-1.5 py-2 text-xs font-medium text-violet-900 transition-colors hover:bg-violet-100"
                                >
                                  <Plane className="size-3.5" aria-hidden="true" />{" "}
                                  Vacaciones
                                </Link>
                              </TableCell>
                            );
                          }

                          if (!record) {
                            const holidayNames = holidayNamesByISO.get(iso);
                            const plannedElsewhere =
                              plan && plan.branchId !== branchId;

                            return (
                              <TableCell key={iso} className="p-1.5">
                                <Link
                                  href={`/attendance/record?employee=${emp.id}&date=${iso}&branch=${branchId}&week=${weekISO}`}
                                  title="Confirmar o cargar registro del día"
                                  className={cn(
                                    "block rounded-lg border border-dashed px-1.5 py-1.5 text-center transition-colors",
                                    plan
                                      ? plannedElsewhere
                                        ? "border-sky-200 bg-sky-50/40 text-sky-800 hover:bg-sky-50"
                                        : plan.status === "day_off"
                                          ? "border-slate-300 bg-slate-50/70 text-slate-600 hover:bg-slate-100"
                                          : "border-emerald-300/70 bg-emerald-50/30 text-emerald-900 hover:bg-emerald-50/70"
                                      : "border-transparent text-muted-foreground hover:border-border hover:bg-secondary/60",
                                  )}
                                >
                                  {plan ? (
                                    plannedElsewhere ? (
                                      <>
                                        <span className="block text-[10px] font-semibold">
                                          Plan otro local
                                        </span>
                                        <span className="block truncate font-mono text-[10px] opacity-80">
                                          {plan.branch.name}
                                        </span>
                                      </>
                                    ) : plan.status === "day_off" ? (
                                      <span className="block text-[11px] font-medium">
                                        Plan: Franco
                                      </span>
                                    ) : (
                                      <>
                                        <span className="block text-[11px] font-semibold">
                                          Plan: {plan.shiftLabel ?? "Turno"}{" "}
                                          {Number(plan.plannedHours)}h
                                        </span>
                                        {plan.startTime && plan.endTime && (
                                          <span className="block font-mono text-[10px] opacity-80">
                                            {plan.startTime}–{plan.endTime}
                                          </span>
                                        )}
                                      </>
                                    )
                                  ) : (
                                    <span className="block text-sm">—</span>
                                  )}
                                  {holidayNames && (
                                    <span className="block truncate text-[10px] font-medium text-amber-700">
                                      Feriado
                                    </span>
                                  )}
                                </Link>
                              </TableCell>
                            );
                          }

                          const frac = record.holidayFraction.toString();
                          const subparts: string[] = [];
                          if (record.status === "worked") {
                            if (record.startTime && record.endTime) {
                              subparts.push(`${record.startTime}–${record.endTime}`);
                            } else if (record.shiftLabel) {
                              subparts.push(record.shiftLabel);
                            }
                            if (record.hoursWorked) {
                              subparts.push(
                                `${record.hoursWorked.toString().replace(".", ",")} hs`,
                              );
                            }
                            if (Number(record.bankedHours) > 0) {
                              subparts.push(
                                `+${formatAmountInput(record.bankedHours)}h a comp.`,
                              );
                            }
                            if (record.lateMinutes > 0) {
                              subparts.push(`+${record.lateMinutes}′ tarde`);
                            }
                            if (record.isHoliday) {
                              subparts.push(
                                frac === "0.5" ? "Feriado ½" : "Feriado",
                              );
                            }
                          } else if (record.status === "compensatory_off") {
                            subparts.push(
                              `${formatAmountInput(record.compensatedHours)} hs pagas`,
                            );
                          }
                          if (
                            record.branchId !== emp.branchId ||
                            record.branchId !== branchId
                          ) {
                            const coverName =
                              record.branch?.name ??
                              branches.find((b) => b.id === record.branchId)?.name;
                            if (coverName) subparts.push(`en ${coverName}`);
                          }
                          if (vacation) subparts.push("¡en vacaciones!");

                          return (
                            <TableCell key={iso} className="p-1.5">
                              <Link
                                href={`/attendance/record?id=${record.id}&branch=${branchId}&week=${weekISO}`}
                                title={
                                  record.notes
                                    ? `${record.notes} (clic para editar)`
                                    : "Editar registro del día"
                                }
                                className={cn(
                                  "block rounded-lg border px-1.5 py-1.5 text-center transition-colors",
                                  STATUS_CLASSES[record.status] ??
                                    "border-border bg-secondary",
                                  vacation &&
                                    record.status === "worked" &&
                                    "ring-2 ring-red-500",
                                )}
                              >
                                <span className="inline-flex items-center justify-center gap-1 text-xs font-semibold">
                                  {ATTENDANCE_STATUS_SHORT_LABELS[record.status]}
                                  {record.attachmentPath && (
                                    <Paperclip
                                      className="size-3 shrink-0 opacity-75"
                                      aria-label="Tiene adjunto"
                                    />
                                  )}
                                </span>
                                {subparts.length > 0 && (
                                  <span
                                    className="block truncate font-mono text-[10px] opacity-85"
                                    title={subparts.join(" · ")}
                                  >
                                    {subparts.join(" · ")}
                                  </span>
                                )}
                              </Link>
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

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/80 bg-slate-50/50 px-4 py-3 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Leyenda:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-900">
                Trabajó
              </span>
              confirmado
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                Franco
              </span>
              descanso semanal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-md border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-medium text-teal-900">
                Franco comp.
              </span>
              usa saldo a favor (pago)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-md border border-dashed border-emerald-300 bg-emerald-50/40 px-1.5 py-0.5 font-medium text-emerald-900">
                Plan: …
              </span>
              previsto sin confirmar
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5 font-medium text-red-900">
                Falta
              </span>
              injustificada
            </span>
          </div>
        </Card>
      )}
    </div>
  );
}
