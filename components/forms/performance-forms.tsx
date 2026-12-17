"use client";

import { useActionState, useState } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";

import {
  saveBranchSalesAction,
  saveSellerReviewAction,
  updatePerformanceConfigAction,
} from "@/actions/performance.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

const SCORE_OPTIONS = [
  { value: 100, label: "100% · Excelente" },
  { value: 75, label: "75% · Bueno" },
  { value: 50, label: "50% · Regular" },
  { value: 0, label: "0% · A mejorar" },
] as const;

export function PerformanceConfigForm({
  month,
  year,
  initial,
}: {
  month: number;
  year: number;
  initial: {
    bonusMaxPercent: string;
    weightBranchSales: number;
    weightIndividualSales: number;
    weightOperational: number;
    tierPartialMin: number;
    tierPartialMultiplier: number;
    tierFullMin: number;
    tierBonusMin: number;
    tierBonusMultiplier: number;
    criterion1Label: string;
    criterion2Label: string;
    criterion3Label: string;
  };
}) {
  const [state, formAction, pending] = useActionState(
    updatePerformanceConfigAction,
    null,
  );

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="year" value={year} />
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="pc-max" className="text-xs">
            Tope base (% del sueldo) *
          </Label>
          <Input
            id="pc-max"
            name="bonusMaxPercent"
            inputMode="decimal"
            required
            defaultValue={initial.bonusMaxPercent}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-wb" className="text-xs">
            Peso Ventas Sucursal (%) *
          </Label>
          <Input
            id="pc-wb"
            name="weightBranchSales"
            type="number"
            min={0}
            max={100}
            required
            defaultValue={initial.weightBranchSales}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-wi" className="text-xs">
            Peso Ventas Individuales (%) *
          </Label>
          <Input
            id="pc-wi"
            name="weightIndividualSales"
            type="number"
            min={0}
            max={100}
            required
            defaultValue={initial.weightIndividualSales}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-wo" className="text-xs">
            Peso Operativo + Puntualidad (%) *
          </Label>
          <Input
            id="pc-wo"
            name="weightOperational"
            type="number"
            min={0}
            max={100}
            required
            defaultValue={initial.weightOperational}
          />
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-border/80 bg-slate-50/60 p-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <Label htmlFor="pc-tp" className="text-xs">
            Tramo parcial desde (%)
          </Label>
          <Input
            id="pc-tp"
            name="tierPartialMin"
            type="number"
            min={1}
            max={99}
            required
            defaultValue={initial.tierPartialMin}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-tpm" className="text-xs">
            Paga (%) en parcial
          </Label>
          <Input
            id="pc-tpm"
            name="tierPartialMultiplier"
            type="number"
            min={0}
            max={100}
            required
            defaultValue={initial.tierPartialMultiplier}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-tf" className="text-xs">
            Tramo 100% desde (%)
          </Label>
          <Input
            id="pc-tf"
            name="tierFullMin"
            type="number"
            min={50}
            max={150}
            required
            defaultValue={initial.tierFullMin}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-tb" className="text-xs">
            Acelerador desde (%)
          </Label>
          <Input
            id="pc-tb"
            name="tierBonusMin"
            type="number"
            min={101}
            max={250}
            required
            defaultValue={initial.tierBonusMin}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-tbm" className="text-xs">
            Paga (%) acelerador
          </Label>
          <Input
            id="pc-tbm"
            name="tierBonusMultiplier"
            type="number"
            min={100}
            max={200}
            required
            defaultValue={initial.tierBonusMultiplier}
          />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="pc-c1" className="text-xs">
            Criterio operativo 1 *
          </Label>
          <Input
            id="pc-c1"
            name="criterion1Label"
            required
            defaultValue={initial.criterion1Label}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-c2" className="text-xs">
            Criterio operativo 2 *
          </Label>
          <Input
            id="pc-c2"
            name="criterion2Label"
            required
            defaultValue={initial.criterion2Label}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pc-c3" className="text-xs">
            Criterio operativo 3 *
          </Label>
          <Input
            id="pc-c3"
            name="criterion3Label"
            required
            defaultValue={initial.criterion3Label}
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : (
            "Guardar parámetros del bono"
          )}
        </Button>
      </div>
    </form>
  );
}

export function BranchSalesForm({
  month,
  year,
  branchId,
  initialTarget,
  initialActual,
  suggestedTarget,
  suggestedTargetFormatted,
}: {
  month: number;
  year: number;
  branchId: string;
  initialTarget: string;
  initialActual: string;
  suggestedTarget: string;
  suggestedTargetFormatted: string;
}) {
  const [state, formAction, pending] = useActionState(saveBranchSalesAction, null);
  const [target, setTarget] = useState(initialTarget);
  const [actual, setActual] = useState(initialActual);
  const hasSuggestion = Number(suggestedTarget) > 0;

  return (
    <form {...keepFormValues(formAction)} className="space-y-2.5">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="branchId" value={branchId} />
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid items-end gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <Label htmlFor={`bt-${branchId}`} className="text-xs">
              Objetivo del mes ($)
            </Label>
            {hasSuggestion && (
              <button
                type="button"
                onClick={() => setTarget(suggestedTargetFormatted)}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                title="Cargar promedio de últimos 3 meses"
              >
                <Sparkles className="size-3" aria-hidden="true" /> Usar prom.
              </button>
            )}
          </div>
          <Input
            id={`bt-${branchId}`}
            name="targetAmount"
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="30.000.000,00"
            className="font-mono"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`ba-${branchId}`} className="text-xs">
            Venta real ($)
          </Label>
          <Input
            id={`ba-${branchId}`}
            name="actualAmount"
            inputMode="decimal"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            placeholder="31.200.000,00"
            className="font-mono"
          />
        </div>

        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <>
              <Check className="size-4" aria-hidden="true" /> Guardar
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

export function SellerReviewForm({
  month,
  year,
  employeeId,
  initialSales,
  initialOverride,
  autoTargetFormatted,
  c1Label,
  c2Label,
  c3Label,
  c1Score,
  c2Score,
  c3Score,
  initialNotes,
}: {
  month: number;
  year: number;
  employeeId: string;
  initialSales: string;
  initialOverride: string;
  autoTargetFormatted: string;
  c1Label: string;
  c2Label: string;
  c3Label: string;
  c1Score: number;
  c2Score: number;
  c3Score: number;
  initialNotes: string;
}) {
  const [state, formAction, pending] = useActionState(saveSellerReviewAction, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="employeeId" value={employeeId} />
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <Label htmlFor={`sr-sales-${employeeId}`} className="text-xs">
            Venta individual ($)
          </Label>
          <Input
            id={`sr-sales-${employeeId}`}
            name="individualSales"
            inputMode="decimal"
            defaultValue={initialSales}
            placeholder="0,00"
            className="font-mono"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`sr-ovr-${employeeId}`} className="text-xs">
            Obj. indiv. manual (opc.)
          </Label>
          <Input
            id={`sr-ovr-${employeeId}`}
            name="individualTargetOverride"
            inputMode="decimal"
            defaultValue={initialOverride}
            placeholder={autoTargetFormatted ? `Auto: ${autoTargetFormatted}` : "Auto por hs"}
            className="font-mono"
          />
        </div>

        <div className="space-y-1">
          <Label
            htmlFor={`sr-c1-${employeeId}`}
            className="block truncate text-xs"
            title={c1Label}
          >
            {c1Label}
          </Label>
          <Select
            id={`sr-c1-${employeeId}`}
            name="criterion1Score"
            defaultValue={String(c1Score)}
          >
            {SCORE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label
            htmlFor={`sr-c2-${employeeId}`}
            className="block truncate text-xs"
            title={c2Label}
          >
            {c2Label}
          </Label>
          <Select
            id={`sr-c2-${employeeId}`}
            name="criterion2Score"
            defaultValue={String(c2Score)}
          >
            {SCORE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label
            htmlFor={`sr-c3-${employeeId}`}
            className="block truncate text-xs"
            title={c3Label}
          >
            {c3Label}
          </Label>
          <Select
            id={`sr-c3-${employeeId}`}
            name="criterion3Score"
            defaultValue={String(c3Score)}
          >
            {SCORE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          name="notes"
          defaultValue={initialNotes}
          placeholder="Nota de feedback para el vendedor (opcional)…"
          className="min-w-60 flex-1 text-xs"
          aria-label="Nota de evaluación"
        />
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : (
            "Guardar y recalcular"
          )}
        </Button>
      </div>
    </form>
  );
}
