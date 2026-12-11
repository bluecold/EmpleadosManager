"use client";

import { useActionState, useState } from "react";
import { Loader2, Paperclip } from "lucide-react";
import Link from "next/link";

import { upsertAttendanceAction } from "@/actions/attendance.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "./form-error";

export interface AttendanceEmployeeOption {
  id: string;
  fullName: string;
  payType: string; // "monthly" | "hourly"
  branchId: string;
  defaultShift: string;
  defaultHours: string;
}

export interface AttendanceInitial {
  recordId?: string;
  employeeId: string;
  branchId: string;
  date: string;
  shiftLabel: string;
  status: string;
  hoursWorked: string;
  lateMinutes: number;
  isHoliday: boolean;
  holidayFraction: string;
  notes: string;
  attachmentName?: string | null;
}

const SHIFT_IDEAS = ["Mañana", "Tarde", "Cortado", "Completo"];

export function AttendanceForm({
  employees,
  branches,
  initial,
  isHolidayOnDate,
  gridBranchId,
  weekStart,
  lockBranch = false,
}: {
  employees: AttendanceEmployeeOption[];
  branches: { id: string; name: string }[];
  initial: AttendanceInitial;
  isHolidayOnDate: boolean;
  gridBranchId: string;
  weekStart: string;
  lockBranch?: boolean;
}) {
  const [state, formAction, pending] = useActionState(upsertAttendanceAction, null);

  const [employeeId, setEmployeeId] = useState(initial.employeeId);
  const [branchId, setBranchId] = useState(initial.branchId);
  const [shiftLabel, setShiftLabel] = useState(initial.shiftLabel);
  const [hoursWorked, setHoursWorked] = useState(initial.hoursWorked);
  const [status, setStatus] = useState(initial.status);
  const [isHoliday, setIsHoliday] = useState(initial.isHoliday || isHolidayOnDate);

  const selectedEmployee = employees.find((e) => e.id === employeeId);
  const isHourly = selectedEmployee?.payType === "hourly";
  const worked = status === "worked";

  function handleEmployeeChange(id: string) {
    setEmployeeId(id);
    const emp = employees.find((e) => e.id === id);
    if (!emp) return;
    if (!lockBranch) setBranchId(emp.branchId);
    setShiftLabel(emp.defaultShift);
    if (emp.payType === "hourly") setHoursWorked(emp.defaultHours);
  }

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="branchId" value={gridBranchId} />
      <input type="hidden" name="weekStart" value={weekStart} />
      <input type="hidden" name="rowBranchId" value={branchId} />

      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="employeeId">Empleado *</Label>
          <Select
            id="employeeId"
            name="employeeId"
            required
            value={employeeId}
            onChange={(e) => handleEmployeeChange(e.target.value)}
          >
            <option value="" disabled>
              Elegí un empleado…
            </option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName} ({e.payType === "hourly" ? "por hora" : "mensual"})
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="date">Fecha *</Label>
          <Input id="date" name="date" type="date" required defaultValue={initial.date} />
          {isHolidayOnDate && (
            <p className="text-xs font-medium text-amber-700">
              Es feriado según el calendario: se marca como feriado trabajado.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="branchId">Sucursal donde trabaja *</Label>
          <Select
            id="branchId"
            required
            disabled={lockBranch}
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="" disabled>
              Elegí una sucursal…
            </option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            {lockBranch
              ? "Fijada a tu sucursal asignada como Encargado."
              : "Cambiala si ese día cubre un turno en otra sucursal."}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="status">Estado del día *</Label>
          <Select id="status" name="status" required value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="worked">Trabajó</option>
            <option value="day_off">Franco</option>
            <option value="absent_unjustified">Falta injustificada</option>
            <option value="absent_justified">Falta justificada</option>
          </Select>
          <p className="text-xs text-muted-foreground">
            Vacaciones se registran en el módulo Vacaciones.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="shiftLabel">Turno</Label>
          <Input
            id="shiftLabel"
            name="shiftLabel"
            list="shift-ideas"
            value={shiftLabel}
            onChange={(e) => setShiftLabel(e.target.value)}
            placeholder="Mañana, Tarde, Cortado, Completo…"
            disabled={!worked}
          />
          <datalist id="shift-ideas">
            {SHIFT_IDEAS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <div className="space-y-2">
          <Label htmlFor="hoursWorked">
            Horas trabajadas {isHourly && worked ? "*" : "(opcional)"}
          </Label>
          <Input
            id="hoursWorked"
            name="hoursWorked"
            inputMode="decimal"
            value={hoursWorked}
            onChange={(e) => setHoursWorked(e.target.value)}
            placeholder={isHourly ? "Ej. 6,5" : "Solo personal por hora"}
            disabled={!worked}
          />
          <p className="text-xs text-muted-foreground">
            {isHourly
              ? "Obligatorio para personal por hora que trabajó."
              : "El personal mensual cobra el sueldo fijo; las horas quedan como registro."}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="lateMinutes">Llegada tarde (minutos)</Label>
          <Input
            id="lateMinutes"
            name="lateMinutes"
            type="number"
            min={0}
            step={1}
            defaultValue={initial.lateMinutes}
            disabled={!worked}
          />
          <p className="text-xs text-muted-foreground">
            Cada día con minutos &gt; 0 cuenta como 1 llegada tarde.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            name="isHoliday"
            checked={isHoliday}
            onChange={(e) => setIsHoliday(e.target.checked)}
            disabled={!worked}
            className="size-4 accent-primary"
          />
          Feriado trabajado
        </label>
        <div className="space-y-2">
          <Label htmlFor="holidayFraction">Jornada en feriado</Label>
          <Select
            id="holidayFraction"
            name="holidayFraction"
            defaultValue={initial.holidayFraction || "1"}
            disabled={!worked || !isHoliday}
            className="w-44"
          >
            <option value="1">Completa</option>
            <option value="0.5">Media jornada</option>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Nota (opcional)</Label>
        <Textarea id="notes" name="notes" defaultValue={initial.notes} placeholder="Ej. Certificado médico, ayudó en depósito…" />
      </div>

      <div className="space-y-2 rounded-md border bg-muted/30 p-3">
        <Label htmlFor="attachment" className="flex items-center gap-1.5">
          <Paperclip className="size-4" aria-hidden="true" /> Adjunto / certificado (opcional)
        </Label>
        {initial.attachmentName && initial.recordId && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border bg-background px-3 py-2 text-sm">
            <a
              href={`/api/attendance/${initial.recordId}/attachment`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 font-medium text-primary hover:underline"
            >
              <Paperclip className="size-3.5" aria-hidden="true" /> {initial.attachmentName}
            </a>
            <label className="flex items-center gap-1.5 text-xs text-destructive">
              <input type="checkbox" name="removeAttachment" className="size-3.5 accent-destructive" />
              Quitar adjunto
            </label>
          </div>
        )}
        <Input
          id="attachment"
          name="attachment"
          type="file"
          accept=".pdf,image/jpeg,image/png,image/webp"
        />
        <p className="text-xs text-muted-foreground">
          PDF, JPG, PNG o WEBP (hasta 5 MB). Se guarda en Storage privado (ej. certificado médico).
        </p>
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending || !employeeId}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : (
            "Guardar registro"
          )}
        </Button>
        <Button type="button" variant="outline" asChild>
          <Link href={`/attendance?branch=${gridBranchId}&week=${weekStart}`}>Volver a la grilla</Link>
        </Button>
      </div>
    </form>
  );
}
