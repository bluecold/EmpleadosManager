"use client";

import { useActionState } from "react";
import { Loader2, Plus } from "lucide-react";

import { createShiftTemplateAction } from "@/actions/planning.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { UTC_WEEKDAY_SHORT } from "@/lib/labels";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

const DISPLAY_DAYS = [1, 2, 3, 4, 5, 6, 0] as const; // Lun..Dom

export function BranchShiftTemplateForm({
  branches,
}: {
  branches: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(createShiftTemplateAction, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1.5">
          <Label htmlFor="tpl-branch">Sucursal *</Label>
          <Select id="tpl-branch" name="branchId" required defaultValue={branches[0]?.id ?? ""}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-name">Nombre de franja *</Label>
          <Input
            id="tpl-name"
            name="name"
            required
            placeholder="Ej. Mañana 7 hs, Dom ½ día"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-start">Entrada *</Label>
          <Input id="tpl-start" name="startTime" type="time" required defaultValue="10:00" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-end">Salida *</Label>
          <Input id="tpl-end" name="endTime" type="time" required defaultValue="17:00" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-hours">Horas netas</Label>
          <Input
            id="tpl-hours"
            name="hours"
            inputMode="decimal"
            placeholder="Auto según entrada/salida"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Días aplicables:</span>
          {DISPLAY_DAYS.map((d) => (
            <label
              key={d}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-secondary/70"
            >
              <input
                type="checkbox"
                name="daysOfWeek"
                value={d}
                defaultChecked={d >= 1 && d <= 6}
                className="size-3.5 accent-primary"
              />
              {UTC_WEEKDAY_SHORT[d]}
            </label>
          ))}
        </div>

        <Button type="submit" size="sm" disabled={pending || branches.length === 0}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : (
            <>
              <Plus className="size-4" aria-hidden="true" /> Guardar franja
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
