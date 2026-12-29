import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronDown,
  FileText,
  Lock,
  RotateCcw,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  closePayrollAction,
  markFullyPaidAction,
  recalculatePayrollAction,
  resetItemPaymentsAction,
} from "@/actions/payroll.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import {
  ItemAdjustmentForm,
  PaymentForm,
  ReversePaymentForm,
} from "@/components/forms/payroll-forms";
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
import { requireAdminPage } from "@/lib/auth-guard";
import { formatTimestampDate, periodLabel } from "@/lib/dates";
import { PAYMENT_METHOD_LABELS, PAY_TYPE_LABELS } from "@/lib/labels";
import { formatAmountInput, formatARS, sumMoneyStrings } from "@/lib/money";
import { getPayrollById, listMissingSacMonths } from "@/lib/services/payroll.service";
import { getSettings } from "@/lib/services/settings.service";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const isZero = (v: { toString(): string }) => Number(v.toString()) === 0;

export default async function PayrollDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  const { saved, error } = await searchParams;
  const [payroll, settings] = await Promise.all([
    getPayrollById(id),
    getSettings(),
  ]);
  if (!payroll) notFound();

  const closed = payroll.status === "closed";
  const sacDue = settings.sacMonths.includes(payroll.periodMonth);
  const items = payroll.items;
  const missingSacMonths =
    sacDue && !closed
      ? await listMissingSacMonths(payroll.periodMonth, payroll.periodYear)
      : [];

  type NumericItemField =
    | "baseAmount"
    | "hoursAmount"
    | "holidaysAmount"
    | "attendanceBonus"
    | "performanceBonus"
    | "otherAdditions"
    | "vacationPlus"
    | "sacAmount"
    | "absencesDeduction"
    | "advancesDeduction"
    | "otherDeductions"
    | "netTotal"
    | "paidCash"
    | "paidTransfer";
  const sumField = (field: NumericItemField) =>
    sumMoneyStrings(items.map((i) => i[field].toString()));

  const haberesTotal = sumMoneyStrings([
    sumField("baseAmount"),
    sumField("hoursAmount"),
    sumField("holidaysAmount"),
    sumField("attendanceBonus"),
    sumField("performanceBonus"),
    sumField("otherAdditions"),
    sumField("vacationPlus"),
    sumField("sacAmount"),
  ]);
  const descuentosTotal = sumMoneyStrings([
    sumField("absencesDeduction"),
    sumField("advancesDeduction"),
    sumField("otherDeductions"),
  ]);
  const netTotal = sumField("netTotal");
  const paidTotal = sumMoneyStrings([
    sumField("paidCash"),
    sumField("paidTransfer"),
  ]);
  const pendingTotal = sumMoneyStrings([netTotal, `-${paidTotal}`]);

  const paymentBadge = (status: string) => {
    if (status === "paid") {
      return (
        <Badge variant="success" dot>
          Pagado
        </Badge>
      );
    }
    if (status === "partial") {
      return (
        <Badge variant="warning" dot>
          Parcial
        </Badge>
      );
    }
    return (
      <Badge variant="secondary" dot>
        Pendiente
      </Badge>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
            Liquidación · {periodLabel(payroll.periodMonth, payroll.periodYear)}
            {closed ? (
              <Badge variant="success">
                <Lock className="size-3" aria-hidden="true" /> Cerrada
              </Badge>
            ) : (
              <Badge variant="warning" dot>
                Borrador
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            {items.length} empleados
            {payroll.closedAt && ` · cerrada el ${formatTimestampDate(payroll.closedAt)}`}
            {sacDue && " · incluye SAC"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/payroll">
              <ArrowLeft className="size-4" aria-hidden="true" /> Liquidaciones
            </Link>
          </Button>
          {!closed && (
            <>
              <form action={recalculatePayrollAction.bind(null, payroll.id)}>
                <Button type="submit" variant="secondary">
                  <Calculator className="size-4" aria-hidden="true" /> Recalcular
                </Button>
              </form>
              <ConfirmForm
                action={closePayrollAction.bind(null, payroll.id)}
                variant="primary"
                confirmLabel="Cerrar liquidación"
                message={`¿Cerrar la liquidación de ${periodLabel(payroll.periodMonth, payroll.periodYear)} por ${formatARS(netTotal)}? Los importes quedarán congelados y solo se podrán registrar pagos.`}
              >
                <Button type="submit">
                  <Lock className="size-4" aria-hidden="true" /> Cerrar liquidación
                </Button>
              </ConfirmForm>
            </>
          )}
        </div>
      </div>

      <PageMessages saved={saved} error={error} />

      {closed && (
        <p className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900">
          <Lock className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>
            Liquidación cerrada e inmutable. Desde aquí se emiten los recibos en PDF y se
            registran pagos en efectivo o transferencia.
          </span>
        </p>
      )}

      {missingSacMonths.length > 0 && (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            El SAC puede estar incompleto: no hay liquidación cerrada de{" "}
            {missingSacMonths.map((p) => periodLabel(p.month, p.year)).join(", ")}. Si
            alguno de esos meses fue el mejor sueldo del semestre, cargalo en{" "}
            <strong>Mejor remuneración SAC</strong> dentro de cada recibo.
          </span>
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total haberes"
          accent="slate"
          value={formatARS(haberesTotal)}
          hint={`${items.length} recibos calculados`}
        />
        <KpiCard
          label="Total descuentos"
          accent="crimson"
          valueTone="crimson"
          value={`− ${formatARS(descuentosTotal)}`}
          hint="Faltas, adelantos y otros"
        />
        <KpiCard
          label="Neto a pagar"
          accent="jade"
          value={formatARS(netTotal)}
          hint="Importe total de bolsillo"
        />
        <KpiCard
          label="Pagado"
          accent="emerald"
          valueTone="emerald"
          value={formatARS(paidTotal)}
          hint={
            <span className="font-mono">
              pendiente {formatARS(pendingTotal)}
            </span>
          }
        />
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            No hay empleados en este período. Revisá que asistencia, vacaciones y
            adelantos estén cargados y pulsá <strong>Recalcular</strong>.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const paidSum = sumMoneyStrings([
              item.paidCash.toString(),
              item.paidTransfer.toString(),
            ]);
            const remaining = sumMoneyStrings([
              item.netTotal.toString(),
              `-${paidSum}`,
            ]);
            const presentismoLost =
              isZero(item.attendanceBonus) &&
              ((item.payTypeSnapshot === "hourly" &&
                isZero(item.hoursWorked) &&
                isZero(item.holidayHours)) ||
                item.unjustifiedAbsences > settings.maxUnjustifiedAbsences ||
                item.lateArrivals > settings.maxLateArrivals);
            const sacWarning =
              sacDue &&
              !item.sacBestRemunerationOverride &&
              (isZero(item.sacAmount) || missingSacMonths.length > 0);

            const concepts: { label: string; amount: string; kind: "add" | "sub" }[] = [];
            const push = (
              label: string,
              v: { toString(): string },
              kind: "add" | "sub" = "add",
            ) => {
              if (!isZero(v)) concepts.push({ label, amount: formatARS(v), kind });
            };
            const itemHaberes = Number(
              sumMoneyStrings([
                item.baseAmount,
                item.hoursAmount,
                item.holidaysAmount,
                item.attendanceBonus,
                item.performanceBonus,
                item.otherAdditions,
                item.vacationPlus,
                item.sacAmount,
              ]),
            );
            const advancesPercent =
              itemHaberes > 0 ? Math.round((Number(item.advancesDeduction) / itemHaberes) * 100) : 0;
            push(
              "Sueldo base / horas",
              item.payTypeSnapshot === "monthly" ? item.baseAmount : item.hoursAmount,
            );
            push("Feriado trabajado", item.holidaysAmount);
            push("Presentismo", item.attendanceBonus);
            push("Bono por desempeño", item.performanceBonus);
            push("Otras sumas", item.otherAdditions);
            push("Plus vacacional", item.vacationPlus);
            push("SAC (aguinaldo)", item.sacAmount);
            push("Ajuste manual", item.manualAdjustmentAmount);
            push("Faltas injustificadas", item.absencesDeduction, "sub");
            push(
              advancesPercent > 0 ? `Adelantos (${advancesPercent}% de los haberes)` : "Adelantos",
              item.advancesDeduction,
              "sub",
            );
            push("Otros descuentos", item.otherDeductions, "sub");

            return (
              <Card key={item.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <EmployeeAvatar name={item.employee.fullName} size="md" />
                      <div>
                        <CardTitle className="text-base">
                          <Link
                            href={`/employees/${item.employeeId}`}
                            className="hover:text-primary hover:underline"
                          >
                            {item.employee.fullName}
                          </Link>
                        </CardTitle>
                        <CardDescription>
                          {item.branchName ?? item.employee.branch.name} ·{" "}
                          {PAY_TYPE_LABELS[item.payTypeSnapshot]} ·{" "}
                          <span className="font-mono">
                            {formatARS(item.baseRateSnapshot)}
                          </span>
                          {item.payTypeSnapshot === "monthly" ? "/mes" : "/hora"}
                        </CardDescription>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Neto a cobrar</p>
                      <p className="font-mono text-xl font-semibold tracking-tight">
                        {formatARS(item.netTotal)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
                        {presentismoLost && (
                          <Badge variant="warning">Sin presentismo</Badge>
                        )}
                        {closed && paymentBadge(item.paymentStatus)}
                        {closed && (
                          <Button variant="outline" size="sm" asChild>
                            <a
                              href={`/api/payroll/${payroll.id}/items/${item.id}/pdf`}
                              target="_blank"
                              rel="noreferrer"
                              title="Descargar comprobante PDF (para WhatsApp)"
                            >
                              <FileText className="size-3.5" aria-hidden="true" /> PDF
                            </a>
                          </Button>
                        )}
                        {sacWarning && (
                          <Badge variant="warning">
                            <TriangleAlert className="size-3" aria-hidden="true" />{" "}
                            {isZero(item.sacAmount)
                              ? "SAC sin mejor remuneración"
                              : "SAC con historial incompleto"}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <details className="group">
                    <summary className="inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                      Ver desglose y pagos
                      <ChevronDown
                        className="size-3.5 transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>
                    <div className="mt-3 space-y-4 border-t border-border/70 pt-3">
                      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                        {concepts.length === 0 && (
                          <p className="text-muted-foreground">
                            Sin conceptos en este período.
                          </p>
                        )}
                        {concepts.map((c) => (
                          <div
                            key={c.label}
                            className="flex items-baseline justify-between gap-3 border-b border-dashed border-border/80 py-1"
                          >
                            <dt className="text-muted-foreground">{c.label}</dt>
                            <dd
                              className={cn(
                                "font-mono font-medium",
                                c.kind === "sub" && "text-red-700",
                              )}
                            >
                              {c.kind === "sub" ? "− " : ""}
                              {c.amount}
                            </dd>
                          </div>
                        ))}
                        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2 sm:col-span-2">
                          <dt className="font-semibold">Total neto</dt>
                          <dd className="font-mono text-base font-bold">
                            {formatARS(item.netTotal)}
                          </dd>
                        </div>
                      </dl>

                      <p className="text-xs text-muted-foreground">
                        Registros del período: {item.workedDays} días trabajados
                        {item.payTypeSnapshot === "hourly" &&
                          ` · ${item.hoursWorked.toString()} hs comunes · ${item.holidayHours.toString()} hs en feriado`}
                        {item.payTypeSnapshot === "monthly" &&
                          (Number(item.holidayDays.toString()) > 0
                            ? ` · ${item.holidayDays.toString()} feriado(s) trabajado(s)`
                            : "")}
                        {item.unjustifiedAbsences > 0 &&
                          ` · ${item.unjustifiedAbsences} falta(s) injustificada(s)`}
                        {item.lateArrivals > 0 &&
                          ` · ${item.lateArrivals} llegada(s) tarde`}
                        {item.vacationDays > 0 &&
                          ` · ${item.vacationDays} día(s) de vacaciones`}
                      </p>

                      {item.branchShares.length > 1 && (
                        <div className="rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2 text-xs text-sky-950">
                          <span className="font-semibold">
                            Imputación proporcional por sucursal:{" "}
                          </span>
                          {item.branchShares.map((bs, idx) => (
                            <span key={bs.id} className="font-mono">
                              {idx > 0 ? " · " : ""}
                              {bs.branchName} ({formatAmountInput(bs.hoursWorked)} hs ·{" "}
                              {Math.round(Number(bs.shareRatio) * 100)}% ={" "}
                              {formatARS(bs.netAmount)})
                            </span>
                          ))}
                        </div>
                      )}

                      {!closed ? (
                        <ItemAdjustmentForm
                          payrollId={payroll.id}
                          itemId={item.id}
                          manualAmount={formatAmountInput(item.manualAdjustmentAmount)}
                          manualNotes={item.manualAdjustmentNotes ?? ""}
                          sacOverride={
                            item.sacBestRemunerationOverride
                              ? formatAmountInput(item.sacBestRemunerationOverride)
                              : ""
                          }
                          sacDue={sacDue}
                          sacWarning={sacWarning}
                        />
                      ) : (
                        <div className="space-y-3 rounded-xl border border-border/90 bg-slate-50/70 p-3.5">
                          <p className="flex items-center gap-1.5 text-sm font-medium">
                            <Wallet className="size-4 text-primary" aria-hidden="true" />{" "}
                            Tesorería y pagos
                            <span className="font-normal text-muted-foreground">
                              (preferencia:{" "}
                              {
                                PAYMENT_METHOD_LABELS[
                                  item.employee.preferredPaymentMethod
                                ]
                              }
                              )
                            </span>
                          </p>
                          <div className="grid gap-1 text-sm sm:grid-cols-3">
                            <p>
                              Efectivo:{" "}
                              <strong className="font-mono">
                                {formatARS(item.paidCash)}
                              </strong>
                            </p>
                            <p>
                              Transferencia:{" "}
                              <strong className="font-mono">
                                {formatARS(item.paidTransfer)}
                              </strong>
                            </p>
                            <p
                              className={cn(
                                "font-mono font-medium",
                                Number(remaining) > 0
                                  ? "text-red-700"
                                  : "text-emerald-700",
                              )}
                            >
                              {Number(remaining) > 0
                                ? `Resta ${formatARS(remaining)}`
                                : "Pagado completo"}
                            </p>
                          </div>
                          {Number(remaining) > 0 ? (
                            <div className="flex flex-wrap items-start gap-2">
                              <PaymentForm payrollId={payroll.id} itemId={item.id} />
                              {item.employee.preferredPaymentMethod !== "mixed" && (
                                <ConfirmForm
                                  action={markFullyPaidAction.bind(null, item.id)}
                                  variant="primary"
                                  confirmLabel="Confirmar pago"
                                  message={`¿Marcar el sueldo de ${item.employee.fullName} como pagado por ${formatARS(remaining)} (${PAYMENT_METHOD_LABELS[item.employee.preferredPaymentMethod].toLowerCase()})?`}
                                >
                                  <input
                                    type="hidden"
                                    name="payrollId"
                                    value={payroll.id}
                                  />
                                  <Button type="submit" variant="outline" size="sm">
                                    <CheckCircle2
                                      className="size-4"
                                      aria-hidden="true"
                                    />{" "}
                                    Pagar resto por{" "}
                                    {PAYMENT_METHOD_LABELS[
                                      item.employee.preferredPaymentMethod
                                    ].toLowerCase()}
                                  </Button>
                                </ConfirmForm>
                              )}
                            </div>
                          ) : (
                            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                              <CheckCircle2 className="size-4" aria-hidden="true" />{" "}
                              Sueldo cancelado en su totalidad.
                            </p>
                          )}

                          {Number(paidSum) > 0 && (
                            <details className="pt-1">
                              <summary className="cursor-pointer text-xs font-medium text-amber-800 hover:underline">
                                Anular o corregir un pago registrado
                              </summary>
                              <div className="mt-2 space-y-2">
                                <ReversePaymentForm
                                  payrollId={payroll.id}
                                  itemId={item.id}
                                />
                                <ConfirmForm
                                  action={resetItemPaymentsAction.bind(null, item.id)}
                                  confirmLabel="Anular pagos"
                                  message={`¿Anular el total pagado (${formatARS(paidSum)}) de ${item.employee.fullName} y volver este ítem a estado Pendiente? Quedará registrado en el historial.`}
                                >
                                  <input
                                    type="hidden"
                                    name="payrollId"
                                    value={payroll.id}
                                  />
                                  <Button
                                    type="submit"
                                    variant="ghost"
                                    size="sm"
                                    className="text-destructive hover:text-destructive"
                                  >
                                    <RotateCcw
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />{" "}
                                    Anular todo y volver a pendiente
                                  </Button>
                                </ConfirmForm>
                              </div>
                            </details>
                          )}

                          {item.payments.length > 0 && (
                            <div className="border-t border-border/80 pt-2.5">
                              <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                                Historial de pagos y anulaciones
                              </p>
                              <ul className="space-y-1 text-xs">
                                {item.payments.map((p) => {
                                  const cashN = Number(p.cashAmount.toString());
                                  const trN = Number(p.transferAmount.toString());
                                  const isReversal = cashN < 0 || trN < 0;
                                  return (
                                    <li
                                      key={p.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-2.5 py-1.5"
                                    >
                                      <span>
                                        <span className="font-mono text-muted-foreground">
                                          {formatTimestampDate(p.createdAt)}
                                        </span>
                                        {" · "}
                                        <span
                                          className={
                                            isReversal
                                              ? "font-medium text-red-700"
                                              : "font-medium text-emerald-700"
                                          }
                                        >
                                          {isReversal ? "Anulación" : "Pago"}
                                        </span>
                                        {p.notes && ` — ${p.notes}`}
                                      </span>
                                      <span className="font-mono font-medium">
                                        {cashN !== 0 &&
                                          `Efec. ${formatARS(p.cashAmount)}`}
                                        {cashN !== 0 && trN !== 0 && " · "}
                                        {trN !== 0 &&
                                          `Transf. ${formatARS(p.transferAmount)}`}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </details>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
