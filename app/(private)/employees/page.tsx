import { MessageCircle, Plus, Search } from "lucide-react";
import Link from "next/link";

import { PageMessages } from "@/components/page-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/labels";
import { formatARS } from "@/lib/money";
import { listBranches } from "@/lib/services/branches.service";
import { listEmployees } from "@/lib/services/employees.service";
import { seniorityYears } from "@/domain/vacation";
import { whatsappLink } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    branch?: string;
    status?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  await requireAdminPage();
  const { q, branch, status, saved, error } = await searchParams;
  const effectiveStatus = status ?? "active";
  const [employees, branches] = await Promise.all([
    listEmployees({ search: q, branchId: branch, status: effectiveStatus }),
    listBranches(),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Empleados</h1>
          <p className="text-sm text-muted-foreground">
            Legajos del personal ({employees.length} encontrados).
          </p>
        </div>
        <Button asChild>
          <Link href="/employees/new">
            <Plus className="size-4" /> Nuevo empleado
          </Link>
        </Button>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Buscar y filtrar</CardTitle>
        </CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="q">Nombre o DNI</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  id="q"
                  name="q"
                  defaultValue={q ?? ""}
                  placeholder="Ej. María o 30111222"
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="branch">Sucursal</Label>
              <Select id="branch" name="branch" defaultValue={branch ?? ""}>
                <option value="">Todas</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="status">Estado</Label>
              <Select id="status" name="status" defaultValue={effectiveStatus}>
                <option value="active">Activos</option>
                <option value="inactive">Inactivos</option>
                <option value="all">Todos</option>
              </Select>
            </div>
            <div className="flex gap-2 md:col-span-4">
              <Button type="submit" variant="secondary">
                <Search className="size-4" /> Buscar
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link href="/employees">Limpiar</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          {employees.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay empleados con esos criterios. Ajustá los filtros o creá uno nuevo.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empleado</TableHead>
                  <TableHead>Sucursal</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Modalidad</TableHead>
                  <TableHead>Ingreso</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Contacto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map((e) => {
                  const wa = e.phone ? whatsappLink(e.phone) : null;
                  return (
                    <TableRow key={e.id}>
                      <TableCell>
                        <Link href={`/employees/${e.id}`} className="font-medium hover:underline">
                          {e.fullName}
                        </Link>
                        <p className="text-xs text-muted-foreground">DNI {e.dni}</p>
                      </TableCell>
                      <TableCell>{e.branch.name}</TableCell>
                      <TableCell>{ROLE_LABELS[e.role]}</TableCell>
                      <TableCell className="tabular-nums">
                        {formatARS(e.baseRate)}
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          {e.payType === "monthly" ? "/mes" : "/hora"}
                        </span>
                        <p className="text-xs text-muted-foreground">
                          {e.payType === "monthly" ? "Mensual" : "Por hora"} ·{" "}
                          {seniorityYears(e.hireDate)} años de antigüedad
                        </p>
                      </TableCell>
                      <TableCell>{formatDate(e.hireDate)}</TableCell>
                      <TableCell>
                        {e.active ? (
                          <Badge variant="success">Activo</Badge>
                        ) : (
                          <Badge variant="secondary">
                            Inactivo{e.terminationDate ? ` · baja ${formatDate(e.terminationDate)}` : ""}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {wa && (
                          <Button variant="ghost" size="icon" asChild title="WhatsApp">
                            <a href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${e.fullName}`}>
                              <MessageCircle className="size-4" />
                            </a>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <CardDescription className="pt-3">
            Tocá el nombre para ver o editar el legajo completo.
          </CardDescription>
        </CardContent>
      </Card>
    </div>
  );
}
