"use client";

import { useActionState, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Loader2, X } from "lucide-react";

import { swapRestDaysAction } from "@/actions/planning.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export function SwapRestDaysModal({
  employees,
  defaultDate,
  returnTo,
  branchId,
  weekStart,
  month,
  year,
  defaultSyncAttendance = false,
}: {
  employees: { id: string; fullName: string }[];
  defaultDate: string;
  returnTo: "attendance" | "planning";
  branchId?: string;
  weekStart?: string;
  month?: number;
  year?: number;
  defaultSyncAttendance?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(swapRestDaysAction, null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        disabled={employees.length < 2}
      >
        <ArrowLeftRight className="size-4" aria-hidden="true" /> Cambiar franco
      </Button>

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
                aria-label="Cambiar franco entre compañeros"
                className="w-full max-w-lg rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight">
                      Cambiar franco entre compañeros
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Intercambia los días de descanso y trabajo entre dos empleados
                      dejando trazabilidad automática sin afectar el presentismo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Cerrar ventana"
                    className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <form {...keepFormValues(formAction)} className="mt-4 space-y-4">
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <input type="hidden" name="branchId" value={branchId ?? ""} />
                  <input type="hidden" name="weekStart" value={weekStart ?? ""} />
                  <input type="hidden" name="month" value={month ?? ""} />
                  <input type="hidden" name="year" value={year ?? ""} />

                  <FormError message={state && !state.ok ? state.error : null} />

                  <div className="grid gap-3 rounded-xl border border-border/80 bg-slate-50/60 p-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="swap-empA">Empleado A *</Label>
                      <Select
                        id="swap-empA"
                        name="employeeAId"
                        required
                        defaultValue={employees[0]?.id ?? ""}
                      >
                        {employees.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.fullName}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="swap-dateA">Día que A cubre a B *</Label>
                      <Input
                        id="swap-dateA"
                        name="dateA"
                        type="date"
                        required
                        defaultValue={defaultDate}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 rounded-xl border border-border/80 bg-slate-50/60 p-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="swap-empB">Empleado B *</Label>
                      <Select
                        id="swap-empB"
                        name="employeeBId"
                        required
                        defaultValue={employees[1]?.id ?? employees[0]?.id ?? ""}
                      >
                        {employees.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.fullName}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="swap-dateB">Día que B devuelve a A *</Label>
                      <Input
                        id="swap-dateB"
                        name="dateB"
                        type="date"
                        required
                        defaultValue={defaultDate}
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      name="syncAttendance"
                      defaultChecked={defaultSyncAttendance}
                      className="size-4 accent-primary"
                    />
                    Dejar asentado también en la grilla de asistencia diaria
                  </label>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setOpen(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" size="sm" disabled={pending}>
                      {pending ? (
                        <>
                          <Loader2 className="size-4 animate-spin" /> Aplicando…
                        </>
                      ) : (
                        "Aplicar cambio de franco"
                      )}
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
