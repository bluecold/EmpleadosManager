"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";

import {
  createEmployeeAction,
  updateEmployeeAction,
} from "@/actions/employees.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { FormError } from "./form-error";
import { keepFormValues } from "./keep-form-values";

export interface EmployeeInitial {
  id: string;
  fullName: string;
  dni: string;
  phone: string;
  birthDate: string;
  address: string;
  hireDate: string;
  terminationDate: string;
  branchId: string;
  role: string;
  payType: string;
  baseRate: string;
  paymentAlias: string;
  preferredPaymentMethod: string;
  defaultShift: string;
  defaultHours: string;
  active: boolean;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="border-b pb-1 text-sm font-semibold">{children}</h3>;
}

export function EmployeeForm({
  branches,
  initial,
}: {
  branches: { id: string; name: string }[];
  initial?: EmployeeInitial | null;
}) {
  const action = initial
    ? updateEmployeeAction.bind(null, initial.id)
    : createEmployeeAction;
  const [state, formAction, pending] = useActionState(action, null);
  const [payType, setPayType] = useState(initial?.payType ?? "hourly");

  return (
    <form {...keepFormValues(formAction)} className="space-y-6">
      <FormError message={state && !state.ok ? state.error : null} />

      <section className="space-y-4">
        <SectionTitle>Datos personales</SectionTitle>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="fullName">Nombre completo *</Label>
            <Input id="fullName" name="fullName" required defaultValue={initial?.fullName ?? ""} placeholder="María González" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dni">DNI *</Label>
            <Input id="dni" name="dni" required inputMode="numeric" spellCheck={false} autoComplete="off" defaultValue={initial?.dni ?? ""} placeholder="30.111.222" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Teléfono / WhatsApp</Label>
            <Input id="phone" name="phone" type="tel" defaultValue={initial?.phone ?? ""} placeholder="11 2233-4455" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="birthDate">Fecha de nacimiento</Label>
            <Input id="birthDate" name="birthDate" type="date" defaultValue={initial?.birthDate ?? ""} />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="address">Dirección</Label>
            <Input id="address" name="address" defaultValue={initial?.address ?? ""} />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle>Datos laborales</SectionTitle>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="hireDate">Fecha de ingreso *</Label>
            <Input id="hireDate" name="hireDate" type="date" required defaultValue={initial?.hireDate ?? ""} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="terminationDate">Fecha de baja</Label>
            <Input id="terminationDate" name="terminationDate" type="date" defaultValue={initial?.terminationDate ?? ""} />
            <p className="text-xs text-muted-foreground">Solo si egresó. Si no, dejala vacía.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="branchId">Sucursal principal *</Label>
            <Select id="branchId" name="branchId" required defaultValue={initial?.branchId ?? ""}>
              <option value="" disabled>
                Elegí una sucursal…
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="role">Rol</Label>
            <Select id="role" name="role" defaultValue={initial?.role ?? "vendedor"}>
              <option value="vendedor">Vendedor</option>
              <option value="administrativo">Administrativo</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="payType">Modalidad de pago</Label>
            <Select
              id="payType"
              name="payType"
              value={payType}
              onChange={(e) => setPayType(e.target.value)}
            >
              <option value="monthly">Mensual (sueldo fijo)</option>
              <option value="hourly">Por hora</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultShift">Turno habitual</Label>
            <Input id="defaultShift" name="defaultShift" defaultValue={initial?.defaultShift ?? ""} placeholder="Mañana, Tarde, Cortado…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultHours">Horas habituales por jornada</Label>
            <Input
              id="defaultHours"
              name="defaultHours"
              inputMode="decimal"
              defaultValue={initial?.defaultHours ?? ""}
              placeholder={payType === "hourly" ? "6 (recomendado para por hora)" : "8"}
            />
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              name="active"
              defaultChecked={initial?.active ?? true}
              className="size-4 accent-primary"
            />
            Empleado activo
          </label>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle>Esquema salarial y pago</SectionTitle>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="baseRate">
              {payType === "hourly" ? "Valor por hora ($) *" : "Sueldo base mensual ($) *"}
            </Label>
            <Input
              id="baseRate"
              name="baseRate"
              required
              inputMode="decimal"
              defaultValue={initial?.baseRate ?? ""}
              placeholder={payType === "hourly" ? "7.200,00" : "1.250.000,00"}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentAlias">Alias / CBU</Label>
            <Input id="paymentAlias" name="paymentAlias" spellCheck={false} autoComplete="off" defaultValue={initial?.paymentAlias ?? ""} placeholder="nombre.apellido.mp" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="preferredPaymentMethod">Preferencia de cobro</Label>
            <Select id="preferredPaymentMethod" name="preferredPaymentMethod" defaultValue={initial?.preferredPaymentMethod ?? "transfer"}>
              <option value="transfer">Transferencia</option>
              <option value="cash">Efectivo</option>
              <option value="mixed">Mixto</option>
            </Select>
          </div>
        </div>
        {initial && (
          <div className="grid gap-4 rounded-md border bg-muted/40 p-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="salaryEffectiveDate">Fecha del aumento</Label>
              <Input id="salaryEffectiveDate" name="salaryEffectiveDate" type="date" />
              <p className="text-xs text-muted-foreground">
                Solo si cambiás el monto de arriba. Queda en el historial; el nuevo valor se aplica al mes completo en la próxima liquidación.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="salaryNotes">Nota del aumento</Label>
              <Input id="salaryNotes" name="salaryNotes" placeholder="Ej. Aumento paritario" />
            </div>
          </div>
        )}
      </section>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Guardando…
            </>
          ) : initial ? (
            "Guardar cambios"
          ) : (
            "Crear empleado"
          )}
        </Button>
        <Button type="button" variant="outline" asChild>
          <Link href={initial ? `/employees/${initial.id}` : "/employees"}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
