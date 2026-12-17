"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";

import { updateSettingsAction } from "@/actions/settings.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MONTH_SHORT_LABELS } from "@/lib/labels";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface SettingsInitial {
  businessName: string;
  businessLegalName: string;
  receiptFooter: string;
  attendanceBonusType: string;
  attendanceBonusValue: string;
  maxUnjustifiedAbsences: number;
  maxLateArrivals: number;
  holidayDivisorMonthly: string;
  sacMonths: number[];
}

export function SettingsForm({ initial }: { initial: SettingsInitial }) {
  const [state, formAction, pending] = useActionState(updateSettingsAction, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-6">
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="businessName">Nombre del comercio *</Label>
          <Input id="businessName" name="businessName" required defaultValue={initial.businessName} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="businessLegalName">Razón social (opcional)</Label>
          <Input id="businessLegalName" name="businessLegalName" defaultValue={initial.businessLegalName} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="receiptFooter">Leyenda al pie del comprobante</Label>
        <Textarea id="receiptFooter" name="receiptFooter" required defaultValue={initial.receiptFooter} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="attendanceBonusType">Presentismo</Label>
          <Select id="attendanceBonusType" name="attendanceBonusType" defaultValue={initial.attendanceBonusType}>
            <option value="percentage">Porcentaje sobre el sueldo</option>
            <option value="fixed">Monto fijo ($)</option>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="attendanceBonusValue">Valor (% o $) *</Label>
          <Input
            id="attendanceBonusValue"
            name="attendanceBonusValue"
            required
            inputMode="decimal"
            defaultValue={initial.attendanceBonusValue}
            placeholder="8,33"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="holidayDivisorMonthly">Divisor mensual de feriado *</Label>
          <Input
            id="holidayDivisorMonthly"
            name="holidayDivisorMonthly"
            required
            inputMode="decimal"
            defaultValue={initial.holidayDivisorMonthly}
            placeholder="25"
          />
          <p className="text-xs text-muted-foreground">25 (habitual) o 30 según criterio.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="maxUnjustifiedAbsences">Se pierde el presentismo con más de… faltas injustificadas</Label>
          <Input
            id="maxUnjustifiedAbsences"
            name="maxUnjustifiedAbsences"
            type="number"
            min={0}
            step={1}
            defaultValue={initial.maxUnjustifiedAbsences}
          />
          <p className="text-xs text-muted-foreground">0 = la primera falta injustificada lo anula.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="maxLateArrivals">…o más de… llegadas tarde</Label>
          <Input
            id="maxLateArrivals"
            name="maxLateArrivals"
            type="number"
            min={0}
            step={1}
            defaultValue={initial.maxLateArrivals}
          />
          <p className="text-xs text-muted-foreground">3 = la cuarta llegada tarde lo anula.</p>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Meses de pago de SAC (aguinaldo)</legend>
        <div className="flex flex-wrap gap-2">
          {MONTH_SHORT_LABELS.map((label, i) => {
            const month = i + 1;
            return (
              <label
                key={month}
                className="flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm hover:bg-accent"
              >
                <input
                  type="checkbox"
                  name="sacMonths"
                  value={month}
                  defaultChecked={initial.sacMonths.includes(month)}
                  className="size-4 accent-primary"
                />
                {label}
              </label>
            );
          })}
        </div>
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Guardando…
          </>
        ) : (
          "Guardar parámetros"
        )}
      </Button>
    </form>
  );
}
