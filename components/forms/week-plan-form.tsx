"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, Loader2, Lock, Pencil } from "lucide-react";

import { saveEmployeeWeekAction } from "@/actions/planning.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { computeHoursFromTimeRange } from "@/domain/schedules";
import { cn } from "@/lib/utils";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";
import type { BranchWithTemplatesOption } from "./planning-forms";

export interface DayState {
  status: "work" | "day_off";
  branchId: string;
  shiftLabel: string;
  startTime: string;
  endTime: string;
  hours: string;
}

export interface WeekDayInitial {
  dateISO: string;
  weekday: number;
  label: string;
  /** Motivo por el que no se puede planificar (vacaciones, fuera de relación laboral). */
  locked: string | null;
  holiday: string | null;
  hasAttendance: boolean;
  manual: boolean;
  plan: DayState | null;
}

const toNumber = (h: string) => Number(h.replace(",", ".")) || 0;

/** "7.00" → "7", "4.50" → "4,5" */
const toInput = (h: string) => String(Number(h)).replace(".", ",");

function hoursBetween(start: string, end: string): string | null {
  const h = computeHoursFromTimeRange(start, end);
  return h == null ? null : toInput(h);
}

export function WeekPlanForm({
  employeeId,
  homeBranchId,
  weekStartISO,
  nextMondayISO,
  defaultRepeatISO,
  maxRepeatISO,
  days,
  branches,
  fallback,
  workISOAround,
  coveredByOthers,
}: {
  employeeId: string;
  homeBranchId: string;
  weekStartISO: string;
  nextMondayISO: string;
  defaultRepeatISO: string;
  maxRepeatISO: string;
  days: WeekDayInitial[];
  branches: BranchWithTemplatesOption[];
  /** Turno a ofrecer si la sucursal no tiene franjas para ese día. */
  fallback: { label: string; hours: string };
  /** Días trabajados de las semanas vecinas, para contar la racha. */
  workISOAround: string[];
  /** Claves "sucursal|fecha" que ya cubre algún compañero. */
  coveredByOthers: string[];
}) {
  const [state, formAction, pending] = useActionState(saveEmployeeWeekAction, null);
  const [plans, setPlans] = useState<(DayState | null)[]>(() => days.map((d) => d.plan));
  const [open, setOpen] = useState<number | null>(null);
  const [scope, setScope] = useState<"week" | "repeat">("week");

  const setDay = (i: number, next: DayState) =>
    setPlans((prev) => prev.map((p, idx) => (idx === i ? next : p)));
  const patchDay = (i: number, patch: Partial<DayState>) =>
    setPlans((prev) => prev.map((p, idx) => (idx === i && p ? { ...p, ...patch } : p)));

  const isChanged = (i: number) => !isSame(days[i].plan, plans[i]);
  const isWorking = (i: number) => !days[i].locked && plans[i]?.status === "work";
  const totalHours = plans.reduce(
    (sum, p, i) => sum + (p && isWorking(i) ? toNumber(p.hours) : 0),
    0,
  );
  const warnings = buildWarnings();

  // Avisos: informan, nunca bloquean.
  function buildWarnings(): string[] {
    const list: string[] = [];
    if (days.every((_, i) => isWorking(i))) list.push("La semana queda sin ningún franco.");

    const workSet = new Set([
      ...workISOAround,
      ...days.filter((_, i) => isWorking(i)).map((d) => d.dateISO),
    ]);
    const streakUntil = (iso: string) => {
      let count = 0;
      let time = Date.parse(iso);
      while (workSet.has(new Date(time).toISOString().slice(0, 10))) {
        count += 1;
        time -= 86_400_000;
      }
      return count;
    };
    const maxStreak = Math.max(...days.map((d) => streakUntil(d.dateISO)));
    if (maxStreak > 6) list.push(`Llega a ${maxStreak} días seguidos de trabajo sin franco.`);

    days.forEach((d, i) => {
      if (!isChanged(i)) return;
      const before = d.plan;
      const after = plans[i];
      const leavesBranch =
        before?.status === "work" &&
        !(after?.status === "work" && after.branchId === before.branchId);
      if (leavesBranch && !coveredByOthers.includes(`${before.branchId}|${d.dateISO}`)) {
        const name = branches.find((b) => b.id === before.branchId)?.name ?? "La sucursal";
        list.push(`${name} queda sin nadie el ${d.label}.`);
      }
      if (d.hasAttendance) {
        list.push(
          `El ${d.label} ya tiene asistencia cargada: este cambio no la modifica, corregila en Asistencia.`,
        );
      }
    });
    return list;
  }

  const payload = days.flatMap((d, i) => {
    const p = plans[i];
    return p && !d.locked ? [{ date: d.dateISO, ...p }] : [];
  });

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="weekStart" value={weekStartISO} />
      <input type="hidden" name="days" value={JSON.stringify(payload)} />
      <FormError message={state && !state.ok ? state.error : null} />

      <ul className="space-y-2">
        {days.map((d, i) => {
          const plan = plans[i];
          const changed = isChanged(i);
          const branchId = plan?.branchId ?? homeBranchId;
          const branch = branches.find((b) => b.id === branchId);
          const options = shiftOptions(branch, branchId, d.weekday, fallback);
          const custom = plan?.status === "work" && !options.some((o) => isSame(o, plan));

          return (
            <li
              key={d.dateISO}
              className={cn(
                "rounded-xl border border-border/80 bg-card p-3",
                changed && "border-primary/50 ring-1 ring-primary/20",
              )}
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="w-28 shrink-0">
                  <p className="text-sm font-semibold">{d.label}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {changed ? "Sin guardar" : d.manual ? "● Cambio a mano" : d.holiday}
                  </p>
                </div>

                {d.locked ? (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Lock className="size-3.5" aria-hidden="true" /> {d.locked}
                  </p>
                ) : (
                  <>
                    <div
                      role="group"
                      aria-label={`Turno del ${d.label}`}
                      className="flex flex-1 flex-wrap gap-1.5"
                    >
                      {options.map((o) => {
                        const selected = isSame(o, plan);
                        return (
                          <Button
                            key={o.shiftLabel}
                            type="button"
                            size="sm"
                            variant={selected ? "default" : "outline"}
                            aria-pressed={selected}
                            onClick={() => setDay(i, o)}
                            title={
                              o.startTime
                                ? `${o.startTime}–${o.endTime} · ${o.hours} hs`
                                : undefined
                            }
                          >
                            {o.shiftLabel}
                          </Button>
                        );
                      })}
                      <Button
                        type="button"
                        size="sm"
                        variant={plan?.status === "day_off" ? "default" : "outline"}
                        aria-pressed={plan?.status === "day_off"}
                        onClick={() => {
                          setDay(i, {
                            status: "day_off",
                            branchId,
                            shiftLabel: "",
                            startTime: "",
                            endTime: "",
                            hours: "0",
                          });
                          setOpen(null);
                        }}
                      >
                        Franco
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={custom ? "default" : "ghost"}
                        aria-expanded={open === i}
                        onClick={() => {
                          if (plan?.status !== "work") setDay(i, options[0]);
                          setOpen(open === i ? null : i);
                        }}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        {custom ? "A medida" : "Horario / sucursal"}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {describe(plan, homeBranchId, branch?.name)}
                    </p>
                  </>
                )}
              </div>

              {open === i && plan?.status === "work" && !d.locked && (
                <div className="mt-3 grid gap-2.5 border-t border-border/70 pt-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="space-y-1">
                    <Label htmlFor={`wk-branch-${i}`} className="text-xs">
                      Sucursal
                    </Label>
                    <Select
                      id={`wk-branch-${i}`}
                      value={plan.branchId}
                      onChange={(e) => patchDay(i, { branchId: e.target.value })}
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`wk-label-${i}`} className="text-xs">
                      Nombre del turno
                    </Label>
                    <Input
                      id={`wk-label-${i}`}
                      value={plan.shiftLabel}
                      onChange={(e) => patchDay(i, { shiftLabel: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`wk-start-${i}`} className="text-xs">
                      Entrada
                    </Label>
                    <Input
                      id={`wk-start-${i}`}
                      type="time"
                      value={plan.startTime}
                      onChange={(e) =>
                        patchDay(i, {
                          startTime: e.target.value,
                          hours: hoursBetween(e.target.value, plan.endTime) ?? plan.hours,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`wk-end-${i}`} className="text-xs">
                      Salida
                    </Label>
                    <Input
                      id={`wk-end-${i}`}
                      type="time"
                      value={plan.endTime}
                      onChange={(e) =>
                        patchDay(i, {
                          endTime: e.target.value,
                          hours: hoursBetween(plan.startTime, e.target.value) ?? plan.hours,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`wk-hours-${i}`} className="text-xs">
                      Horas
                    </Label>
                    <Input
                      id={`wk-hours-${i}`}
                      inputMode="decimal"
                      value={plan.hours}
                      onChange={(e) => patchDay(i, { hours: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {warnings.length > 0 && (
        <ul
          aria-live="polite"
          className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {warnings.map((w) => (
            <li key={w} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {w}
            </li>
          ))}
        </ul>
      )}

      <fieldset className="space-y-2 rounded-xl border border-border/80 bg-slate-50/60 p-3.5">
        <legend className="sr-only">Alcance del cambio</legend>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="radio"
            name="scope"
            value="week"
            checked={scope === "week"}
            onChange={() => setScope("week")}
            className="mt-1 accent-primary"
          />
          <span>
            <strong className="font-medium">Solo esta semana.</strong>{" "}
            <span className="text-muted-foreground">
              Lo que cambies queda como excepción y no se pisa al autocompletar.
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="radio"
            name="scope"
            value="repeat"
            checked={scope === "repeat"}
            onChange={() => setScope("repeat")}
            className="mt-1 accent-primary"
          />
          <span>
            <strong className="font-medium">Repetir cada semana.</strong>{" "}
            <span className="text-muted-foreground">
              Pasa a ser su rutina. Respeta los cambios a mano de las semanas siguientes.
            </span>
          </span>
        </label>
        {scope === "repeat" && (
          <div className="flex items-center gap-2 pl-6">
            <Label htmlFor="wk-until" className="text-xs">
              Hasta
            </Label>
            <Input
              id="wk-until"
              name="repeatUntil"
              type="date"
              required
              min={nextMondayISO}
              max={maxRepeatISO}
              defaultValue={defaultRepeatISO}
              className="w-44"
            />
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Horas de la semana:{" "}
          <strong className="text-foreground">{String(totalHours).replace(".", ",")}</strong>
        </p>
        <Button
          type="submit"
          disabled={pending || (scope === "week" && !days.some((_, i) => isChanged(i)))}
        >
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : (
            "Guardar semana"
          )}
        </Button>
      </div>
    </form>
  );
}

function isSame(a: DayState | null, b: DayState | null): boolean {
  if (!a || !b) return a === b;
  if (a.status !== b.status || a.branchId !== b.branchId) return false;
  if (a.status === "day_off") return true;
  return (
    a.shiftLabel === b.shiftLabel &&
    a.startTime === b.startTime &&
    a.endTime === b.endTime &&
    toNumber(a.hours) === toNumber(b.hours)
  );
}

function shiftOptions(
  branch: BranchWithTemplatesOption | undefined,
  branchId: string,
  weekday: number,
  fallback: { label: string; hours: string },
): DayState[] {
  const templates = (branch?.templates ?? []).filter((t) => t.daysOfWeek.includes(weekday));
  if (templates.length === 0) {
    return [
      {
        status: "work",
        branchId,
        shiftLabel: fallback.label,
        startTime: "",
        endTime: "",
        hours: fallback.hours,
      },
    ];
  }
  return templates.map((t) => ({
    status: "work",
    branchId,
    shiftLabel: t.name,
    startTime: t.startTime,
    endTime: t.endTime,
    hours: toInput(t.hours),
  }));
}

function describe(plan: DayState | null, homeBranchId: string, branchName?: string): string {
  if (!plan) return "Sin planificar";
  if (plan.status === "day_off") return "Descansa";
  const time = plan.startTime && plan.endTime ? `${plan.startTime}–${plan.endTime} · ` : "";
  const where = plan.branchId !== homeBranchId && branchName ? ` · ${branchName}` : "";
  return `${time}${plan.hours} hs${where}`;
}
