"use client";

import { useActionState } from "react";
import { Calculator, Loader2, PiggyBank, RotateCcw, Wallet } from "lucide-react";

import {
  generatePayrollAction,
  registerPaymentAction,
  reversePaymentAction,
  updateItemAdjustmentAction,
} from "@/actions/payroll.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MONTH_LABELS } from "@/lib/labels";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export function GeneratePayrollForm({
  defaultMonth,
  defaultYear,
}: {
  defaultMonth: number;
  defaultYear: number;
}) {
  const [state, formAction, pending] = useActionState(generatePayrollAction, null);
  const years = [defaultYear - 1, defaultYear, defaultYear + 1];

  return (
    <form {...keepFormValues(formAction)} className="space-y-3">
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="gen-month">Mes</Label>
          <Select id="gen-month" name="month" defaultValue={String(defaultMonth)} className="w-36">
            {MONTH_LABELS.map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="gen-year">Año</Label>
          <Select id="gen-year" name="year" defaultValue={String(defaultYear)} className="w-24">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Generando…
            </>
          ) : (
            <>
              <Calculator className="size-4" /> Generar pre-liquidación
            </>
          )}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Si el período ya existe, se abre el que está cargado (sin perder ajustes).
      </p>
    </form>
  );
}

export function ItemAdjustmentForm({
  payrollId,
  itemId,
  manualAmount,
  manualNotes,
  sacOverride,
  sacDue,
  sacWarning,
}: {
  payrollId: string;
  itemId: string;
  manualAmount: string;
  manualNotes: string;
  sacOverride: string;
  sacDue: boolean;
  sacWarning: boolean;
}) {
  const action = updateItemAdjustmentAction.bind(null, itemId);
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-3 rounded-md border bg-muted/30 p-3">
      <input type="hidden" name="payrollId" value={payrollId} />
      <p className="text-sm font-medium">Ajuste manual (pre-liquidación)</p>
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`manual-${itemId}`}>Monto de ajuste ($, puede ser negativo)</Label>
          <Input
            id={`manual-${itemId}`}
            name="manualAdjustmentAmount"
            inputMode="decimal"
            defaultValue={manualAmount}
            placeholder="0,00"
          />
        </div>
        {sacDue && (
          <div className="space-y-1">
            <Label htmlFor={`sac-${itemId}`}>Mejor remuneración SAC (override)</Label>
            <Input
              id={`sac-${itemId}`}
              name="sacBestRemunerationOverride"
              inputMode="decimal"
              defaultValue={sacOverride}
              placeholder="Solo si faltan meses históricos"
            />
            {sacWarning && (
              <p className="text-xs font-medium text-amber-700">
                Faltan meses del semestre: cargá la mejor remuneración si fue en uno de ellos.
              </p>
            )}
          </div>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`notes-${itemId}`}>Nota justificativa</Label>
        <Textarea
          id={`notes-${itemId}`}
          name="manualAdjustmentNotes"
          defaultValue={manualNotes}
          rows={2}
          placeholder="Ej. Ajuste por error de carga de diciembre, revisado…"
        />
      </div>
      <Button type="submit" disabled={pending} size="sm" variant="secondary">
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Guardando y recalculando…
          </>
        ) : (
          "Guardar ajuste y recalcular"
        )}
      </Button>
    </form>
  );
}

export function PaymentForm({
  payrollId,
  itemId,
}: {
  payrollId: string;
  itemId: string;
}) {
  const action = registerPaymentAction.bind(null, itemId);
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-3 rounded-md border bg-muted/30 p-3">
      <input type="hidden" name="payrollId" value={payrollId} />
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Wallet className="size-4" /> Registrar pago
      </p>
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`cash-${itemId}`}>Efectivo ($)</Label>
          <Input id={`cash-${itemId}`} name="payCash" inputMode="decimal" placeholder="0,00" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`transfer-${itemId}`}>Transferencia ($)</Label>
          <Input id={`transfer-${itemId}`} name="payTransfer" inputMode="decimal" placeholder="0,00" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`pnotes-${itemId}`}>Nota (opcional)</Label>
          <Input id={`pnotes-${itemId}`} name="paymentNotes" placeholder="Ej. 1ª cuota, transf. MP…" />
        </div>
      </div>
      <Button type="submit" disabled={pending} size="sm" variant="secondary">
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Registrando…
          </>
        ) : (
          <>
            <PiggyBank className="size-4" /> Sumar pago
          </>
        )}
      </Button>
    </form>
  );
}

export function ReversePaymentForm({
  payrollId,
  itemId,
}: {
  payrollId: string;
  itemId: string;
}) {
  const action = reversePaymentAction.bind(null, itemId);
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-3 rounded-md border border-amber-300/80 bg-amber-50/40 p-3">
      <input type="hidden" name="payrollId" value={payrollId} />
      <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900">
        <RotateCcw className="size-4" aria-hidden="true" /> Anular o corregir pago parcial
      </p>
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`rev-cash-${itemId}`}>Efectivo a anular ($)</Label>
          <Input id={`rev-cash-${itemId}`} name="reverseCash" inputMode="decimal" placeholder="0,00" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`rev-transfer-${itemId}`}>Transferencia a anular ($)</Label>
          <Input id={`rev-transfer-${itemId}`} name="reverseTransfer" inputMode="decimal" placeholder="0,00" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`rev-notes-${itemId}`}>Motivo *</Label>
          <Input
            id={`rev-notes-${itemId}`}
            name="reverseNotes"
            required
            placeholder="Ej. Error de tipeo en el canal…"
          />
        </div>
      </div>
      <Button type="submit" disabled={pending} size="sm" variant="outline">
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Anulando…
          </>
        ) : (
          <>
            <RotateCcw className="size-4" aria-hidden="true" /> Registrar anulación
          </>
        )}
      </Button>
    </form>
  );
}
