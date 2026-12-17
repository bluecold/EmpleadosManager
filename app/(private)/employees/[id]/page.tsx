import {
  ArrowLeft,
  CalendarClock,
  Clock,
  History,
  MessageCircle,
  PiggyBank,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  deactivateEmployeeAction,
  reactivateEmployeeAction,
} from "@/actions/employees.actions";
import { deleteWorkScheduleAction } from "@/actions/planning.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import { EmployeeForm } from "@/components/forms/employee-form";
import { SalaryRaiseForm } from "@/components/forms/salary-raise-form";
import {
  CompensatoryActionsForm,
  WorkScheduleForm,
} from "@/components/forms/work-schedule-form";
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
import { CopyButton } from "@/components/ui/copy-button";
import { EmployeeAvatar } from "@/components/ui/employee-avatar";
import { Input } from "@/components/ui/input";
import { KpiCard } from "@/components/ui/kpi-card";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { normalizeWeeklyPattern, resolveEffectiveSchedule } from "@/domain/schedules";
import { seniorityYears, suggestedVacationDays } from "@/domain/vacation";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate, toDateInputValue, todayDbDate } from "@/lib/dates";
import {
  PAYMENT_METHOD_LABELS,
  PAY_TYPE_LABELS,
  ROLE_LABELS,
  SCHEDULE_KIND_LABELS,
  UTC_WEEKDAY_SHORT,
} from "@/lib/labels";
import { formatAmountInput, formatARS } from "@/lib/money";
import { listBranches } from "@/lib/services/branches.service";
import { getEmployee } from "@/lib/services/employees.service";
import {
  getEmployeeCompensatoryBalance,
  listBranchShiftTemplates,
} from "@/lib/services/planning.service";
import { whatsappLink } from "@/lib/validation";

export const dynamic = "force-dynamic";

function summarizeSchedulePattern(s: {
  kind: "fixed_weekly" | "rotating_6x1";
  dailyHours: { toString(): string };
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  restWeekday: number;
  weeklyPattern: unknown;
}): string {
  if (s.kind === "rotating_6x1") {
    const time = s.startTime && s.endTime ? ` (${s.startTime}–${s.endTime})` : "";
    return `6×1 · ${formatAmountInput(s.dailyHours)} hs/día${time} · Franco base: ${UTC_WEEKDAY_SHORT[s.restWeekday]}`;
  }
  const pat = normalizeWeeklyPattern(s.weeklyPattern, s.dailyHours.toString());
  const parts = [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => pat[String(d)]?.work)
    .map((d) => {
      const day = pat[String(d)];
      const label = day.shiftLabel ? ` ${day.shiftLabel}` : "";
      return `${UTC_WEEKDAY_SHORT[d]}${label} ${formatAmountInput(day.hours)}h`;
    });
  return parts.length > 0 ? parts.join(" · ") : "Sin días asignados";
}

export default async function EmployeeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  const { saved, error } = await searchParams;
  const [employee, branches, compSummary] = await Promise.all([
    getEmployee(id),
    listBranches(),
    getEmployeeCompensatoryBalance(id),
  ]);
  if (!employee) notFound();
  const shiftTemplates = await listBranchShiftTemplates(employee.branchId);

  const today = todayDbDate();
  const todayISO = toDateInputValue(today);
  const wa = employee.phone ? whatsappLink(employee.phone) : null;
  const vacationSuggestion = suggestedVacationDays(employee.hireDate);
  const activeSchedule = resolveEffectiveSchedule(employee.workSchedules, today);
  const compNum = Number(compSummary.balanceHours);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <EmployeeAvatar name={employee.fullName} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {employee.fullName}
              </h1>
              {employee.active ? (
                <Badge variant="success" dot>
                  Activo
                </Badge>
              ) : (
                <Badge variant="secondary" dot>
                  Inactivo
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">DNI {employee.dni}</span> ·{" "}
              {employee.branch.name} · {ROLE_LABELS[employee.role]} ·{" "}
              {PAY_TYPE_LABELS[employee.payType]}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/employees">
              <ArrowLeft className="size-4" aria-hidden="true" /> Legajos
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/planning">Planificación mensual</Link>
          </Button>
          {wa && (
            <Button variant="outline" size="sm" asChild>
              <a href={wa} target="_blank" rel="noreferrer">
                <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
              </a>
            </Button>
          )}
        </div>
      </div>

      <PageMessages saved={saved} error={error} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Ingreso y antigüedad"
          accent="slate"
          icon={<CalendarClock />}
          value={formatDate(employee.hireDate)}
          hint={`${seniorityYears(employee.hireDate)} años · ${vacationSuggestion} días vac. LCT`}
        />
        <KpiCard
          label="Remuneración actual"
          accent="jade"
          value={
            <>
              {formatARS(employee.baseRate)}
              <span className="font-sans text-xs font-normal text-muted-foreground">
                {" "}
                {employee.payType === "monthly" ? "/mes" : "/hora"}
              </span>
            </>
          }
          hint={`Cobro: ${PAYMENT_METHOD_LABELS[employee.preferredPaymentMethod]}`}
        />
        <KpiCard
          label="Saldo horas / francos"
          accent={compNum > 0 ? "amber" : compNum < 0 ? "crimson" : "emerald"}
          valueTone={compNum > 0 ? "amber" : compNum < 0 ? "crimson" : "default"}
          icon={<History />}
          value={`${compNum > 0 ? "+" : ""}${formatAmountInput(compSummary.balanceHours)} hs`}
          hint={
            compNum > 0
              ? "A favor del empleado para compensar"
              : compNum < 0
                ? "Horas tomadas por adelantado"
                : "Sin francos pendientes"
          }
        />
        <KpiCard
          label="Alias / CBU"
          accent="slate"
          mono={false}
          value={
            <span className="flex items-center gap-1 text-base font-medium">
              <span className="select-all break-all font-mono text-sm">
                {employee.paymentAlias ?? "—"}
              </span>
              {employee.paymentAlias && (
                <CopyButton
                  text={employee.paymentAlias}
                  label={`Copiar alias de ${employee.fullName}`}
                />
              )}
            </span>
          }
          hint={`${employee.phone ?? "Sin teléfono"} · ${employee.address ?? "Sin dirección"}`}
        />
      </div>

      {/* Régimen horario con vigencia histórica */}
      <Card id="schedule">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="size-4 text-primary" aria-hidden="true" /> Régimen horario
            y cambios de jornada
          </CardTitle>
          <CardDescription>
            Si el empleado cambia de carga horaria de un mes a otro (ej. de 4 hs a 6 hs
            diarias), agregá un nuevo régimen con su fecha de vigencia: los meses
            anteriores conservan el esquema previo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <WorkScheduleForm
            employeeId={employee.id}
            defaultRole={employee.role}
            todayISO={todayISO}
            shifts={shiftTemplates.map((t) => ({
              id: t.id,
              name: t.name,
              startTime: t.startTime,
              endTime: t.endTime,
              hours: String(Number(t.hours.toString())).replace(".", ","),
              daysOfWeek: t.daysOfWeek,
            }))}
          />

          {employee.workSchedules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no tiene un régimen horario detallado. Mientras tanto se usa su
              turno/horas base ({employee.defaultShift ?? "sin turno"} ·{" "}
              {employee.defaultHours
                ? `${formatAmountInput(employee.defaultHours)} hs`
                : "sin horas"}
              ).
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vigente desde</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Detalle semanal</TableHead>
                  <TableHead>Nota</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employee.workSchedules.map((ws) => {
                  const isCurrent = activeSchedule?.id === ws.id;
                  const isFuture = ws.effectiveFrom > today;
                  return (
                    <TableRow key={ws.id}>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        {formatDate(ws.effectiveFrom)}
                        {isCurrent && (
                          <Badge variant="success" className="ml-2">
                            Vigente
                          </Badge>
                        )}
                        {isFuture && (
                          <Badge variant="warning" className="ml-2">
                            Próximo
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {SCHEDULE_KIND_LABELS[ws.kind]}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {summarizeSchedulePattern(ws)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {ws.notes ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <ConfirmForm
                          action={deleteWorkScheduleAction.bind(
                            null,
                            employee.id,
                            ws.id,
                          )}
                          confirmLabel="Eliminar"
                          message={`¿Eliminar el régimen horario vigente desde ${formatDate(ws.effectiveFrom)}?`}
                        >
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            aria-label="Eliminar régimen horario"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </ConfirmForm>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Banco de horas / francos a compensar */}
      <Card id="compensatory">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PiggyBank className="size-4 text-primary" aria-hidden="true" /> Banco de
            horas y francos a compensar
          </CardTitle>
          <CardDescription>
            Acumulado por trabajar en francos u horas adicionales:{" "}
            <strong className="font-mono text-foreground">
              +{formatAmountInput(compSummary.totalBanked)} hs
            </strong>{" "}
            · Tomado en francos compensatorios:{" "}
            <strong className="font-mono text-foreground">
              −{formatAmountInput(compSummary.totalCompensated)} hs
            </strong>{" "}
            · Ajustes/liquidaciones:{" "}
            <strong className="font-mono text-foreground">
              {formatAmountInput(compSummary.totalAdjusted)} hs
            </strong>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CompensatoryActionsForm
            employeeId={employee.id}
            balanceHours={compSummary.balanceHours}
            todayISO={todayISO}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos del legajo</CardTitle>
          <CardDescription>
            Si cambiás el valor hora / sueldo, registrá fecha y nota: queda asentado en
            el historial salarial automáticamente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EmployeeForm
            branches={branches.map((b) => ({ id: b.id, name: b.name }))}
            initial={{
              id: employee.id,
              fullName: employee.fullName,
              dni: employee.dni,
              phone: employee.phone ?? "",
              birthDate: toDateInputValue(employee.birthDate),
              address: employee.address ?? "",
              hireDate: toDateInputValue(employee.hireDate),
              terminationDate: toDateInputValue(employee.terminationDate),
              branchId: employee.branchId,
              role: employee.role,
              payType: employee.payType,
              baseRate: formatAmountInput(employee.baseRate),
              paymentAlias: employee.paymentAlias ?? "",
              preferredPaymentMethod: employee.preferredPaymentMethod,
              defaultShift: employee.defaultShift ?? "",
              defaultHours: employee.defaultHours
                ? formatAmountInput(employee.defaultHours)
                : "",
              active: employee.active,
            }}
          />
        </CardContent>
      </Card>

      <Card id="salary">
        <CardHeader>
          <CardTitle className="text-base">
            Valor hora / sueldo e historial de aumentos
          </CardTitle>
          <CardDescription>
            Actual:{" "}
            <span className="font-mono font-medium text-foreground">
              {formatARS(employee.baseRate)}
            </span>{" "}
            {employee.payType === "monthly" ? "por mes" : "por hora"}. Cada negociación
            salarial se guarda con su fecha y rige completa desde la próxima liquidación.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <SalaryRaiseForm
            employeeId={employee.id}
            payTypeLabel={
              employee.payType === "monthly"
                ? "Monto mensual en $."
                : "Valor por hora en $."
            }
          />
          {employee.salaryHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Sin aumentos registrados todavía. El valor inicial no cuenta como aumento.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Anterior</TableHead>
                  <TableHead>Nuevo</TableHead>
                  <TableHead>Nota</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employee.salaryHistory.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="font-mono text-xs">
                      {formatDate(h.effectiveDate)}
                    </TableCell>
                    <TableCell className="font-mono text-muted-foreground">
                      {formatARS(h.previousRate)}
                    </TableCell>
                    <TableCell className="font-mono font-semibold text-primary">
                      {formatARS(h.newRate)}
                    </TableCell>
                    <TableCell>{h.notes ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Estado del empleado</CardTitle>
          <CardDescription>
            Asistencia cargada: {employee._count.attendances} · Vacaciones:{" "}
            {employee._count.vacations} · Conceptos variables: {employee._count.advances} ·
            Liquidaciones: {employee._count.payrollItems}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/advances?employee=${employee.id}`}>
                Ver adelantos y bonos
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link
                href={`/attendance/record?employee=${employee.id}&date=${todayISO}&branch=${employee.branchId}`}
              >
                Cargar asistencia de hoy
              </Link>
            </Button>
          </div>
          {employee.active ? (
            <ConfirmForm
              action={deactivateEmployeeAction.bind(null, employee.id)}
              message={`¿Dar de baja a ${employee.fullName}? Dejará de aparecer en las liquidaciones futuras.`}
              confirmLabel="Dar de baja"
              className="flex flex-wrap items-end gap-3"
            >
              <div className="space-y-1">
                <Label htmlFor="terminationDate">Fecha de baja</Label>
                <Input
                  id="terminationDate"
                  name="terminationDate"
                  type="date"
                  defaultValue={todayISO}
                />
              </div>
              <Button type="submit" variant="destructive">
                <UserMinus className="size-4" aria-hidden="true" /> Dar de baja
              </Button>
            </ConfirmForm>
          ) : (
            <ConfirmForm
              action={reactivateEmployeeAction.bind(null, employee.id)}
              message={`¿Reactivar a ${employee.fullName}? Se borrará la fecha de baja registrada.`}
              confirmLabel="Reactivar"
              variant="primary"
            >
              <Button type="submit" variant="secondary">
                <UserPlus className="size-4" aria-hidden="true" /> Reactivar empleado
              </Button>
            </ConfirmForm>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
