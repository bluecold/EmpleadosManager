import { MessageCircle, Plus, Search } from "lucide-react";
import Link from "next/link";

import { PageMessages } from "@/components/page-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmployeeAvatar } from "@/components/ui/employee-avatar";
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
import { seniorityYears } from "@/domain/vacation";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatDate } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/labels";
import { formatARS } from "@/lib/money";
import { listBranches } from "@/lib/services/branches.service";
import { listEmployees } from "@/lib/services/employees.service";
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

  const hasFilters = Boolean(q || branch || effectiveStatus !== "active");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Empleados</h1>
          <p className="text-sm text-muted-foreground">
            Legajos del personal ({employees.length}{" "}
            {employees.length === 1 ? "encontrado" : "encontrados"}).
          </p>
        </div>
        <Button asChild>
          <Link href="/employees/new">
            <Plus className="size-4" aria-hidden="true" /> Nuevo empleado
          </Link>
        </Button>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card className="overflow-hidden">
        <div className="border-b border-border/80 bg-slate-50/60 p-4">
          <form method="get" className="grid items-end gap-3 md:grid-cols-12">
            <div className="space-y-1 md:col-span-5">
              <Label htmlFor="q" className="text-xs text-muted-foreground">
                Nombre o DNI
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="q"
                  name="q"
                  defaultValue={q ?? ""}
                  placeholder="Ej. María o 30111222"
                  className="pl-8"
                />
              </div>
            </div>
            <div className="space-y-1 md:col-span-3">
              <Label htmlFor="branch" className="text-xs text-muted-foreground">
                Sucursal
              </Label>
              <Select id="branch" name="branch" defaultValue={branch ?? ""}>
                <option value="">Todas</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="status" className="text-xs text-muted-foreground">
                Estado
              </Label>
              <Select id="status" name="status" defaultValue={effectiveStatus}>
                <option value="active">Activos</option>
                <option value="inactive">Inactivos</option>
                <option value="all">Todos</option>
              </Select>
            </div>
            <div className="flex gap-2 md:col-span-2">
              <Button type="submit" variant="secondary" className="flex-1">
                Filtrar
              </Button>
              {hasFilters && (
                <Button type="button" variant="outline" asChild>
                  <Link href="/employees">Limpiar</Link>
                </Button>
              )}
            </div>
          </form>
        </div>

        <CardContent className="p-0">
          {employees.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No hay empleados con esos criterios. Ajustá los filtros o creá un nuevo legajo.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empleado</TableHead>
                  <TableHead>Sucursal</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Remuneración</TableHead>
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
                        <div className="flex items-center gap-2.5">
                          <EmployeeAvatar name={e.fullName} size="md" />
                          <div className="min-w-0">
                            <Link
                              href={`/employees/${e.id}`}
                              className="font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {e.fullName}
                            </Link>
                            <p className="font-mono text-xs text-muted-foreground">
                              DNI {e.dni}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{e.branch.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {ROLE_LABELS[e.role]}
                      </TableCell>
                      <TableCell>
                        <p className="font-mono font-medium">
                          {formatARS(e.baseRate)}
                          <span className="font-sans text-xs font-normal text-muted-foreground">
                            {" "}
                            {e.payType === "monthly" ? "/mes" : "/hora"}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {e.payType === "monthly" ? "Mensual" : "Por hora"} ·{" "}
                          {seniorityYears(e.hireDate)} años
                        </p>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {formatDate(e.hireDate)}
                      </TableCell>
                      <TableCell>
                        {e.active ? (
                          <Badge variant="success" dot>
                            Activo
                          </Badge>
                        ) : (
                          <Badge variant="secondary" dot>
                            Inactivo
                            {e.terminationDate
                              ? ` · baja ${formatDate(e.terminationDate)}`
                              : ""}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {wa && (
                          <Button variant="ghost" size="icon" asChild title="WhatsApp">
                            <a
                              href={wa}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`WhatsApp a ${e.fullName}`}
                            >
                              <MessageCircle className="size-4" aria-hidden="true" />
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
        </CardContent>
      </Card>
    </div>
  );
}
