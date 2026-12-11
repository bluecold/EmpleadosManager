import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";

import {
  deleteBranchAction,
  toggleBranchActiveAction,
} from "@/actions/branches.actions";
import { BranchForm } from "@/components/forms/branch-form";
import { ConfirmForm } from "@/components/forms/confirm-form";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth-guard";
import { listBranches } from "@/lib/services/branches.service";

export const dynamic = "force-dynamic";

export default async function BranchesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { edit, saved, error } = await searchParams;
  const branches = await listBranches();
  const editing = edit ? (branches.find((b) => b.id === edit) ?? null) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Sucursales</h1>
          <p className="text-sm text-muted-foreground">
            Locales del comercio. El personal se asigna a una sucursal principal,
            pero puede cubrir turnos en otra.
          </p>
        </div>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="size-4" />
            {editing ? "Editar sucursal" : "Nueva sucursal"}
          </CardTitle>
          <CardDescription>
            {editing ? editing.name : "Se suma a la lista de locales activos."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BranchForm
            initial={
              editing
                ? {
                    id: editing.id,
                    name: editing.name,
                    address: editing.address ?? "",
                    openingHours: editing.openingHours ?? "",
                  }
                : null
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Listado ({branches.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {branches.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay sucursales cargadas. Creá la primera arriba.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Dirección</TableHead>
                  <TableHead>Horario</TableHead>
                  <TableHead>Empleados</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.name}</TableCell>
                    <TableCell>{b.address ?? "—"}</TableCell>
                    <TableCell>{b.openingHours ?? "—"}</TableCell>
                    <TableCell>{b._count.employees}</TableCell>
                    <TableCell>
                      {b.active ? (
                        <Badge variant="success">Activa</Badge>
                      ) : (
                        <Badge variant="secondary">Inactiva</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/branches?edit=${b.id}`}>
                            <Pencil className="size-4" /> Editar
                          </Link>
                        </Button>
                        <form action={toggleBranchActiveAction.bind(null, b.id)}>
                          <input type="hidden" name="active" value={String(!b.active)} />
                          <Button type="submit" variant="outline" size="sm">
                            {b.active ? "Desactivar" : "Activar"}
                          </Button>
                        </form>
                        <ConfirmForm
                          action={deleteBranchAction.bind(null, b.id)}
                          message={`¿Eliminar la sucursal "${b.name}"? Esta acción no se puede deshacer.`}
                        >
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            aria-label={`Eliminar ${b.name}`}
                            title="Eliminar"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </ConfirmForm>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
