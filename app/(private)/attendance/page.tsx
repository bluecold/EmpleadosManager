import {
  ChevronLeft,
  ChevronRight,
  Paperclip,
  PenLine,
  Plane,
} from "lucide-react";
import Link from "next/link";

import { MarkNormalForm } from "@/components/forms/mark-normal-form";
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
import { requireAttendanceAccess } from "@/lib/auth-guard";
import {
  ATTENDANCE_STATUS_SHORT_LABELS,
} from "@/lib/labels";
import { formatDate, parseDateInput, toDateInputValue, todayDbDate } from "@/lib/dates";
import { listActiveBranches } from "@/lib/services/branches.service";
import { getWeeklyGrid } from "@/lib/services/attendance.service";
import { addDays, isEmployedOn, startOfWeekMonday, WEEKDAY_LABELS_ES } from "@/domain/week";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATUS_CLASSES: Record<string, string> = {
  worked: "bg-emerald-100 text-emerald-900",
  day_off: "bg-stone-200 text-stone-700",
  absent_unjustified: "bg-red-100 text-red-900",
  absent_justified: "bg-amber-100 text-amber-900",
  vacation: "bg-violet-100 text-violet-900",
};

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string; week?: string; saved?: string; error?: string }>;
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

  // Si ya viene la sucursal (o está fija por Encargado), paraleliza sucursales y grilla.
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

  // Mapas para celdas
  const recordByKey = new Map<string, NonNullable<typeof grid>["attendances"][number]>();
  const holidayNamesByISO = new Map<string, string[]>();
  if (grid) {
    for (const a of grid.attendances) {
      recordByKey.set(`${a.employeeId}|${toDateInputValue(a.date)}`, a);
    }
    for (const h of grid.holidays) {
      const key = toDateInputValue(h.date);
      const list = holidayNamesByISO.get(key) ?? [];
      list.push(h.name);
      holidayNamesByISO.set(key, list);
    }
  }
  const vacationsByEmployee = new Map<string, { startDate: Date; endDate: Date }[]>();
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

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Asistencia y turnos</h1>
        <p className="text-sm text-muted-foreground">
          Grilla semanal por sucursal. Cargá la asistencia normal de un clic y después
          solo las excepciones (francos, faltas, tarde, cobertura u horas).
        </p>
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
        <>
          <Card>
            <CardContent className="flex flex-wrap items-end gap-3 pt-6">
              <form method="get" className="flex flex-wrap items-end gap-3">
                {isManager ? (
                  <div className="space-y-1">
                    <span className="block text-sm font-medium">Sucursal</span>
                    <Badge variant="secondary" className="h-9 px-3 text-sm">
                      {branches.find((b) => b.id === branchId)?.name ?? ctx.branchName ?? "Asignada"}
                    </Badge>
                    <input type="hidden" name="branch" value={branchId} />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label htmlFor="branch">Sucursal</Label>
                    <Select id="branch" name="branch" defaultValue={branchId} className="w-48">
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <div className="space-y-1">
                  <Label htmlFor="week">Semana (cualquier día)</Label>
                  <Input id="week" name="week" type="date" defaultValue={toDateInputValue(weekAnchor)} />
                </div>
                <Button type="submit" variant="secondary">Ir</Button>
              </form>

              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" asChild title="Semana anterior">
                  <Link href={weekHref(prevWeek)} aria-label="Semana anterior">
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href={weekHref(thisWeek)}>Esta semana</Link>
                </Button>
                <Button variant="outline" size="icon" asChild title="Semana siguiente">
                  <Link href={weekHref(nextWeek)} aria-label="Semana siguiente">
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <span className="text-sm font-medium">
                Semana del {formatDate(monday)} al {formatDate(sunday)}
              </span>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="text-base">
                  {branches.find((b) => b.id === branchId)?.name ?? "Sucursal"}
                </CardTitle>
                <CardDescription>
                  La carga rápida crea solo los registros faltantes: no pisa excepciones ya cargadas,
                  saltea vacaciones y respeta turno/horas habituales de cada legajo.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <MarkNormalForm branchId={branchId} weekStart={weekISO} mode="week" />
                <Button variant="outline" asChild>
                  <Link
                    href={`/attendance/record?branch=${branchId}&week=${weekISO}&date=${weekISO}`}
                  >
                    <PenLine className="size-4" /> Cargar un día
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!grid || grid.employees.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No hay empleados asignados a esta sucursal en esta semana (o ninguno estaba
                  en relación laboral). Revisá los legajos en Empleados.
                </p>
              ) : (
                <Table className="min-w-[980px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 z-10 min-w-44 bg-card">Empleado</TableHead>
                      {WEEKDAY_LABELS_ES.map((label, i) => {
                        const day = grid.weekDays[i];
                        const iso = toDateInputValue(day);
                        const holidayNames = holidayNamesByISO.get(iso);
                        return (
                          <TableHead key={iso} className="min-w-28 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <span>
                                {label} {day.getUTCDate()}/{day.getUTCMonth() + 1}
                              </span>
                              {holidayNames && (
                                <span
                                  className="max-w-28 truncate text-[10px] font-medium text-amber-700"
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
                    {grid.employees.map((emp) => (
                      <TableRow key={emp.id}>
                        <TableCell className="sticky left-0 z-10 bg-card">
                          {isManager ? (
                            <span className="font-medium">{emp.fullName}</span>
                          ) : (
                            <Link href={`/employees/${emp.id}`} className="font-medium hover:underline">
                              {emp.fullName}
                            </Link>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {emp.payType === "hourly" ? "Por hora" : "Mensual"}
                            {emp.defaultShift ? ` · ${emp.defaultShift}` : ""}
                            {emp.branchId !== branchId ? " · cubre acá" : ""}
                          </p>
                        </TableCell>
                        {grid.weekDays.map((day) => {
                          const iso = toDateInputValue(day);
                          const record = recordByKey.get(`${emp.id}|${iso}`);
                          const vacation = onVacation(emp.id, day);
                          const employed = isEmployedOn(emp, day);

                          if (!employed) {
                            return (
                              <TableCell key={iso} className="bg-muted/30 text-center text-muted-foreground/50">
                                —
                              </TableCell>
                            );
                          }

                          if (vacation && !record) {
                            return (
                              <TableCell key={iso} className="p-1">
                                <Link
                                  href="/vacations"
                                  title="En vacaciones (ver módulo Vacaciones)"
                                  className="flex items-center justify-center gap-1 rounded-md bg-violet-100 px-1 py-2 text-xs font-medium text-violet-900 hover:bg-violet-200"
                                >
                                  <Plane className="size-3.5" /> Vacaciones
                                </Link>
                              </TableCell>
                            );
                          }

                          if (!record) {
                            const holidayNames = holidayNamesByISO.get(iso);
                            return (
                              <TableCell key={iso} className="p-1">
                                <Link
                                  href={`/attendance/record?employee=${emp.id}&date=${iso}&branch=${branchId}&week=${weekISO}`}
                                  title="Cargar registro del día"
                                  className="block rounded-md px-1 py-2 text-center text-muted-foreground hover:bg-accent"
                                >
                                  <span className="block text-sm">—</span>
                                  {holidayNames && (
                                    <span className="block truncate text-[10px] text-amber-700">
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
                            if (record.shiftLabel) subparts.push(record.shiftLabel);
                            if (record.hoursWorked) {
                              subparts.push(`${record.hoursWorked.toString().replace(".", ",")} hs`);
                            }
                            if (record.lateMinutes > 0) subparts.push(`+${record.lateMinutes}′ tarde`);
                            if (record.isHoliday) subparts.push(frac === "0.5" ? "Feriado ½" : "Feriado");
                          }
                          if (record.branchId !== emp.branchId || record.branchId !== branchId) {
                            const coverName =
                              record.branch?.name ??
                              branches.find((b) => b.id === record.branchId)?.name;
                            if (coverName) subparts.push(`en ${coverName}`);
                          }
                          if (vacation) subparts.push("¡en vacaciones!");

                          return (
                            <TableCell key={iso} className="p-1">
                              <Link
                                href={`/attendance/record?id=${record.id}&branch=${branchId}&week=${weekISO}`}
                                title="Editar registro del día"
                                className={cn(
                                  "block rounded-md px-1 py-1.5 text-center hover:opacity-80",
                                  STATUS_CLASSES[record.status] ?? "bg-muted",
                                  vacation && record.status === "worked" && "ring-2 ring-red-500",
                                )}
                              >
                                <span className="inline-flex items-center justify-center gap-1 text-xs font-semibold">
                                  {ATTENDANCE_STATUS_SHORT_LABELS[record.status]}
                                  {record.attachmentPath && (
                                    <Paperclip className="size-3 shrink-0 opacity-75" aria-label="Tiene adjunto" />
                                  )}
                                </span>
                                {subparts.length > 0 && (
                                  <span className="block truncate text-[11px] opacity-80" title={subparts.join(" · ")}>
                                    {subparts.join(" · ")}
                                  </span>
                                )}
                              </Link>
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-wrap gap-x-4 gap-y-1 pt-6 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Leyenda:</span>
              <span><span className="rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-900">Trabajó</span> asistencia normal / con turno y horas</span>
              <span><span className="rounded bg-stone-200 px-1.5 py-0.5 font-medium text-stone-700">Franco</span> día libre</span>
              <span><span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-900">Falta</span> injustificada</span>
              <span><span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">Falta justif.</span> justificada</span>
              <span><span className="rounded bg-violet-100 px-1.5 py-0.5 font-medium text-violet-900">Vacaciones</span> según registro vacacional</span>
              <span>— sin cargar (tocá para cargar)</span>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
