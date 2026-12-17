"use client";

import { useActionState, useId } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";

import { moveRestDayAction } from "@/actions/planning.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

/** Mueve el franco de una persona a otro día, sin intervenir a un compañero. */
export function MoveRestForm({
  employeeId,
  restDays,
  month,
}: {
  employeeId: string;
  restDays: { dateISO: string; label: string }[];
  /** Si viene, al guardar vuelve al plan de ese mes; si no, al editor semanal. */
  month?: { month: number; year: number; branch?: string };
}) {
  const [state, formAction, pending] = useActionState(moveRestDayAction, null);
  const id = useId();
  const single = restDays.length === 1 ? restDays[0] : null;

  return (
    <form {...keepFormValues(formAction)} className="space-y-2">
      <input type="hidden" name="employeeId" value={employeeId} />
      {month && (
        <>
          <input type="hidden" name="month" value={month.month} />
          <input type="hidden" name="year" value={month.year} />
          <input type="hidden" name="branchFilter" value={month.branch ?? ""} />
        </>
      )}
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="flex flex-wrap items-end gap-2">
        {single ? (
          <input type="hidden" name="from" value={single.dateISO} />
        ) : (
          <div className="space-y-1">
            <Label htmlFor={`${id}-from`} className="text-xs">
              Franco actual
            </Label>
            <Select id={`${id}-from`} name="from" className="w-40">
              {restDays.map((d) => (
                <option key={d.dateISO} value={d.dateISO}>
                  {d.label}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor={`${id}-to`} className="text-xs">
            {single ? `Pasar el franco del ${single.label} al` : "Pasarlo al"}
          </Label>
          <Input id={`${id}-to`} name="to" type="date" required className="w-44" />
        </div>
        <Button type="submit" size="sm" variant="secondary" disabled={pending}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowRightLeft className="size-4" aria-hidden="true" />
          )}
          Mover franco
        </Button>
      </div>
    </form>
  );
}
