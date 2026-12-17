"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";

import {
  createAdvanceAction,
  updateAdvanceAction,
} from "@/actions/advances.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ADVANCE_TYPE_HINTS, ADVANCE_TYPE_LABELS } from "@/lib/labels";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface AdvanceEmployeeOption {
  id: string;
  fullName: string;
  branchName: string;
}

export interface AdvanceInitial {
  id: string;
  employeeId: string;
  type: string;
  amount: string;
  date: string;
  paymentMethod: string;
  description: string;
}

const TYPE_OPTIONS = [
  { value: "advance", label: "Adelanto / vale", style: "peer-checked:border-red-400 peer-checked:bg-red-50 peer-checked:text-red-900" },
  { value: "performance_bonus", label: "Bono desempeño", style: "peer-checked:border-emerald-500 peer-checked:bg-emerald-50 peer-checked:text-emerald-900" },
  { value: "other_addition", label: "Otra suma (+)", style: "peer-checked:border-emerald-500 peer-checked:bg-emerald-50 peer-checked:text-emerald-900" },
  { value: "other_deduction", label: "Otro descuento (−)", style: "peer-checked:border-red-400 peer-checked:bg-red-50 peer-checked:text-red-900" },
] as const;

const DESCRIPTION_PLACEHOLDERS: Record<string, string> = {
  advance: "Ej. Vale del 10, se lo doy hoy…",
  performance_bonus: "Ej. Premio por objetivo de diciembre",
  other_addition: "Ej. Comisión, horas extra pagadas…",
  other_deduction: "Ej. Faltante de caja, daño de mercadería…",
};

export function AdvanceForm({
  employees,
  initial,
  defaultDate,
  defaultEmployeeId,
}: {
  employees: AdvanceEmployeeOption[];
  initial?: AdvanceInitial | null;
  defaultDate: string;
  defaultEmployeeId?: string;
}) {
  const action = initial
    ? updateAdvanceAction.bind(null, initial.id)
    : createAdvanceAction;
  const [state, formAction, pending] = useActionState(action, null);
  const [type, setType] = useState(initial?.type ?? "advance");

  const isAdditionHint = type === "performance_bonus" || type === "other_addition";

  return (
    <form {...keepFormValues(formAction)} className="space-y-5">
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="space-y-2">
        <Label htmlFor="employeeId">Empleado *</Label>
        <Select
          id="employeeId"
          name="employeeId"
          required
          defaultValue={initial?.employeeId ?? defaultEmployeeId ?? ""}
          className="h-11 text-base"
        >
          <option value="" disabled>
            ¿Para quién es? Elegí…
          </option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.fullName} · {e.branchName}
            </option>
          ))}
        </Select>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Tipo de concepto *</legend>
        <div className="grid grid-cols-2 gap-2">
          {TYPE_OPTIONS.map((opt) => (
            <label key={opt.value} className="cursor-pointer">
              <input
                type="radio"
                name="type"
                value={opt.value}
                className="peer sr-only"
                defaultChecked={(initial?.type ?? "advance") === opt.value}
                onChange={() => setType(opt.value)}
              />
              <span
                className={cn(
                  "flex h-full items-center justify-center rounded-md border px-2 py-2.5 text-center text-sm font-medium text-muted-foreground transition-colors hover:bg-accent peer-checked:border-primary peer-checked:bg-accent peer-checked:text-foreground",
                  opt.style,
                )}
              >
                {opt.label}
              </span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {ADVANCE_TYPE_HINTS[type as keyof typeof ADVANCE_TYPE_HINTS]}.{" "}
          {ADVANCE_TYPE_LABELS[type as keyof typeof ADVANCE_TYPE_LABELS]}
        </p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="amount">Monto ($) *</Label>
          <Input
            id="amount"
            name="amount"
            required
            inputMode="decimal"
            defaultValue={initial?.amount ?? ""}
            placeholder="50.000,00"
            className="h-12 text-lg font-medium"
          />
          <p className="text-xs text-muted-foreground">
            {isAdditionHint ? "Se suma a la liquidación." : "Se descuenta de la liquidación."} Siempre
            positivo, sin signo.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="date">Fecha *</Label>
          <Input
            id="date"
            name="date"
            type="date"
            required
            defaultValue={initial?.date ?? defaultDate}
            className="h-12 text-base"
          />
          <p className="text-xs text-muted-foreground">Define el período de liquidación.</p>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Medio de pago *</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            { value: "cash", label: "Efectivo" },
            { value: "transfer", label: "Transferencia" },
          ].map((opt) => (
            <label key={opt.value} className="cursor-pointer">
              <input
                type="radio"
                name="paymentMethod"
                value={opt.value}
                className="peer sr-only"
                defaultChecked={(initial?.paymentMethod ?? "transfer") === opt.value}
              />
              <span className="flex items-center justify-center rounded-md border px-2 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent peer-checked:border-primary peer-checked:bg-accent peer-checked:text-foreground">
                {opt.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="description">Descripción (opcional)</Label>
        <Input
          id="description"
          name="description"
          defaultValue={initial?.description ?? ""}
          placeholder={DESCRIPTION_PLACEHOLDERS[type] ?? "Descripción…"}
          className="h-11 text-base"
        />
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending} size="lg" className="flex-1 sm:flex-none">
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : initial ? (
            "Guardar cambios"
          ) : (
            "Registrar concepto"
          )}
        </Button>
        {initial && (
          <Button type="button" variant="outline" size="lg" asChild>
            <Link href="/advances">Cancelar</Link>
          </Button>
        )}
      </div>
    </form>
  );
}
