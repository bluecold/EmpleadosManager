import type { AdvanceType } from "@prisma/client";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";

import { deleteAdvanceAction } from "@/actions/advances.actions";
import { AdvanceForm } from "@/components/forms/advance-form";
import { ConfirmForm } from "@/components/forms/confirm-form";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate, toDateInputValue, todayDbDate } from "@/lib/dates";
import {
  ADVANCE_TYPE_LABELS,
  MONTH_LABELS,
  RECORD_PAYMENT_METHOD_LABELS,
  isAdvanceAddition,
} from "@/lib/labels";
import { formatAmountInput, formatARS } from "@/lib/money";
import {
  computePeriodAdvanceTotals,
  getAdvance,
  listAdvances,
  summarizeAdvances,
} from "@/lib/services/advances.service";
import { listEmployees } from "@/lib/services/employees.service";

export const dynamic = "force-dynamic";

function periodAfter(month: number, year: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
}

export default async function AdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    year?: string;
    employee?: string;
    type?: string;
    edit?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  const { month: monthParam, year: yearParam, employee, type, edit, saved, error } =
    await searchParams;
  await requireAdminPage();

  const today = todayDbDate();
  const month =
    monthParam && /^\d{1,2}$/.test(monthParam)
      ? Math.min(12, Math.max(1, Number(monthParam)))
      : today.getUTCMonth() + 1;
  const year =
    yearParam && /^\d{4}$/.test(yearParam)
      ? Number(yearParam)
      : today.getUTCFullYear();

  const typeFilter = (
    ["advance", "performance_bonus", "other_addition", "other_deduction"].includes(
      type ?? "",
    )
      ? type
      : undefined
  ) as AdvanceType | undefined;

  const [employeesRes, periodRecords] = await Promise.all([
    listEmployees({ status: "active" }),
    listAdvances({ periodMonth: month, periodYear: year }),
  ]);
  const totals = computePeriodAdvanceTotals(periodRecords);
  const records = periodRecords.filter(
    (r) =>
      (!employee || r.employeeId === employee) &&
      (!typeFilter || r.type === typeFilter),
  );
  const editing = edit
    ? (periodRecords.find((r) => r.id === edit) ?? (await getAdvance(edit)))
    : null;

  const prev = periodAfter(month, year, -1);
  const next = periodAfter(month, year, 1);
  const periodHref = (p: { month: number; year: number }) =>
    `/advances?month=${p.month}&year=${p.year}`;

  const groups = new Map<string, typeof records>();
  for (const r of records) {
    const list = groups.get(r.employeeId) ?? [];
    list.push(r);
    groups.set(r.employeeId, list);
  }

  const defaultDate =
    today.getUTCMonth() + 1 === month && today.getUTCFullYear() === year
      ? toDateInputValue(today)
      : toDateInputValue(new Date(Date.UTC(year, month - 1, 1)));

  const signed = (r: (typeof records)[number]) => {
    const add = isAdvanceAddition(r.type);
    return (
      <span
        className={
          add
            ? "font-mono font-semibold text-emerald-700"
            : "font-mono font-semibold text-red-700"
        }
      >
        {add ? "+" : "−"} {formatARS(r.amount)}
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Adelantos y bonos</h1>
        <p className="text-sm text-muted-foreground">
          Vales, bonos por desempeño y otros conceptos del período. Impactan
          automáticamente en la liquidación mensual.
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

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
                {[year - 1, year, year + 1].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="employee" className="text-xs text-muted-foreground">
                Empleado
              </Label>
              <Select
                id="employee"
                name="employee"
                defaultValue={employee ?? ""}
                className="w-48"
              >
                <option value="">Todos</option>
                {employeesRes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="type" className="text-xs text-muted-foreground">
                Tipo
              </Label>
              <Select
                id="type"
                name="type"
                defaultValue={type ?? ""}
                className="w-44"
              >
                <option value="">Todos</option>
                {(Object.keys(ADVANCE_TYPE_LABELS) as AdvanceType[]).map((t) => (
                  <option key={t} value={t}>
                    {ADVANCE_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">
              Filtrar
            </Button>
          </form>

          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-border bg-secondary/50 px-3 py-1.5 text-xs font-medium">
              {MONTH_LABELS[month - 1]} {year}
            </span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" asChild title="Mes anterior">
                <Link href={periodHref(prev)} aria-label="Mes anterior">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link
                  href={`/advances?month=${today.getUTCMonth() + 1}&year=${today.getUTCFullYear()}`}
                >
                  Actual
                </Link>
              </Button>
              <Button variant="outline" size="icon" asChild title="Mes siguiente">
                <Link href={periodHref(next)} aria-label="Mes siguiente">
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Adelantos / vales"
          accent="crimson"
          valueTone="crimson"
          value={`− ${formatARS(totals.byType.advance)}`}
          hint={`${totals.counts.advance} movimientos`}
        />
        <KpiCard
          label="Bonos por desempeño"
          accent="emerald"
          valueTone="emerald"
          value={`+ ${formatARS(totals.byType.performance_bonus)}`}
          hint={`${totals.counts.performance_bonus} movimientos`}
        />
        <KpiCard
          label="Otras sumas / descuentos"
          accent="slate"
          value={
            <span className="text-base sm:text-lg">
              <span className="text-emerald-700">
                + {formatARS(totals.byType.other_addition)}
              </span>
              <span className="text-muted-foreground"> · </span>
              <span className="text-red-700">
                − {formatARS(totals.byType.other_deduction)}
              </span>
            </span>
          }
          hint={`${totals.counts.other_addition + totals.counts.other_deduction} movimientos`}
        />
        <KpiCard
          label="Neto variable del período"
          accent={totals.netVariable.startsWith("-") ? "crimson" : "jade"}
          valueTone={totals.netVariable.startsWith("-") ? "crimson" : "emerald"}
          value={formatARS(totals.netVariable)}
          hint="Impacto neto en liquidación"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {editing ? "Editar concepto" : "Carga rápida"}
          </CardTitle>
          <CardDescription>
            Pensado para registrar en el momento: empleado, concepto y monto.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdvanceForm
            employees={employeesRes.map((e) => ({
              id: e.id,
              fullName: e.fullName,
              branchName: e.branch.name,
            }))}
            defaultDate={defaultDate}
            defaultEmployeeId={employee}
            initial={
              editing
                ? {
                    id: editing.id,
                    employeeId: editing.employeeId,
                    type: editing.type,
                    amount: formatAmountInput(editing.amount),
                    date: toDateInputValue(editing.date),
                    paymentMethod: editing.paymentMethod,
                    description: editing.description ?? "",
                  }
                : null
            }
          />
        </CardContent>
      </Card>

      <div className="space-y-4">
        {records.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-sm text-muted-foreground">
              No hay conceptos cargados para {MONTH_LABELS[month - 1]} {year} con estos
              filtros.
            </CardContent>
          </Card>
        ) : (
          [...groups.entries()].map(([employeeId, rows]) => {
            const first = rows[0];
            const summary = summarizeAdvances(rows);
            return (
              <Card key={employeeId} className="overflow-hidden">
                <CardHeader className="border-b border-border/70 pb-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <EmployeeAvatar name={first.employee.fullName} size="md" />
                      <div>
                        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                          <Link
                            href={`/employees/${employeeId}`}
                            className="hover:text-primary hover:underline"
                          >
                            {first.employee.fullName}
                          </Link>
                          <Badge variant="secondary">
                            {first.employee.branch.name}
                          </Badge>
                        </CardTitle>
                        <CardDescription className="font-mono text-xs">
                          Suma {formatARS(summary.additions)} · Descuenta{" "}
                          {formatARS(summary.deductions)} · Neto{" "}
                          {formatARS(summary.net)}
                        </CardDescription>
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Concepto</TableHead>
                        <TableHead>Medio</TableHead>
                        <TableHead className="text-right">Monto</TableHead>
                        <TableHead className="text-right">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="whitespace-nowrap font-mono text-xs">
                            {formatDate(r.date)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={isAdvanceAddition(r.type) ? "success" : "danger"}
                            >
                              {ADVANCE_TYPE_LABELS[r.type]}
                            </Badge>
                            {r.description && (
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {r.description}
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            {RECORD_PAYMENT_METHOD_LABELS[r.paymentMethod]}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            {signed(r)}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="sm" asChild>
                                <Link
                                  href={`/advances?month=${month}&year=${year}&edit=${r.id}`}
                                >
                                  <Pencil className="size-4" aria-hidden="true" /> Editar
                                </Link>
                              </Button>
                              <ConfirmForm
                                action={deleteAdvanceAction.bind(null, r.id)}
                                confirmLabel="Eliminar"
                                message={`¿Eliminar "${ADVANCE_TYPE_LABELS[r.type]}" de ${formatARS(r.amount)} para ${first.employee.fullName}?`}
                              >
                                <input type="hidden" name="month" value={month} />
                                <input type="hidden" name="year" value={year} />
                                <Button
                                  type="submit"
                                  variant="ghost"
                                  size="icon"
                                  className="text-destructive hover:text-destructive"
                                  aria-label="Eliminar concepto"
                                  title="Eliminar"
                                >
                                  <Trash2 className="size-4" aria-hidden="true" />
                                </Button>
                              </ConfirmForm>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
