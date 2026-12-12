"use client";

import { useActionState } from "react";
import { CalendarCheck2, Check } from "lucide-react";

import {
  markNormalDayAction,
  markNormalWeekAction,
} from "@/actions/attendance.actions";
import { Button } from "@/components/ui/button";
import { FormError } from "./form-error";

/**
 * Confirma la asistencia faltante del día o de la semana siguiendo el Plan mensual
 * (o el Régimen horario vigente, marcando francos automáticamente) sin pisar registros cargados.
 */
export function MarkNormalForm({
  branchId,
  weekStart,
  date,
  mode,
  compact = false,
}: {
  branchId: string;
  weekStart: string;
  date?: string;
  mode: "day" | "week";
  compact?: boolean;
}) {
  const action = mode === "day" ? markNormalDayAction : markNormalWeekAction;
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <form action={formAction}>
        <input type="hidden" name="branchId" value={branchId} />
        <input type="hidden" name="weekStart" value={weekStart} />
        {date && <input type="hidden" name="date" value={date} />}
        <Button
          type="submit"
          disabled={pending}
          size={compact ? "sm" : "default"}
          variant={compact ? "ghost" : "default"}
          title={
            mode === "day"
              ? "Confirmar el día según plan/régimen (incluye francos)"
              : "Confirmar toda la semana según plan/régimen (incluye francos)"
          }
          className={
            compact ? "h-6 px-1.5 text-[11px] text-muted-foreground" : undefined
          }
        >
          {compact ? (
            <>
              <Check className="size-3.5" aria-hidden="true" /> Confirmar
            </>
          ) : (
            <>
              <CalendarCheck2 className="size-4" aria-hidden="true" />
              {pending ? "Confirmando…" : "Confirmar semana según plan"}
            </>
          )}
        </Button>
      </form>
      {state && !state.ok && <FormError message={state.error} />}
    </span>
  );
}
