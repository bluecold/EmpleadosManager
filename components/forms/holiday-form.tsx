"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";

import {
  createHolidayAction,
  updateHolidayAction,
} from "@/actions/holidays.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface HolidayInitial {
  id: string;
  date: string; // yyyy-mm-dd
  name: string;
  multiplier: string;
  isLocal: boolean;
}

export function HolidayForm({ initial }: { initial?: HolidayInitial | null }) {
  const action = initial
    ? updateHolidayAction.bind(null, initial.id)
    : createHolidayAction;
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="grid gap-4 md:grid-cols-4">
        <div className="space-y-2">
          <Label htmlFor="date">Fecha *</Label>
          <Input id="date" name="date" type="date" required defaultValue={initial?.date ?? ""} />
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="name">Nombre *</Label>
          <Input id="name" name="name" required defaultValue={initial?.name ?? ""} placeholder="Día del Trabajador" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="multiplier">Multiplicador</Label>
          <Input
            id="multiplier"
            name="multiplier"
            inputMode="decimal"
            defaultValue={initial?.multiplier ?? "2"}
            placeholder="2"
          />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isLocal"
          defaultChecked={initial?.isLocal ?? false}
          className="size-4 accent-primary"
        />
        Feriado local / del comercio (no nacional)
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : initial ? (
            "Guardar cambios"
          ) : (
            "Agregar feriado"
          )}
        </Button>
        {initial && (
          <Button type="button" variant="outline" asChild>
            <a href="/holidays">Cancelar edición</a>
          </Button>
        )}
      </div>
    </form>
  );
}
