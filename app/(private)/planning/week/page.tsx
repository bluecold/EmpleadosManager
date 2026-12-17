import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MoveRestForm } from "@/components/forms/move-rest-form";
import type { BranchWithTemplatesOption } from "@/components/forms/planning-forms";
import { WeekPlanForm, type WeekDayInitial } from "@/components/forms/week-plan-form";
import { PageMessages } from "@/components/page-messages";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { addDays, isEmployedOn, startOfWeekMonday } from "@/domain/week";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate, parseDateInput, toDateInputValue, todayDbDate } from "@/lib/dates";
import { UTC_WEEKDAY_SHORT } from "@/lib/labels";
import { getEmployeeWeekPlan } from "@/lib/services/week-plan.service";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** "7.00" → "7", "4.50" → "4,5" */
const hoursInput = (h: { toString(): string }) =>
  String(Number(h.toString())).replace(".", ",");

const dayLabel = (d: Date) =>
  `${UTC_WEEKDAY_SHORT[d.getUTCDay()]} ${formatDate(d).slice(0, 5)}`;

export default async function EmployeeWeekPage({
  searchParams,
}: {
  searchParams: Promise<{
    employee?: string;
    date?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  await requireAdminPage();
  const { employee: employeeId, date, saved, error } = await searchParams;
  if (!employeeId || !UUID_RE.test(employeeId)) notFound();
  const monday = startOfWeekMonday(parseDateInput(date) ?? todayDbDate());
  const data = await getEmployeeWeekPlan(employeeId, monday);
  if (!data) notFound();

  const { employee, days } = data;
  const sunday = days[6];
  const shiftByISO = new Map(data.shifts.map((s) => [toDateInputValue(s.date), s]));
  const holidayByISO = new Map(data.holidays.map((h) => [toDateInputValue(h.date), h.name]));

  const initial: WeekDayInitial[] = days.map((d) => {
    const iso = toDateInputValue(d);
    const s = shiftByISO.get(iso);
    const holiday = holidayByISO.get(iso);
    return {
      dateISO: iso,
      weekday: d.getUTCDay(),
      label: dayLabel(d),
      locked: !isEmployedOn(employee, d)
        ? "Fuera de la relación laboral"
        : data.isOnVacation(d)
          ? "De vacaciones"
          : null,
      holiday: holiday ? `Feriado: ${holiday}` : null,
      hasAttendance: data.attendanceDates.includes(iso),
      manual: s?.manual ?? false,
      plan: s
        ? {
            status: s.status,
            branchId: s.branchId,
            shiftLabel: s.shiftLabel ?? "",
            startTime: s.startTime ?? "",
            endTime: s.endTime ?? "",
            hours: hoursInput(s.plannedHours),
          }
        : null,
    };
  });

  const branches: BranchWithTemplatesOption[] = data.branches.map((b) => ({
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

  const restDays = initial
    .filter((d) => !d.locked && d.plan?.status === "day_off")
    .map((d) => ({ dateISO: d.dateISO, label: d.label }));

  // La semana pertenece al mes de su jueves; si ya es la última, propone el mes siguiente.
  const thursday = days[3];
  const endOfMonth = (offset: number) =>
    new Date(Date.UTC(thursday.getUTCFullYear(), thursday.getUTCMonth() + 1 + offset, 0));
  const defaultRepeat = endOfMonth(0) > sunday ? endOfMonth(0) : endOfMonth(1);
  const weekHref = (d: Date) =>
    `/planning/week?employee=${employee.id}&date=${toDateInputValue(d)}`;
  // Al guardar cambian los turnos: se remonta el formulario con los datos nuevos.
  const version = days
    .map((d) => shiftByISO.get(toDateInputValue(d)))
    .map((s) => (s ? `${s.id}${s.updatedAt.getTime()}` : "-"))
    .join("|");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href={`/planning?month=${thursday.getUTCMonth() + 1}&year=${thursday.getUTCFullYear()}`}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" /> Plan del mes
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{employee.fullName}</h1>
          <p className="text-sm text-muted-foreground">
            {employee.branch.name} ·{" "}
            <Link
              href={`/employees/${employee.id}#schedule`}
              className="underline underline-offset-2 hover:text-foreground"
            >
              Ver régimen horario
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" asChild title="Semana anterior">
            <Link href={weekHref(addDays(monday, -7))} aria-label="Semana anterior">
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <span className="rounded-lg border border-border bg-secondary/60 px-3 py-1.5 text-xs font-semibold">
            {formatDate(monday).slice(0, 5)} al {formatDate(sunday)}
          </span>
          <Button variant="outline" size="icon" asChild title="Semana siguiente">
            <Link href={weekHref(addDays(monday, 7))} aria-label="Semana siguiente">
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Turnos de la semana</CardTitle>
          <CardDescription>
            Elegí el turno de cada día. Para otro horario o sucursal usá “Horario /
            sucursal”.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WeekPlanForm
            key={`${toDateInputValue(monday)}|${version}`}
            employeeId={employee.id}
            homeBranchId={employee.branchId}
            weekStartISO={toDateInputValue(monday)}
            nextMondayISO={toDateInputValue(addDays(monday, 7))}
            defaultRepeatISO={toDateInputValue(defaultRepeat)}
            maxRepeatISO={toDateInputValue(addDays(monday, 92))}
            days={initial}
            branches={branches}
            fallback={{
              label: employee.defaultShift ?? "Trabaja",
              hours: employee.defaultHours ? hoursInput(employee.defaultHours) : "7",
            }}
            workISOAround={data.shifts
              .filter((s) => s.status === "work" && (s.date < monday || s.date > sunday))
              .map((s) => toDateInputValue(s.date))}
            coveredByOthers={data.coveredByOthers}
          />
        </CardContent>
      </Card>

      {restDays.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Mover un franco</CardTitle>
            <CardDescription>
              Trabaja el día que tenía libre y descansa en el que elijas, aunque sea de otra
              semana. No suma ni descuenta horas a compensar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MoveRestForm
              key={`${toDateInputValue(monday)}|${version}`}
              employeeId={employee.id}
              restDays={restDays}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
