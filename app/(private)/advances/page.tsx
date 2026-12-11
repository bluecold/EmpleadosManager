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
import { listEmployees } from "@/lib/services/employees.service";
import {
  computePeriodAdvanceTotals,
  getAdvance,
  listAdvances,
  summarizeAdvances,
} from "@/lib/services/advances.service";
import type { AdvanceType } from "@prisma/client";
import { cn } from "@/lib/utils";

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
  const month = monthParam && /^\d{1,2}$/.test(monthParam) ? Math.min(12, Math.max(1, Number(monthParam))) : today.getUTCMonth() + 1;
  const year = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : today.getUTCFullYear();

  const typeFilter = (
    ["advance", "performance_bonus", "other_addition", "other_deduction"].includes(type ?? "")
      ? type
      : undefined
  ) as AdvanceType | undefined;

  // Un solo query para los movimientos del período: los totales globales y los
  // filtros se calculan en memoria (evita 2 queries a la misma tabla).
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

  // Agrupar por empleado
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
      <span className={add ? "font-medium text-emerald-700" : "font-medium text-red-700"}>
        {add ? "+" : "−"} {formatARS(r.amount)}
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Adelantos y bonos</h1>
        <p className="text-sm text-muted-foreground">
          Vales, bonos por desempeño y otros conceptos del período. Se descuentan o suman
          solos en la liquidación del mes.
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-6">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="month">Mes</Label>
              <Select id="month" name="month" defaultValue={String(month)} className="w-36">
                {MONTH_LABELS.map((label, i) => (
                  <option key={label} value={i + 1}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="year">Año</Label>
              <Select id="year" name="year" defaultValue={String(year)} className="w-24">
                {[year - 1, year, year + 1].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="employee">Empleado</Label>
              <Select id="employee" name="employee" defaultValue={employee ?? ""} className="w-48">
                <option value="">Todos</option>
                {employeesRes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="type">Tipo</Label>
              <Select id="type" name="type" defaultValue={type ?? ""} className="w-44">
                <option value="">Todos</option>
                {(Object.keys(ADVANCE_TYPE_LABELS) as AdvanceType[]).map((t) => (
                  <option key={t} value={t}>
                    {ADVANCE_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">Ir</Button>
          </form>

          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" asChild title="Mes anterior">
              <Link href={periodHref(prev)} aria-label="Mes anterior">
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/advances?month=${today.getUTCMonth() + 1}&year=${today.getUTCFullYear()}`}>
                Mes actual
              </Link>
            </Button>
            <Button variant="outline" size="icon" asChild title="Mes siguiente">
              <Link href={periodHref(next)} aria-label="Mes siguiente">
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <span className="text-sm font-medium">
            {MONTH_LABELS[month - 1]} {year}
          </span>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-muted-foreground">Adelantos / vales</p>
            <p className="text-lg font-bold text-red-700 tabular-nums">− {formatARS(totals.byType.advance)}</p>
            <p className="text-xs text-muted-foreground tabular-nums">{totals.counts.advance} movimientos</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-muted-foreground">Bonos por desempeño</p>
            <p className="text-lg font-bold text-emerald-700 tabular-nums">+ {formatARS(totals.byType.performance_bonus)}</p>
            <p className="text-xs text-muted-foreground tabular-nums">{totals.counts.performance_bonus} movimientos</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-muted-foreground">Otras sumas / descuentos</p>
            <p className="text-lg font-bold tabular-nums">
              <span className="text-emerald-700">+ {formatARS(totals.byType.other_addition)}</span>
              {" · "}
              <span className="text-red-700">− {formatARS(totals.byType.other_deduction)}</span>
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {totals.counts.other_addition + totals.counts.other_deduction} movimientos
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-muted-foreground">Neto variable del período</p>
            <p
              className={cn(
                "text-lg font-bold tabular-nums",
                totals.netVariable.startsWith("-") ? "text-red-700" : "text-emerald-700",
              )}
            >
              {formatARS(totals.netVariable)}
            </p>
            <p className="text-xs text-muted-foreground">Suma − descuenta en liquidación</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {editing ? "Editar concepto" : "Carga rápida"}
          </CardTitle>
          <CardDescription>
            Pensado para cargar en el momento desde el celular: empleado, tipo y monto.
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
              No hay conceptos cargados para {MONTH_LABELS[month - 1]} {year} con estos filtros.
            </CardContent>
          </Card>
        ) : (
          [...groups.entries()].map(([employeeId, rows]) => {
            const first = rows[0];
            const summary = summarizeAdvances(rows);
            return (
              <Card key={employeeId}>
                <CardHeader className="pb-3">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    {first.employee.fullName}
                    <Badge variant="secondary">{first.employee.branch.name}</Badge>
                  </CardTitle>
                  <CardDescription>
                    Suma {formatARS(summary.additions)} · Descuenta {formatARS(summary.deductions)} ·
                    Neto variable {formatARS(summary.net)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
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
                          <TableCell className="whitespace-nowrap">{formatDate(r.date)}</TableCell>
                          <TableCell>
                            <Badge
                              variant={isAdvanceAddition(r.type) ? "success" : "warning"}
                              className={cn(!isAdvanceAddition(r.type) && "bg-red-100 text-red-800")}
                            >
                              {ADVANCE_TYPE_LABELS[r.type]}
                            </Badge>
                            {r.description && (
                              <span className="block text-xs text-muted-foreground">{r.description}</span>
                            )}
                          </TableCell>
                          <TableCell>{RECORD_PAYMENT_METHOD_LABELS[r.paymentMethod]}</TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums">{signed(r)}</TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="sm" asChild>
                                <Link href={`/advances?month=${month}&year=${year}&edit=${r.id}`}>
                                  <Pencil className="size-4" /> Editar
                                </Link>
                              </Button>
                              <ConfirmForm
                                action={deleteAdvanceAction.bind(null, r.id)}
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
                                  <Trash2 className="size-4" />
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
