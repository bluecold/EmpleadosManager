import { Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { deleteAttendanceAction } from "@/actions/attendance.actions";
import { AttendanceForm } from "@/components/forms/attendance-form";
import { ConfirmForm } from "@/components/forms/confirm-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAttendanceAccess } from "@/lib/auth-guard";
import { formatDate, parseDateInput, toDateInputValue, todayDbDate } from "@/lib/dates";
import { formatAmountInput } from "@/lib/money";
import { listActiveBranches } from "@/lib/services/branches.service";
import { listEmployees } from "@/lib/services/employees.service";
import { getAttendance } from "@/lib/services/attendance.service";
import { listHolidaysBetween } from "@/lib/services/holidays.service";
import { startOfWeekMonday } from "@/domain/week";

export const dynamic = "force-dynamic";

export default async function AttendanceRecordPage({
  searchParams,
}: {
  searchParams: Promise<{
    id?: string;
    employee?: string;
    date?: string;
    branch?: string;
    week?: string;
  }>;
}) {
  const ctx = await requireAttendanceAccess();
  const isManager = ctx.role === "branch_manager";
  const branchScope = isManager ? (ctx.branchId ?? undefined) : undefined;
  const { id, employee, date: dateParam, branch, week } = await searchParams;
  const parsedDateParam = parseDateInput(dateParam) ?? todayDbDate();

  const [branchesAll, employeesRes, record, initialHolidays] = await Promise.all([
    listActiveBranches(),
    listEmployees({ status: "active", branchId: branchScope }),
    id ? getAttendance(id) : Promise.resolve(null),
    id ? Promise.resolve(null) : listHolidaysBetween(parsedDateParam, parsedDateParam),
  ]);

  const branches = branchScope
    ? branchesAll.filter((b) => b.id === branchScope)
    : branchesAll;

  const weekStart = startOfWeekMonday(parseDateInput(week) ?? todayDbDate());
  const weekISO = toDateInputValue(weekStart);
  const gridBranchId = branchScope
    ? branchScope
    : (branches.find((b) => b.id === branch)?.id ?? branches[0]?.id ?? "");

  if (id && !record) notFound();
  if (
    record &&
    branchScope &&
    record.branchId !== branchScope &&
    record.employee.branchId !== branchScope
  ) {
    notFound();
  }

  const date = record ? record.date : parsedDateParam;
  const holidaysOnDate =
    initialHolidays ?? (await listHolidaysBetween(date, date));

  const employeeOptions = employeesRes.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    payType: e.payType,
    branchId: e.branchId,
    defaultShift: e.defaultShift ?? "",
    defaultHours: e.defaultHours ? formatAmountInput(e.defaultHours) : "",
  }));
  // Si se edita un registro histórico de un empleado ya dado de baja, incluirlo en el selector.
  if (record && !employeeOptions.some((e) => e.id === record.employeeId)) {
    employeeOptions.push({
      id: record.employee.id,
      fullName: `${record.employee.fullName} (baja)`,
      payType: record.employee.payType,
      branchId: record.employee.branchId,
      defaultShift: record.employee.defaultShift ?? "",
      defaultHours: record.employee.defaultHours
        ? formatAmountInput(record.employee.defaultHours)
        : "",
    });
  }

  const initialEmployeeId = record?.employeeId ?? employee ?? "";
  const initialEmployee = employeeOptions.find((e) => e.id === initialEmployeeId);

  const initial = record
    ? {
        recordId: record.id,
        employeeId: record.employeeId,
        branchId: record.branchId,
        date: toDateInputValue(record.date),
        shiftLabel: record.shiftLabel ?? "",
        status: record.status === "vacation" ? "day_off" : record.status,
        hoursWorked: record.hoursWorked ? formatAmountInput(record.hoursWorked) : "",
        lateMinutes: record.lateMinutes,
        isHoliday: record.isHoliday,
        holidayFraction: record.holidayFraction.toString(),
        notes: record.notes ?? "",
        attachmentName: record.attachmentName,
      }
    : {
        employeeId: initialEmployeeId,
        branchId: branchScope ?? initialEmployee?.branchId ?? gridBranchId,
        date: toDateInputValue(date),
        shiftLabel: initialEmployee?.defaultShift ?? "",
        status: "worked",
        hoursWorked:
          initialEmployee?.payType === "hourly" && initialEmployee.defaultHours
            ? initialEmployee.defaultHours
            : "",
        lateMinutes: 0,
        isHoliday: holidaysOnDate.length > 0,
        holidayFraction: "1",
        notes: "",
        attachmentName: null,
      };

  const title = record ? "Editar registro del día" : "Cargar registro del día";
  const subtitle = record
    ? `${record.employee.fullName} · ${formatDate(record.date)}`
    : formatDate(date);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {subtitle}
            {holidaysOnDate.length > 0 &&
              ` · Feriado: ${holidaysOnDate.map((h) => h.name).join(" · ")}`}
          </p>
        </div>
        {record && (
          <ConfirmForm
            action={deleteAttendanceAction.bind(null, record.id)}
            message="¿Eliminar este registro? El día vuelve a quedar sin cargar en la grilla."
          >
            <input type="hidden" name="branchId" value={gridBranchId} />
            <input type="hidden" name="weekStart" value={weekISO} />
            <Button type="submit" variant="destructive">
              <Trash2 className="size-4" /> Eliminar registro
            </Button>
          </ConfirmForm>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Parte diario</CardTitle>
          <CardDescription>
            Cargá acá solo las novedades: franco, falta, llegada tarde, cobertura en otra
            sucursal u horas del personal por hora. Si el empleado está de vacaciones ese
            día, el guardado lo va a rechazar (corregí el registro en Vacaciones).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AttendanceForm
            employees={employeeOptions}
            branches={branches}
            initial={initial}
            isHolidayOnDate={holidaysOnDate.length > 0}
            gridBranchId={gridBranchId}
            weekStart={weekISO}
            lockBranch={isManager}
          />
          <p className="pt-4 text-sm text-muted-foreground">
            <Link href="/vacations" className="underline">
              Ir al módulo de vacaciones
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
