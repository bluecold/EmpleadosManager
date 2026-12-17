"use client";

import { useActionState, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarRange, Loader2, Wand2, X } from "lucide-react";
import Link from "next/link";

import {
  assignMonthRotationAction,
  upsertPlannedCellAction,
} from "@/actions/planning.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { UTC_WEEKDAY_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";
import { MoveRestForm } from "./move-rest-form";

export interface BranchWithTemplatesOption {
  id: string;
  name: string;
  templates: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    hours: string;
    daysOfWeek: number[];
  }[];
}

export interface PlanningEmployeeOption {
  id: string;
  fullName: string;
  role: "vendedor" | "administrativo";
  branchId: string;
  branchName: string;
  defaultHours: string;
  defaultShift: string;
}

const ORDERED_REST_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export function MonthlySellerRotationForm({
  month,
  year,
  branchFilter,
  employees,
  branches,
}: {
  month: number;
  year: number;
  branchFilter?: string;
  employees: PlanningEmployeeOption[];
  branches: BranchWithTemplatesOption[];
}) {
  const [state, formAction, pending] = useActionState(assignMonthRotationAction, null);
  const sellers = employees.filter((e) => e.role === "vendedor");
  const list = sellers.length > 0 ? sellers : employees;

  const [empId, setEmpId] = useState(list[0]?.id ?? "");
  const selectedEmp = list.find((e) => e.id === empId);
  const [branchId, setBranchId] = useState(
    selectedEmp?.branchId ?? branches[0]?.id ?? "",
  );
  const [shiftLabel, setShiftLabel] = useState("Mañana");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("17:00");
  const [dailyHours, setDailyHours] = useState("7");
  const [restWeekday, setRestWeekday] = useState("0");

  const activeBranch = branches.find((b) => b.id === branchId);

  function handleEmpChange(newId: string) {
    setEmpId(newId);
    const emp = list.find((e) => e.id === newId);
    if (emp) {
      setBranchId(emp.branchId);
      if (emp.defaultHours) setDailyHours(emp.defaultHours);
      if (emp.defaultShift) setShiftLabel(emp.defaultShift);
    }
  }

  function applyTemplate(tplId: string) {
    const tpl = activeBranch?.templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setShiftLabel(tpl.name);
    setStartTime(tpl.startTime);
    setEndTime(tpl.endTime);
    setDailyHours(tpl.hours);
  }

  return (
    <form {...keepFormValues(formAction)} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="branchFilter" value={branchFilter ?? ""} />

      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <div className="space-y-1 lg:col-span-3">
          <Label htmlFor="rot-emp" className="block truncate text-xs">
            Empleado (6×1) *
          </Label>
          <Select
            id="rot-emp"
            name="employeeId"
            value={empId}
            onChange={(e) => handleEmpChange(e.target.value)}
            required
          >
            {list.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName} ({e.branchName})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="rot-branch" className="block truncate text-xs">
            Sucursal del mes *
          </Label>
          <Select
            id="rot-branch"
            name="branchId"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            required
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="rot-tpl" className="block truncate text-xs">
            Franja del local
          </Label>
          <Select
            id="rot-tpl"
            defaultValue=""
            onChange={(e) => applyTemplate(e.target.value)}
          >
            <option value="">Personalizado…</option>
            {(activeBranch?.templates ?? [])
              .filter((t) => !(t.daysOfWeek.length === 1 && t.daysOfWeek[0] === 0))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.startTime}–{t.endTime})
                </option>
              ))}
          </Select>
        </div>

        <div className="space-y-1 lg:col-span-3">
          <Label htmlFor="rot-rest" className="block truncate text-xs">
            Franco semanal *
          </Label>
          <Select
            id="rot-rest"
            name="restWeekday"
            value={restWeekday}
            onChange={(e) => setRestWeekday(e.target.value)}
          >
            {ORDERED_REST_DAYS.map((d) => (
              <option key={d} value={d}>
                {d === 0
                  ? "Domingo (no va domingos)"
                  : `${UTC_WEEKDAY_LABELS[d]} (trabaja domingos)`}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="rot-hours" className="block truncate text-xs">
            Horas/día *
          </Label>
          <Input
            id="rot-hours"
            name="dailyHours"
            inputMode="decimal"
            value={dailyHours}
            onChange={(e) => setDailyHours(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="rot-label" className="text-xs text-muted-foreground">
              Turno
            </Label>
            <Input
              id="rot-label"
              name="shiftLabel"
              value={shiftLabel}
              onChange={(e) => setShiftLabel(e.target.value)}
              className="w-36"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rot-start" className="text-xs text-muted-foreground">
              Entrada
            </Label>
            <Input
              id="rot-start"
              name="startTime"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-32"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rot-end" className="text-xs text-muted-foreground">
              Salida
            </Label>
            <Input
              id="rot-end"
              name="endTime"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-32"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-1.5 pb-2 text-xs text-muted-foreground">
          <input type="checkbox" name="includeManual" className="size-3.5 accent-primary" />
          Reemplazar también los cambios a mano
        </label>

        <Button type="submit" size="sm" disabled={pending || list.length === 0}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Aplicando…
            </>
          ) : (
            <>
              <Wand2 className="size-4" aria-hidden="true" /> Asignar todo el mes
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

export interface PlannedCellData {
  status: "work" | "day_off";
  branchId: string;
  branchName: string;
  shiftLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  plannedHours: string;
  /** Excepción cargada a mano: las herramientas masivas la respetan. */
  manual: boolean;
  notes: string | null;
}

export function InteractivePlanningCell({
  month,
  year,
  branchFilter,
  employee,
  dateISO,
  dateLabel,
  isSunday,
  isVacation,
  cell,
  branches,
}: {
  month: number;
  year: number;
  branchFilter?: string;
  employee: PlanningEmployeeOption;
  dateISO: string;
  dateLabel: string;
  isSunday: boolean;
  isVacation: boolean;
  cell: PlannedCellData | null;
  branches: BranchWithTemplatesOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(upsertPlannedCellAction, null);

  const [status, setStatus] = useState<"work" | "day_off">(cell?.status ?? "work");
  const [branchId, setBranchId] = useState(cell?.branchId ?? employee.branchId);
  const [shiftLabel, setShiftLabel] = useState(
    cell?.shiftLabel ?? employee.defaultShift ?? "Mañana",
  );
  const [startTime, setStartTime] = useState(cell?.startTime ?? "");
  const [endTime, setEndTime] = useState(cell?.endTime ?? "");
  const [hours, setHours] = useState(
    cell && Number(cell.plannedHours) > 0
      ? cell.plannedHours.replace(".", ",")
      : employee.defaultHours || "7",
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (isVacation) {
    return (
      <span
        className="block rounded border border-violet-200 bg-violet-50 px-1 py-1 text-center text-[10px] font-semibold text-violet-800"
        title="Vacaciones registradas"
      >
        VAC
      </span>
    );
  }

  const isOtherBranch = cell && cell.branchId !== employee.branchId;
  const activeBranch = branches.find((b) => b.id === branchId);

  let pillText = "—";
  let pillClass =
    "border-dashed border-transparent text-muted-foreground/60 hover:border-border hover:bg-secondary/60";
  let titleText = `${employee.fullName} · ${dateLabel}: sin planificar (clic para asignar)`;

  if (cell) {
    if (cell.status === "day_off") {
      pillText = "FR";
      pillClass =
        "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/80";
      titleText = `${employee.fullName} · ${dateLabel}: Franco${cell.notes ? ` (${cell.notes})` : ""}`;
    } else {
      const hShort = Number(cell.plannedHours);
      const tag = cell.shiftLabel
        ? cell.shiftLabel.slice(0, 1).toUpperCase()
        : "";
      pillText = `${tag ? `${tag} ` : ""}${hShort}h`;
      pillClass = isOtherBranch
        ? "border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
        : "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100";
      const timeStr =
        cell.startTime && cell.endTime ? ` (${cell.startTime}–${cell.endTime})` : "";
      titleText = `${employee.fullName} · ${dateLabel}: ${cell.shiftLabel ?? "Trabaja"}${timeStr} · ${hShort} hs en ${cell.branchName}${cell.notes ? ` · ${cell.notes}` : ""}`;
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={titleText}
        className={cn(
          "relative w-full cursor-pointer rounded border px-1 py-1 text-center font-mono text-[10px] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
          pillClass,
          isSunday && !cell && "bg-amber-50/40",
        )}
      >
        {cell?.manual && (
          <span
            className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary"
            aria-hidden="true"
          />
        )}
        <span className="block truncate">{pillText}</span>
        {isOtherBranch && cell?.status === "work" && (
          <span className="block truncate font-sans text-[9px] font-medium text-sky-700">
            {cell.branchName.replace(/^Sucursal\s+/i, "")}
          </span>
        )}
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-slate-950/50 p-4 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label={`Planificar ${employee.fullName}`}
                className="w-full max-w-md rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{employee.fullName}</h3>
                    <p className="text-xs text-muted-foreground">
                      {dateLabel}
                      {cell?.manual && " · cambio a mano"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Cerrar"
                    className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <Link
                  href={`/planning/week?employee=${employee.id}&date=${dateISO}`}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <CalendarRange className="size-4" aria-hidden="true" /> Editar toda la semana
                </Link>

                {cell?.status === "day_off" && (
                  <div className="mt-3 rounded-lg border border-border/80 bg-slate-50/60 p-3">
                    <MoveRestForm
                      employeeId={employee.id}
                      restDays={[{ dateISO, label: dateLabel }]}
                      month={{ month, year, branch: branchFilter }}
                    />
                  </div>
                )}

                <form {...keepFormValues(formAction)} className="mt-4 space-y-3.5">
                  <input type="hidden" name="month" value={month} />
                  <input type="hidden" name="year" value={year} />
                  <input type="hidden" name="branchFilter" value={branchFilter ?? ""} />
                  <input type="hidden" name="employeeId" value={employee.id} />
                  <input type="hidden" name="date" value={dateISO} />

                  <FormError message={state && !state.ok ? state.error : null} />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="cell-status" className="text-xs">
                        Estado *
                      </Label>
                      <Select
                        id="cell-status"
                        name="status"
                        value={status}
                        onChange={(e) =>
                          setStatus(e.target.value as "work" | "day_off")
                        }
                      >
                        <option value="work">Trabaja</option>
                        <option value="day_off">Franco</option>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="cell-branch" className="text-xs">
                        Sucursal *
                      </Label>
                      <Select
                        id="cell-branch"
                        name="branchId"
                        value={branchId}
                        onChange={(e) => setBranchId(e.target.value)}
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  {status === "work" && (
                    <>
                      {(activeBranch?.templates.length ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activeBranch!.templates.map((t) => (
                            <Button
                              key={t.id}
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setShiftLabel(t.name);
                                setStartTime(t.startTime);
                                setEndTime(t.endTime);
                                setHours(t.hours.replace(".", ","));
                              }}
                            >
                              {t.name} ({t.startTime}–{t.endTime})
                            </Button>
                          ))}
                        </div>
                      )}

                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label htmlFor="cell-label" className="text-xs">
                            Turno
                          </Label>
                          <Input
                            id="cell-label"
                            name="shiftLabel"
                            value={shiftLabel}
                            onChange={(e) => setShiftLabel(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="cell-start" className="text-xs">
                            Entrada
                          </Label>
                          <Input
                            id="cell-start"
                            name="startTime"
                            type="time"
                            value={startTime}
                            onChange={(e) => setStartTime(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="cell-end" className="text-xs">
                            Salida
                          </Label>
                          <Input
                            id="cell-end"
                            name="endTime"
                            type="time"
                            value={endTime}
                            onChange={(e) => setEndTime(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="cell-hours" className="text-xs">
                          Horas planificadas *
                        </Label>
                        <Input
                          id="cell-hours"
                          name="plannedHours"
                          inputMode="decimal"
                          value={hours}
                          onChange={(e) => setHours(e.target.value)}
                          required
                        />
                      </div>
                    </>
                  )}

                  <div className="space-y-1">
                    <Label htmlFor="cell-notes" className="text-xs">
                      Nota (opcional)
                    </Label>
                    <Input
                      id="cell-notes"
                      name="notes"
                      defaultValue={cell?.notes ?? ""}
                      placeholder="Ej. Refuerzo por demanda en otro local"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setOpen(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" size="sm" disabled={pending}>
                      {pending ? "Guardando…" : "Guardar día"}
                    </Button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
