"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";

import {
  createBranchAction,
  updateBranchAction,
} from "@/actions/branches.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface BranchInitial {
  id: string;
  name: string;
  address: string;
  openingHours: string;
}

export function BranchForm({ initial }: { initial?: BranchInitial | null }) {
  const action = initial
    ? updateBranchAction.bind(null, initial.id)
    : createBranchAction;
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <FormError message={state && !state.ok ? state.error : null} />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="name">Nombre *</Label>
          <Input id="name" name="name" required defaultValue={initial?.name ?? ""} placeholder="Sucursal Centro" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="address">Dirección</Label>
          <Input id="address" name="address" defaultValue={initial?.address ?? ""} placeholder="Av. Principal 1234" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="openingHours">Horario de atención</Label>
          <Input id="openingHours" name="openingHours" defaultValue={initial?.openingHours ?? ""} placeholder="09:00 a 21:00" />
        </div>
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
            "Crear sucursal"
          )}
        </Button>
        {initial && (
          <Button type="button" variant="outline" asChild>
            <a href="/branches">Cancelar edición</a>
          </Button>
        )}
      </div>
    </form>
  );
}
