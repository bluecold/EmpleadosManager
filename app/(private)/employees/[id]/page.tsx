import {
  CalendarClock,
  MessageCircle,
  PiggyBank,
  UserMinus,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  deactivateEmployeeAction,
  reactivateEmployeeAction,
} from "@/actions/employees.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import { EmployeeForm } from "@/components/forms/employee-form";
import { SalaryRaiseForm } from "@/components/forms/salary-raise-form";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { seniorityYears, suggestedVacationDays } from "@/domain/vacation";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate, toDateInputValue, todayDbDate } from "@/lib/dates";
import { PAYMENT_METHOD_LABELS, PAY_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { formatAmountInput, formatARS } from "@/lib/money";
import { listBranches } from "@/lib/services/branches.service";
import { getEmployee } from "@/lib/services/employees.service";
import { whatsappLink } from "@/lib/validation";

export const dynamic = "force-dynamic";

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
  const [employee, branches] = await Promise.all([
    getEmployee(id),
    listBranches(),
  ]);
  if (!employee) notFound();

  const wa = employee.phone ? whatsappLink(employee.phone) : null;
  const vacationSuggestion = suggestedVacationDays(employee.hireDate);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
            {employee.fullName}
            {employee.active ? (
              <Badge variant="success">Activo</Badge>
            ) : (
              <Badge variant="secondary">Inactivo</Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            DNI {employee.dni} · {employee.branch.name} · {ROLE_LABELS[employee.role]} ·{" "}
            {PAY_TYPE_LABELS[employee.payType]}
          </p>
        </div>
        {wa && (
          <Button variant="outline" asChild>
            <a href={wa} target="_blank" rel="noreferrer">
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          </Button>
        )}
      </div>

      <PageMessages saved={saved} error={error} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="space-y-1 pt-6 text-sm">
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <CalendarClock className="size-4" /> Ingreso / antigüedad
            </p>
            <p className="font-medium">{formatDate(employee.hireDate)}</p>
            <p className="text-muted-foreground">
              {seniorityYears(employee.hireDate)} años
              {employee.terminationDate && ` · baja ${formatDate(employee.terminationDate)}`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 pt-6 text-sm">
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <PiggyBank className="size-4" /> Vacaciones sugeridas
            </p>
            <p className="font-medium">{vacationSuggestion} días</p>
            <p className="text-muted-foreground">Referencia LCT según antigüedad</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 pt-6 text-sm">
            <p className="text-muted-foreground">Sueldo / valor hora actual</p>
            <p className="font-medium tabular-nums">
              {formatARS(employee.baseRate)}
              <span className="text-xs text-muted-foreground">
                {" "}
                {employee.payType === "monthly" ? "/mes" : "/hora"}
              </span>
            </p>
            <p className="text-muted-foreground">
              Cobro: {PAYMENT_METHOD_LABELS[employee.preferredPaymentMethod]}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 pt-6 text-sm">
            <p className="text-muted-foreground">Alias / CBU</p>
            <div className="flex items-center gap-1">
              <p className="select-all break-all font-medium">{employee.paymentAlias ?? "—"}</p>
              {employee.paymentAlias && (
                <CopyButton
                  text={employee.paymentAlias}
                  label={`Copiar alias de ${employee.fullName}`}
                />
              )}
            </div>
            <p className="text-muted-foreground">
              {employee.phone ?? "Sin teléfono"} · {employee.address ?? "Sin dirección"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos del legajo</CardTitle>
          <CardDescription>
            Si cambiás el sueldo/valor hora, registrá fecha y nota: queda asentado
            en el historial automáticamente.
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
              defaultHours: employee.defaultHours ? formatAmountInput(employee.defaultHours) : "",
              active: employee.active,
            }}
          />
        </CardContent>
      </Card>

      <Card id="salary">
        <CardHeader>
          <CardTitle className="text-base">Sueldo e historial de aumentos</CardTitle>
          <CardDescription>
            Actual: {formatARS(employee.baseRate)}{" "}
            {employee.payType === "monthly" ? "por mes" : "por hora"}. Cada aumento
            se guarda con fecha efectiva.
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
              Sin aumentos registrados todavía. El sueldo inicial no cuenta como aumento.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha efectiva</TableHead>
                  <TableHead>Anterior</TableHead>
                  <TableHead>Nuevo</TableHead>
                  <TableHead>Nota</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employee.salaryHistory.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>{formatDate(h.effectiveDate)}</TableCell>
                    <TableCell className="tabular-nums">{formatARS(h.previousRate)}</TableCell>
                    <TableCell className="font-medium tabular-nums">{formatARS(h.newRate)}</TableCell>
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
              <Link href={`/advances?employee=${employee.id}`}>Ver adelantos y bonos</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/attendance/record?employee=${employee.id}&date=${toDateInputValue(todayDbDate())}&branch=${employee.branchId}`}>
                Cargar asistencia de hoy
              </Link>
            </Button>
          </div>
          {employee.active ? (
            <ConfirmForm
              action={deactivateEmployeeAction.bind(null, employee.id)}
              message={`¿Dar de baja a ${employee.fullName}? Deja de aparecer en las liquidaciones futuras.`}
              className="flex flex-wrap items-end gap-3"
            >
              <div className="space-y-1">
                <Label htmlFor="terminationDate">Fecha de baja</Label>
                <Input
                  id="terminationDate"
                  name="terminationDate"
                  type="date"
                  defaultValue={toDateInputValue(todayDbDate())}
                />
              </div>
              <Button type="submit" variant="destructive">
                <UserMinus className="size-4" /> Dar de baja
              </Button>
            </ConfirmForm>
          ) : (
            <ConfirmForm
              action={reactivateEmployeeAction.bind(null, employee.id)}
              message={`¿Reactivar a ${employee.fullName}? Se borra la fecha de baja.`}
            >
              <Button type="submit" variant="secondary">
                <UserPlus className="size-4" /> Reactivar empleado
              </Button>
            </ConfirmForm>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
