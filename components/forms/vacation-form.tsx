"use client";

import { useActionState, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";

import {
  createVacationAction,
  updateVacationAction,
} from "@/actions/vacations.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { inclusiveDays } from "@/lib/dates";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface VacationEmployeeOption {
  id: string;
  fullName: string;
  hireDate: string; // yyyy-mm-dd
}

export interface VacationInitial {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  notes: string;
}

export function VacationForm({
  employees,
  initial,
  suggestions,
}: {
  employees: VacationEmployeeOption[];
  initial?: VacationInitial | null;
  suggestions: Record<string, { suggested: number; seniorityYears: number }>;
}) {
  const action = initial
    ? updateVacationAction.bind(null, initial.id)
    : createVacationAction;
  const [state, formAction, pending] = useActionState(action, null);

  const [employeeId, setEmployeeId] = useState(initial?.employeeId ?? "");
  const [startDate, setStartDate] = useState(initial?.startDate ?? "");
  const [endDate, setEndDate] = useState(initial?.endDate ?? "");

  const days = useMemo(() => {
    if (!startDate || !endDate) return null;
    const s = new Date(`${startDate}T00:00:00.000Z`);
    const e = new Date(`${endDate}T00:00:00.000Z`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return null;
    return inclusiveDays(s, e);
  }, [startDate, endDate]);

  const suggestion = suggestions[employeeId];

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="employeeId">Empleado *</Label>
          <Select
            id="employeeId"
            name="employeeId"
            required
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
          >
            <option value="" disabled>
              Elegí un empleado…
            </option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName}
              </option>
            ))}
          </Select>
          {suggestion && (
            <p className="text-xs text-muted-foreground">
              Sugerencia LCT: {suggestion.suggested} días ({suggestion.seniorityYears} años de antigüedad)
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="startDate">Desde *</Label>
          <Input
            id="startDate"
            name="startDate"
            type="date"
            required
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="endDate">Hasta *</Label>
          <Input
            id="endDate"
            name="endDate"
            type="date"
            required
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {days != null ? (
            <>
              Son <strong className="text-foreground">{days} días corridos</strong> (incluye fines de semana).
            </>
          ) : (
            "Elegí inicio y fin para ver los días corridos."
          )}
        </p>
        {suggestion && days != null && days > suggestion.suggested && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
            Supera la sugerencia de {suggestion.suggested} días
          </span>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Nota (opcional)</Label>
        <Textarea id="notes" name="notes" defaultValue={initial?.notes ?? ""} placeholder="Ej. Vacaciones de verano, parte en dos períodos…" />
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : initial ? (
            "Guardar cambios"
          ) : (
            "Registrar vacaciones"
          )}
        </Button>
        {initial && (
          <Button type="button" variant="outline" asChild>
            <Link href="/vacations">Cancelar edición</Link>
          </Button>
        )}
      </div>
    </form>
  );
}
