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
 * Botón de carga rápida: crea la asistencia normal faltante del día o de la
 * semana sin pisar registros existentes. En caso de error lo muestra inline
 * (el éxito redirige a la grilla con el resumen).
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
          variant={compact ? "ghost" : "secondary"}
          title={mode === "day" ? "Marcar asistencia normal del día" : "Marcar asistencia normal de toda la semana"}
          className={compact ? "h-6 px-1.5 text-[11px] text-muted-foreground" : undefined}
        >
          {compact ? (
            <>
              <Check className="size-3.5" /> Normal
            </>
          ) : (
            <>
              <CalendarCheck2 className="size-4" />
              {pending ? "Cargando…" : "Marcar asistencia normal de la semana"}
            </>
          )}
        </Button>
      </form>
      {state && !state.ok && <FormError message={state.error} />}
    </span>
  );
}
