"use client";

import { useActionState } from "react";
import { Loader2, TrendingUp } from "lucide-react";

import { registerRaiseAction } from "@/actions/employees.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export function SalaryRaiseForm({
  employeeId,
  payTypeLabel,
}: {
  employeeId: string;
  payTypeLabel: string;
}) {
  const action = registerRaiseAction.bind(null, employeeId);
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-3">
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="newRate">Nuevo monto ($) *</Label>
          <Input id="newRate" name="newRate" required inputMode="decimal" placeholder="1.400.000,00" />
          <p className="text-xs text-muted-foreground">{payTypeLabel}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="effectiveDate">Fecha del aumento</Label>
          <Input id="effectiveDate" name="effectiveDate" type="date" />
          <p className="text-xs text-muted-foreground">Solo queda en el historial (por defecto, hoy).</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="notes">Nota</Label>
          <Input id="notes" name="notes" placeholder="Aumento paritario, ajuste…" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        El nuevo valor se aplica al <strong>mes completo</strong> en la próxima
        liquidación, aunque lo cargues a mitad de mes. También actualiza los borradores
        sin cerrar cuando se recalculan.
      </p>
      <Button type="submit" disabled={pending} variant="secondary">
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Registrando…
          </>
        ) : (
          <>
            <TrendingUp className="size-4" /> Registrar aumento
          </>
        )}
      </Button>
    </form>
  );
}
