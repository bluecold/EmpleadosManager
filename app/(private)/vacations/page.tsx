import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";

import { deleteVacationAction } from "@/actions/vacations.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import { VacationForm } from "@/components/forms/vacation-form";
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
import { requireAttendanceAccess } from "@/lib/auth-guard";
import { formatDate, toDateInputValue, todayDbDate } from "@/lib/dates";
import { listEmployees } from "@/lib/services/employees.service";
import {
  computeVacationSuggestions,
  getVacation,
  listVacations,
} from "@/lib/services/vacations.service";

export const dynamic = "force-dynamic";

export default async function VacationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    year?: string;
    employee?: string;
    edit?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  const ctx = await requireAttendanceAccess();
  const branchScope =
    ctx.role === "branch_manager" ? (ctx.branchId ?? undefined) : undefined;
  const { year: yearParam, employee, edit, saved, error } = await searchParams;
  const year =
    yearParam && /^\d{4}$/.test(yearParam)
      ? Number(yearParam)
      : todayDbDate().getUTCFullYear();

  const [yearRecordsRaw, employeesRes] = await Promise.all([
    listVacations({ year }),
    listEmployees({ status: "active", branchId: branchScope }),
  ]);
  const yearRecords = branchScope
    ? yearRecordsRaw.filter((v) => v.employee.branch.id === branchScope)
    : yearRecordsRaw;
  const suggestions = computeVacationSuggestions(year, employeesRes, yearRecords);
  const recordsAll = employee
    ? yearRecords.filter((v) => v.employeeId === employee)
    : yearRecords;
  const editingRaw = edit
    ? (yearRecords.find((v) => v.id === edit) ?? (await getVacation(edit)))
    : null;
  const editing =
    editingRaw && (!branchScope || editingRaw.employee.branch.id === branchScope)
      ? editingRaw
      : null;
  const today = todayDbDate();
  const years = [year - 1, year, year + 1];

  const suggestionsByEmployee: Record<
    string,
    { suggested: number; seniorityYears: number }
  > = {};
  for (const s of suggestions) {
    suggestionsByEmployee[s.employeeId] = {
      suggested: s.suggested,
      seniorityYears: s.seniorityYears,
    };
  }

  const statusOf = (start: Date, end: Date) => {
    if (start > today) return { label: "Próximas", variant: "secondary" as const };
    if (end >= today) return { label: "En curso", variant: "warning" as const };
    return { label: "Finalizadas", variant: "outline" as const };
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Vacaciones y licencias</h1>
        <p className="text-sm text-muted-foreground">
          Al registrar el período, esos días quedan bloqueados en la grilla de asistencia
          y el plus vacacional se calcula automáticamente en la liquidación del mes.
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {editing ? "Editar vacaciones" : "Registrar vacaciones"}
          </CardTitle>
          <CardDescription>
            Días corridos (incluye fines de semana), según referencia LCT.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <VacationForm
            employees={employeesRes.map((e) => ({
              id: e.id,
              fullName: e.fullName,
              hireDate: toDateInputValue(e.hireDate),
            }))}
            suggestions={suggestionsByEmployee}
            initial={
              editing
                ? {
                    id: editing.id,
                    employeeId: editing.employeeId,
                    startDate: toDateInputValue(editing.startDate),
                    endDate: toDateInputValue(editing.endDate),
                    notes: editing.notes ?? "",
                  }
                : null
            }
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-end justify-between gap-3 space-y-0 border-b border-border/70 pb-4">
            <div>
              <CardTitle className="text-base">Cupo por empleado</CardTitle>
              <CardDescription>{year} · días tomados recortados al año</CardDescription>
            </div>
            <form method="get" className="flex items-end gap-2">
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
              <Button type="submit" variant="outline" size="sm">
                Ver
              </Button>
            </form>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empleado</TableHead>
                  <TableHead>Sug.</TableHead>
                  <TableHead>Tom.</TableHead>
                  <TableHead>Resta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suggestions.map((s) => (
                  <TableRow key={s.employeeId}>
                    <TableCell>
                      <Link
                        href={`/vacations?year=${year}&employee=${s.employeeId}`}
                        className="font-medium hover:text-primary hover:underline"
                      >
                        {s.fullName}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {s.seniorityYears} años · ingr. {formatDate(s.hireDate)}
                      </p>
                    </TableCell>
                    <TableCell className="font-mono">{s.suggested}</TableCell>
                    <TableCell className="font-mono">{s.takenInYear}</TableCell>
                    <TableCell className="font-mono">
                      {s.remaining < 0 ? (
                        <Badge variant="warning">{s.remaining}</Badge>
                      ) : (
                        <span className="font-semibold">{s.remaining}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {employee && (
              <div className="border-t border-border/70 px-4 py-2.5 text-xs">
                <Link
                  href={`/vacations?year=${year}`}
                  className="font-medium text-primary hover:underline"
                >
                  Ver todos los empleados
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden lg:col-span-3">
          <CardHeader className="border-b border-border/70 pb-4">
            <CardTitle className="text-base">
              Registros {year}
              {employee
                ? ` · ${employeesRes.find((e) => e.id === employee)?.fullName ?? ""}`
                : ""}
            </CardTitle>
            <CardDescription>
              Períodos registrados que se cruzan con el año seleccionado.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {recordsAll.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                No hay vacaciones registradas para este criterio.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empleado</TableHead>
                    <TableHead>Desde</TableHead>
                    <TableHead>Hasta</TableHead>
                    <TableHead>Días</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recordsAll.map((v) => {
                    const st = statusOf(v.startDate, v.endDate);
                    return (
                      <TableRow key={v.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <EmployeeAvatar name={v.employee.fullName} size="sm" />
                            <div>
                              <span className="font-medium">
                                {v.employee.fullName}
                              </span>
                              {v.notes && (
                                <p className="text-xs text-muted-foreground">
                                  {v.notes}
                                </p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {formatDate(v.startDate)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {formatDate(v.endDate)}
                        </TableCell>
                        <TableCell className="font-mono font-medium">
                          {v.daysCount}
                        </TableCell>
                        <TableCell>
                          <Badge variant={st.variant} dot>
                            {st.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="sm" asChild>
                              <Link href={`/vacations?year=${year}&edit=${v.id}`}>
                                <Pencil className="size-4" aria-hidden="true" /> Editar
                              </Link>
                            </Button>
                            <ConfirmForm
                              action={deleteVacationAction.bind(null, v.id)}
                              confirmLabel="Eliminar"
                              message={`¿Eliminar las vacaciones de ${v.employee.fullName} del ${formatDate(v.startDate)} al ${formatDate(v.endDate)}? Esos días volverán a estar disponibles en la grilla.`}
                            >
                              <Button
                                type="submit"
                                variant="ghost"
                                size="icon"
                                className="text-destructive hover:text-destructive"
                                aria-label="Eliminar vacaciones"
                                title="Eliminar"
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </ConfirmForm>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
