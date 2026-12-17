"use client";

import { useActionState, useState } from "react";
import { History, Loader2, Paperclip } from "lucide-react";
import Link from "next/link";

import { upsertAttendanceAction } from "@/actions/attendance.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { computeHoursFromTimeRange } from "@/domain/schedules";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface AttendanceEmployeeOption {
  id: string;
  fullName: string;
  payType: string;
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
  startTime: string;
  endTime: string;
  status: string;
  hoursWorked: string;
  bankedHours: string;
  compensatedHours: string;
  lateMinutes: number;
  isHoliday: boolean;
  holidayFraction: string;
  notes: string;
  attachmentName?: string | null;
}

const SHIFT_IDEAS = [
  "Mañana",
  "Tarde",
  "Refuerzo",
  "Domingo ½ día",
  "Administración",
  "Cortado",
];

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
  const [startTime, setStartTime] = useState(initial.startTime);
  const [endTime, setEndTime] = useState(initial.endTime);
  const [hoursWorked, setHoursWorked] = useState(initial.hoursWorked);
  const [bankedHours, setBankedHours] = useState(initial.bankedHours);
  const [compensatedHours, setCompensatedHours] = useState(initial.compensatedHours);
  const [status, setStatus] = useState(initial.status);
  const [date, setDate] = useState(initial.date);
  const [isHoliday, setIsHoliday] = useState(initial.isHoliday || isHolidayOnDate);

  // El feriado depende de la fecha: al cambiarla, el servidor vuelve a detectarlo.
  function handleDateChange(next: string) {
    setDate(next);
    setIsHoliday(next === initial.date && (initial.isHoliday || isHolidayOnDate));
  }

  const selectedEmployee = employees.find((e) => e.id === employeeId);
  const isHourly = selectedEmployee?.payType === "hourly";
  const worked = status === "worked";
  const compOff = status === "compensatory_off";

  function handleEmployeeChange(id: string) {
    setEmployeeId(id);
    const emp = employees.find((e) => e.id === id);
    if (!emp) return;
    if (!lockBranch) setBranchId(emp.branchId);
    setShiftLabel(emp.defaultShift);
    if (emp.defaultHours) {
      setHoursWorked(emp.defaultHours);
      setCompensatedHours(emp.defaultHours);
    }
  }

  function handleTimeChange(nextStart: string, nextEnd: string) {
    setStartTime(nextStart);
    setEndTime(nextEnd);
    const calc = computeHoursFromTimeRange(nextStart, nextEnd);
    if (calc) {
      setHoursWorked(calc.replace(".", ","));
    }
  }

  return (
    <form {...keepFormValues(formAction)} className="space-y-5">
      <input type="hidden" name="recordId" value={initial.recordId ?? ""} />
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
          <Input
            id="date"
            name="date"
            type="date"
            required
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
          />
          {isHolidayOnDate && date === initial.date && (
            <p className="text-xs font-medium text-amber-700">
              Feriado en calendario: si trabajó se liquida con el multiplicador del
              feriado.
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
              : "Si cubre en otro local, el costo se prorratea automáticamente a esa sucursal."}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="status">Estado del día *</Label>
          <Select
            id="status"
            name="status"
            required
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="worked">Trabajó</option>
            <option value="day_off">Franco habitual</option>
            <option value="compensatory_off">
              Franco compensatorio (usa horas a favor)
            </option>
            <option value="absent_unjustified">Falta injustificada</option>
            <option value="absent_justified">Falta justificada</option>
          </Select>
          <p className="text-xs text-muted-foreground">
            Vacaciones se registran en el módulo Vacaciones.
          </p>
        </div>
      </div>

      {worked && (
        <>
          <div className="grid gap-4 md:grid-cols-5">
            <div className="space-y-2">
              <Label htmlFor="shiftLabel">Turno</Label>
              <Input
                id="shiftLabel"
                name="shiftLabel"
                list="shift-ideas"
                value={shiftLabel}
                onChange={(e) => setShiftLabel(e.target.value)}
                placeholder="Mañana, Tarde…"
              />
              <datalist id="shift-ideas">
                {SHIFT_IDEAS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="space-y-2">
              <Label htmlFor="startTime">Entrada</Label>
              <Input
                id="startTime"
                name="startTime"
                type="time"
                value={startTime}
                onChange={(e) => handleTimeChange(e.target.value, endTime)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="endTime">Salida</Label>
              <Input
                id="endTime"
                name="endTime"
                type="time"
                value={endTime}
                onChange={(e) => handleTimeChange(startTime, e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="hoursWorked">
                Horas trabajadas {isHourly ? "*" : ""}
              </Label>
              <Input
                id="hoursWorked"
                name="hoursWorked"
                inputMode="decimal"
                value={hoursWorked}
                onChange={(e) => setHoursWorked(e.target.value)}
                placeholder="Ej. 7"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="lateMinutes">Llegada tarde (min)</Label>
              <Input
                id="lateMinutes"
                name="lateMinutes"
                type="number"
                min={0}
                step={1}
                defaultValue={initial.lateMinutes}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border/80 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <Label
                  htmlFor="bankedHours"
                  className="flex items-center gap-1.5 text-xs font-semibold"
                >
                  <History className="size-3.5 text-primary" aria-hidden="true" />
                  ¿Guardar horas para compensar con franco después?
                </Label>
                <p className="text-xs text-muted-foreground">
                  Dejalo en <strong>0</strong> para pagar todas las horas a valor normal
                  en el mes. Si trabajó en su franco o hizo horas de más para devolver
                  con descanso, indicá cuántas horas van al saldo a favor.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="bankedHours"
                  name="bankedHours"
                  inputMode="decimal"
                  value={bankedHours}
                  onChange={(e) => setBankedHours(e.target.value)}
                  className="w-24"
                  placeholder="0"
                />
                <span className="text-xs text-muted-foreground">hs</span>
                {hoursWorked && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBankedHours(hoursWorked)}
                  >
                    Toda la jornada ({hoursWorked} hs)
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                name="isHoliday"
                checked={isHoliday}
                onChange={(e) => setIsHoliday(e.target.checked)}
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
                disabled={!isHoliday}
                className="w-44"
              >
                <option value="1">Completa</option>
                <option value="0.5">Media jornada</option>
              </Select>
            </div>
          </div>
        </>
      )}

      {compOff && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="compensatedHours">
                Horas que compensa este franco *
              </Label>
              <Input
                id="compensatedHours"
                name="compensatedHours"
                inputMode="decimal"
                required
                value={compensatedHours}
                onChange={(e) => setCompensatedHours(e.target.value)}
                placeholder="Ej. 7"
              />
            </div>
            <p className="text-xs text-teal-900">
              Se descontarán estas horas del saldo a favor del empleado y{" "}
              <strong>se liquidarán como horas normales trabajadas</strong> en este mes
              (sin perder presentismo).
            </p>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="notes">Nota (opcional)</Label>
        <Textarea
          id="notes"
          name="notes"
          defaultValue={initial.notes}
          placeholder="Ej. Certificado médico, cubrió turno tarde…"
        />
      </div>

      <div className="space-y-2 rounded-xl border border-border/80 bg-slate-50/50 p-3.5">
        <Label htmlFor="attachment" className="flex items-center gap-1.5">
          <Paperclip className="size-4" aria-hidden="true" /> Adjunto / certificado
          (opcional)
        </Label>
        {initial.attachmentName && initial.recordId && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
            <a
              href={`/api/attendance/${initial.recordId}/attachment`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 font-medium text-primary hover:underline"
            >
              <Paperclip className="size-3.5" aria-hidden="true" />{" "}
              {initial.attachmentName}
            </a>
            <label className="flex items-center gap-1.5 text-xs text-destructive">
              <input
                type="checkbox"
                name="removeAttachment"
                className="size-3.5 accent-destructive"
              />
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
          PDF, JPG, PNG o WEBP (hasta 5 MB). Se guarda en Storage privado.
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
          <Link href={`/attendance?branch=${gridBranchId}&week=${weekStart}`}>
            Volver a la grilla
          </Link>
        </Button>
      </div>
    </form>
  );
}
