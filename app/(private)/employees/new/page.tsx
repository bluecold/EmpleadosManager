import Link from "next/link";

import { EmployeeForm } from "@/components/forms/employee-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAdminPage } from "@/lib/auth-guard";
import { listActiveBranches } from "@/lib/services/branches.service";

export const dynamic = "force-dynamic";

export default async function NewEmployeePage() {
  await requireAdminPage();
  const branches = await listActiveBranches();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Nuevo empleado</h1>
        <p className="text-sm text-muted-foreground">
          Completá el legajo. El sueldo inicial no genera aumento en el historial.
        </p>
      </div>

      {branches.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 pt-6 text-sm">
            <p>
              Primero necesitás una sucursal activa para asignar al empleado.
            </p>
            <Button asChild>
              <Link href="/branches">Crear sucursal</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Datos del legajo</CardTitle>
            <CardDescription>Los campos con * son obligatorios.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmployeeForm branches={branches} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
