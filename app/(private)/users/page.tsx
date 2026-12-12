import { Pencil, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";

import {
  deleteAppUserAction,
  toggleAppUserActiveAction,
} from "@/actions/users.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import { UserForm } from "@/components/forms/user-form";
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
import { EmployeeAvatar } from "@/components/ui/employee-avatar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdminPage } from "@/lib/auth-guard";
import { listActiveBranches } from "@/lib/services/branches.service";
import { listAppUsers } from "@/lib/services/users.service";

export const dynamic = "force-dynamic";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { edit, saved, error } = await searchParams;
  const [users, branches] = await Promise.all([
    listAppUsers(),
    listActiveBranches(),
  ]);
  const editing = edit ? (users.find((u) => u.id === edit) ?? null) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ShieldCheck className="size-6 text-primary" aria-hidden="true" /> Usuarios y
          roles
        </h1>
        <p className="text-sm text-muted-foreground">
          Administrá accesos de Encargados de sucursal (solo cargan asistencia y vacaciones
          de su local, sin ver sueldos ni reportes) y Administradores.
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {editing ? "Editar usuario" : "Nuevo usuario / encargado"}
          </CardTitle>
          <CardDescription>
            Paso 1: cargá el perfil acá con su rol y sucursal. Paso 2: creá la cuenta con
            el mismo correo en <strong>Supabase → Authentication → Users</strong> (se
            vincula automáticamente en el primer inicio de sesión).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UserForm
            branches={branches}
            initial={
              editing
                ? {
                    id: editing.id,
                    email: editing.email,
                    fullName: editing.fullName ?? "",
                    role: editing.role,
                    branchId: editing.branchId ?? "",
                  }
                : null
            }
          />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/70 pb-4">
          <CardTitle className="text-base">
            Perfiles registrados ({users.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {users.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Todavía no hay perfiles en <code>app_users</code>. Cualquier cuenta creada
              en Supabase Auth sin perfil aquí entra como Administrador por defecto.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Sucursal</TableHead>
                  <TableHead>Acceso</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar
                          name={u.fullName || u.email}
                          size="sm"
                        />
                        <div>
                          <p className="font-medium">{u.fullName || u.email}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {u.email}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {u.role === "admin" ? (
                        <Badge variant="default">Administrador</Badge>
                      ) : (
                        <Badge variant="secondary">Encargado</Badge>
                      )}
                    </TableCell>
                    <TableCell>{u.branch?.name ?? "Todas"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {u.active ? (
                          <Badge variant="success" dot>
                            Activo
                          </Badge>
                        ) : (
                          <Badge variant="warning" dot>
                            Desactivado
                          </Badge>
                        )}
                        {!u.supabaseUserId && (
                          <Badge variant="outline">Pendiente 1er login</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/users?edit=${u.id}`}>
                            <Pencil className="size-4" aria-hidden="true" /> Editar
                          </Link>
                        </Button>
                        <form action={toggleAppUserActiveAction.bind(null, u.id)}>
                          <input
                            type="hidden"
                            name="active"
                            value={String(!u.active)}
                          />
                          <Button type="submit" variant="outline" size="sm">
                            {u.active ? "Desactivar" : "Activar"}
                          </Button>
                        </form>
                        <ConfirmForm
                          action={deleteAppUserAction.bind(null, u.id)}
                          confirmLabel="Eliminar"
                          message={`¿Eliminar el perfil de ${u.email}?`}
                        >
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            aria-label={`Eliminar ${u.email}`}
                            title="Eliminar"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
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
