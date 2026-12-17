"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";

import {
  createAppUserAction,
  updateAppUserAction,
} from "@/actions/users.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface UserFormInitial {
  id: string;
  email: string;
  fullName: string;
  role: "admin" | "branch_manager";
  branchId: string;
}

export function UserForm({
  branches,
  initial,
}: {
  branches: { id: string; name: string }[];
  initial?: UserFormInitial | null;
}) {
  const action = initial
    ? updateAppUserAction.bind(null, initial.id)
    : createAppUserAction;
  const [state, formAction, pending] = useActionState(action, null);
  const [role, setRole] = useState<"admin" | "branch_manager">(
    initial?.role ?? "branch_manager",
  );

  return (
    <form {...keepFormValues(formAction)} className="space-y-4">
      <FormError message={state && !state.ok ? state.error : null} />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="email">Correo electrónico *</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            spellCheck={false}
            autoComplete="off"
            defaultValue={initial?.email ?? ""}
            placeholder="encargado.centro@comercio.com"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="fullName">Nombre y apellido</Label>
          <Input
            id="fullName"
            name="fullName"
            defaultValue={initial?.fullName ?? ""}
            placeholder="Ej. Laura Pérez"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="role">Rol *</Label>
          <Select
            id="role"
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value as "admin" | "branch_manager")}
          >
            <option value="branch_manager">Encargado de sucursal (solo asistencia y vacaciones)</option>
            <option value="admin">Administrador (acceso total)</option>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="branchId">
            Sucursal asignada {role === "branch_manager" ? "*" : "(no aplica)"}
          </Label>
          <Select
            id="branchId"
            name="branchId"
            required={role === "branch_manager"}
            disabled={role !== "branch_manager"}
            defaultValue={initial?.branchId ?? ""}
          >
            <option value="">Elegí una sucursal…</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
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
            "Registrar perfil de usuario"
          )}
        </Button>
        {initial && (
          <Button type="button" variant="outline" asChild>
            <Link href="/users">Cancelar</Link>
          </Button>
        )}
      </div>
    </form>
  );
}
