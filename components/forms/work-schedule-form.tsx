"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";

import {
  addCompensatoryAdjustmentAction,
  liquidateCompensatoryAction,
  upsertWorkScheduleAction,
} from "@/actions/planning.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { UTC_WEEKDAY_LABELS } from "@/lib/labels";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

const ORDERED_DAYS = [1, 2, 3, 4, 5, 6, 0] as const; // Lun..Dom

type DayRow = {
  work: boolean;
  label: string;
  hours: string;
  start: string;
  end: string;
};

function buildMonFriState(hours: string, endHour: string): Record<number, DayRow> {
  const out: Record<number, DayRow> = {};
  for (let d = 0; d <= 6; d++) {
    const isWeekday = d >= 1 && d <= 5;
    out[d] = {
      work: isWeekday,
      label: "",
      hours: isWeekday ? hours : "0",
      start: isWeekday ? "09:00" : "",
      end: isWeekday ? endHour : "",
    };
  }
  return out;
}

export interface ShiftOption {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  hours: string;
  daysOfWeek: number[];
}

export function WorkScheduleForm({
  employeeId,
  defaultRole,
  todayISO,
  shifts,
}: {
  employeeId: string;
  defaultRole: "vendedor" | "administrativo";
  todayISO: string;
  /** Franjas de la sucursal del empleado. */
  shifts: ShiftOption[];
}) {
  const action = upsertWorkScheduleAction.bind(null, employeeId);
  const [state, formAction, pending] = useActionState(action, null);

  const [kind, setKind] = useState<"fixed_weekly" | "rotating_6x1">(
    defaultRole === "administrativo" ? "fixed_weekly" : "rotating_6x1",
  );
  const [dailyHours, setDailyHours] = useState(
    defaultRole === "administrativo" ? "6" : "7",
  );
  const [shiftLabel, setShiftLabel] = useState(
    defaultRole === "administrativo" ? "Administración" : "Mañana",
  );
  const [startTime, setStartTime] = useState(
    defaultRole === "administrativo" ? "09:00" : "10:00",
  );
  const [endTime, setEndTime] = useState(
    defaultRole === "administrativo" ? "15:00" : "17:00",
  );
  const [restWeekday, setRestWeekday] = useState("0");
  const [days, setDays] = useState<Record<number, DayRow>>(() =>
    buildMonFriState("6", "15:00"),
  );

  function applyQuickPreset(
    preset:
      | "admin_4"
      | "admin_6"
      | "admin_8"
      | "seller_7_m"
      | "seller_7_t"
      | "seller_4",
  ) {
    if (preset === "admin_4") {
      setKind("fixed_weekly");
      setDailyHours("4");
      setShiftLabel("Admin 4 hs");
      setStartTime("09:00");
      setEndTime("13:00");
      setDays(buildMonFriState("4", "13:00"));
    } else if (preset === "admin_6") {
      setKind("fixed_weekly");
      setDailyHours("6");
      setShiftLabel("Admin 6 hs");
      setStartTime("09:00");
      setEndTime("15:00");
      setDays(buildMonFriState("6", "15:00"));
    } else if (preset === "admin_8") {
      setKind("fixed_weekly");
      setDailyHours("8");
      setShiftLabel("Admin 8 hs");
      setStartTime("09:00");
      setEndTime("17:00");
      setDays(buildMonFriState("8", "17:00"));
    } else if (preset === "seller_7_m") {
      setKind("rotating_6x1");
      setDailyHours("7");
      setShiftLabel("Mañana");
      setStartTime("10:00");
      setEndTime("17:00");
      setRestWeekday("0");
    } else if (preset === "seller_7_t") {
      setKind("rotating_6x1");
      setDailyHours("7");
      setShiftLabel("Tarde");
      setStartTime("15:00");
      setEndTime("22:00");
      setRestWeekday("0");
    } else if (preset === "seller_4") {
      setKind("rotating_6x1");
      setDailyHours("4");
      setShiftLabel("Part-time 4 hs");
      setStartTime("18:00");
      setEndTime("22:00");
      setRestWeekday("0");
    }
  }

  /** Semana de 6 días con turnos mezclados, para ajustar día por día. */
  function applyMixedPreset() {
    setKind("fixed_weekly");
    setDailyHours("7");
    setShiftLabel("");
    const next: Record<number, DayRow> = {
      0: { work: false, label: "", hours: "0", start: "", end: "" },
    };
    for (let d = 1; d <= 6; d++) {
      const morning = d <= 3;
      const usable = shifts.filter((s) => s.daysOfWeek.includes(d));
      const shift = morning ? usable[0] : (usable[1] ?? usable[0]);
      next[d] = {
        work: true,
        label: shift?.name ?? (morning ? "Mañana" : "Tarde"),
        hours: shift?.hours ?? "7",
        start: shift?.startTime ?? (morning ? "10:00" : "15:00"),
        end: shift?.endTime ?? (morning ? "17:00" : "22:00"),
      };
    }
    setDays(next);
  }

  function updateDay(d: number, patch: Partial<DayRow>) {
    setDays((prev) => ({
      ...prev,
      [d]: { ...prev[d], ...patch },
    }));
  }

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-muted-foreground">
          Atajos rápidos:
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => applyQuickPreset("admin_4")}
        >
          Admin Lun–Vie 4 hs
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => applyQuickPreset("admin_6")}
        >
          Admin Lun–Vie 6 hs
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => applyQuickPreset("admin_8")}
        >
          Admin Lun–Vie 8 hs
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => applyQuickPreset("seller_7_m")}
        >
          Vendedor 6×1 Mañana (7 hs)
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => applyQuickPreset("seller_7_t")}
        >
          Vendedor 6×1 Tarde (7 hs)
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => applyQuickPreset("seller_4")}
        >
          Vendedor 6×1 (4 hs)
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={applyMixedPreset}>
          Turnos mezclados (Mañana y Tarde)
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="ws-effective">Vigente desde *</Label>
          <Input
            id="ws-effective"
            name="effectiveFrom"
            type="date"
            required
            defaultValue={todayISO}
          />
          <p className="text-[11px] text-muted-foreground">
            Ej. 1º del próximo mes si cambia de 4 a 6 hs.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ws-kind">Esquema *</Label>
          <Select
            id="ws-kind"
            name="kind"
            value={kind}
            onChange={(e) =>
              setKind(e.target.value as "fixed_weekly" | "rotating_6x1")
            }
          >
            <option value="rotating_6x1">Mismo turno toda la semana (6×1)</option>
            <option value="fixed_weekly">Semana a medida (turno de cada día)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ws-hours">Horas por jornada *</Label>
          <Input
            id="ws-hours"
            name="dailyHours"
            required
            inputMode="decimal"
            value={dailyHours}
            onChange={(e) => setDailyHours(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ws-label">Etiqueta de turno</Label>
          <Input
            id="ws-label"
            name="shiftLabel"
            value={shiftLabel}
            onChange={(e) => setShiftLabel(e.target.value)}
            placeholder="Mañana, Tarde, Admin…"
          />
        </div>
      </div>

      {kind === "rotating_6x1" ? (
        <div className="grid gap-3 rounded-xl border border-border/80 bg-slate-50/60 p-3.5 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="ws-start">Entrada base</Label>
            <Input
              id="ws-start"
              name="startTime"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ws-end">Salida base</Label>
            <Input
              id="ws-end"
              name="endTime"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ws-rest">Franco semanal base</Label>
            <Select
              id="ws-rest"
              name="restWeekday"
              value={restWeekday}
              onChange={(e) => setRestWeekday(e.target.value)}
            >
              {ORDERED_DAYS.map((d) => (
                <option key={d} value={d}>
                  {UTC_WEEKDAY_LABELS[d]}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : (
        <div className="space-y-2 rounded-xl border border-border/80 bg-slate-50/60 p-3.5">
          <input type="hidden" name="startTime" value={startTime} />
          <input type="hidden" name="endTime" value={endTime} />
          <input type="hidden" name="restWeekday" value="0" />
          <p className="text-xs font-medium text-muted-foreground">
            Días y horarios específicos de la semana (los días desmarcados quedan como Franco):
          </p>
          <div className="grid gap-2">
            {ORDERED_DAYS.map((d) => {
              const row = days[d];
              return (
                <div
                  key={d}
                  className="grid items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 sm:grid-cols-[130px_1.3fr_1fr_1fr_100px]"
                >
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      name={`day_${d}_work`}
                      checked={row.work}
                      onChange={(e) =>
                        updateDay(d, {
                          work: e.target.checked,
                          hours: e.target.checked
                            ? row.hours === "0"
                              ? dailyHours
                              : row.hours
                            : "0",
                        })
                      }
                      className="size-4 accent-primary"
                    />
                    {UTC_WEEKDAY_LABELS[d]}
                  </label>
                  <div>
                    <Input
                      name={`day_${d}_label`}
                      list={`ws-shifts-${d}`}
                      disabled={!row.work}
                      value={row.label}
                      onChange={(e) => {
                        const shift = shifts.find((s) => s.name === e.target.value);
                        updateDay(
                          d,
                          shift
                            ? {
                                label: shift.name,
                                start: shift.startTime,
                                end: shift.endTime,
                                hours: shift.hours,
                              }
                            : { label: e.target.value },
                        );
                      }}
                      placeholder={shiftLabel || "Turno"}
                      aria-label={`Turno ${UTC_WEEKDAY_LABELS[d]}`}
                    />
                    <datalist id={`ws-shifts-${d}`}>
                      {shifts
                        .filter((s) => s.daysOfWeek.includes(d))
                        .map((s) => (
                          <option key={s.id} value={s.name} />
                        ))}
                    </datalist>
                  </div>
                  <Input
                    type="time"
                    name={`day_${d}_start`}
                    disabled={!row.work}
                    value={row.start}
                    onChange={(e) => updateDay(d, { start: e.target.value })}
                    aria-label={`Entrada ${UTC_WEEKDAY_LABELS[d]}`}
                  />
                  <Input
                    type="time"
                    name={`day_${d}_end`}
                    disabled={!row.work}
                    value={row.end}
                    onChange={(e) => updateDay(d, { end: e.target.value })}
                    aria-label={`Salida ${UTC_WEEKDAY_LABELS[d]}`}
                  />
                  <div className="flex items-center gap-1">
                    <Input
                      name={`day_${d}_hours`}
                      inputMode="decimal"
                      disabled={!row.work}
                      value={row.work ? row.hours : ""}
                      onChange={(e) => updateDay(d, { hours: e.target.value })}
                      placeholder="hs"
                      aria-label={`Horas ${UTC_WEEKDAY_LABELS[d]}`}
                    />
                    <span className="text-xs text-muted-foreground">hs</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1 space-y-1.5">
          <Label htmlFor="ws-notes">Nota del cambio (opcional)</Label>
          <Input
            id="ws-notes"
            name="notes"
            placeholder="Ej. Pasa de 4 hs a 6 hs a partir de este mes"
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : (
            "Guardar régimen horario"
          )}
        </Button>
      </div>
    </form>
  );
}

export function CompensatoryActionsForm({
  employeeId,
  balanceHours,
  todayISO,
}: {
  employeeId: string;
  balanceHours: string;
  todayISO: string;
}) {
  const adjAction = addCompensatoryAdjustmentAction.bind(null, employeeId);
  const liqAction = liquidateCompensatoryAction.bind(null, employeeId);
  const [adjState, adjFormAction, adjPending] = useActionState(adjAction, null);
  const [liqState, liqFormAction, liqPending] = useActionState(liqAction, null);
  const hasPositiveBalance = Number(balanceHours) > 0;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <form
        {...keepFormValues(adjFormAction)}
        className="space-y-3 rounded-xl border border-border/80 bg-slate-50/60 p-3.5"
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Ajustar saldo manual (+ / −)
        </p>
        <FormError message={adjState && !adjState.ok ? adjState.error : null} />
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="ca-hours" className="text-xs">
              Horas (ej. 7 o -7)
            </Label>
            <Input id="ca-hours" name="hoursDelta" required placeholder="7" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ca-date" className="text-xs">
              Fecha
            </Label>
            <Input
              id="ca-date"
              name="date"
              type="date"
              required
              defaultValue={todayISO}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ca-reason" className="text-xs">
            Motivo
          </Label>
          <Input
            id="ca-reason"
            name="reason"
            required
            placeholder="Ej. Franco adeudado mes anterior"
          />
        </div>
        <Button type="submit" variant="secondary" size="sm" disabled={adjPending}>
          {adjPending ? "Guardando…" : "Registrar ajuste"}
        </Button>
      </form>

      <form
        {...keepFormValues(liqFormAction)}
        className="space-y-3 rounded-xl border border-border/80 bg-slate-50/60 p-3.5"
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Liquidar saldo en pesos (valor hora)
        </p>
        <FormError message={liqState && !liqState.ok ? liqState.error : null} />
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="lq-hours" className="text-xs">
              Horas a pagar
            </Label>
            <Input
              id="lq-hours"
              name="hoursToPay"
              required
              inputMode="decimal"
              defaultValue={hasPositiveBalance ? balanceHours.replace(".", ",") : ""}
              disabled={!hasPositiveBalance}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lq-date" className="text-xs">
              Imputar al día
            </Label>
            <Input
              id="lq-date"
              name="date"
              type="date"
              required
              defaultValue={todayISO}
              disabled={!hasPositiveBalance}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lq-pm" className="text-xs">
              Canal
            </Label>
            <Select id="lq-pm" name="paymentMethod" disabled={!hasPositiveBalance}>
              <option value="transfer">Transferencia</option>
              <option value="cash">Efectivo</option>
            </Select>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Descuenta las horas del saldo y crea automáticamente una suma en Adelantos y
          bonos del período.
        </p>
        <Button
          type="submit"
          size="sm"
          disabled={liqPending || !hasPositiveBalance}
        >
          {liqPending ? "Liquidando…" : "Enviar a liquidación"}
        </Button>
      </form>
    </div>
  );
}
