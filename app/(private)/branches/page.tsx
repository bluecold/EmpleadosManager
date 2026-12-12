import { Clock, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";

import {
  deleteBranchAction,
  toggleBranchActiveAction,
} from "@/actions/branches.actions";
import {
  applyBranchPresetAction,
  deleteShiftTemplateAction,
} from "@/actions/planning.actions";
import { BranchForm } from "@/components/forms/branch-form";
import { BranchShiftTemplateForm } from "@/components/forms/branch-shift-template-form";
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
import { UTC_WEEKDAY_SHORT } from "@/lib/labels";
import { formatAmountInput } from "@/lib/money";
import { listBranches } from "@/lib/services/branches.service";

export const dynamic = "force-dynamic";

function formatApplicableDays(days: number[]): string {
  const s = new Set(days);
  if (s.size === 7) return "Lun–Dom";
  if (s.size === 6 && !s.has(0)) return "Lun–Sáb";
  if (s.size === 5 && !s.has(0) && !s.has(6)) return "Lun–Vie";
  if (s.size === 1 && s.has(0)) return "Solo Dom";
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => s.has(d))
    .map((d) => UTC_WEEKDAY_SHORT[d])
    .join(" · ");
}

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
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Sucursales y turnos</h1>
        <p className="text-sm text-muted-foreground">
          Locales, oficina central y sus franjas horarias (admite turnos solapados y
          domingos de medio día).
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="size-4 text-primary" aria-hidden="true" />
            {editing ? "Editar sucursal" : "Nueva sucursal / oficina"}
          </CardTitle>
          <CardDescription>
            {editing ? editing.name : "Se suma a la lista de ubicaciones activas."}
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

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/70 pb-4">
          <CardTitle className="text-base">Ubicaciones ({branches.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {branches.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Todavía no hay sucursales cargadas. Creá la primera arriba.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Dirección</TableHead>
                  <TableHead>Horario apertura</TableHead>
                  <TableHead>Empleados</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {b.address ?? "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {b.openingHours ?? "—"}
                    </TableCell>
                    <TableCell className="font-mono">{b._count.employees}</TableCell>
                    <TableCell>
                      {b.active ? (
                        <Badge variant="success" dot>
                          Activa
                        </Badge>
                      ) : (
                        <Badge variant="secondary" dot>
                          Inactiva
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/branches?edit=${b.id}`}>
                            <Pencil className="size-4" aria-hidden="true" /> Editar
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
                          confirmLabel="Eliminar"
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

      {branches.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="size-4 text-primary" aria-hidden="true" /> Franjas
              horarias y turnos por sucursal
            </CardTitle>
            <CardDescription>
              Definí los bloques horarios habituales de cada local para agilizar el
              Planificador mensual. Podés cargar una plantilla de 1 clic o crear franjas
              a medida (con solapamiento o domingos de medio día).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <BranchShiftTemplateForm
              branches={branches.map((b) => ({ id: b.id, name: b.name }))}
            />

            <div className="grid gap-4 md:grid-cols-2">
              {branches.map((b) => (
                <div
                  key={b.id}
                  className="space-y-3 rounded-xl border border-border/90 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{b.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {b.openingHours ?? "Sin horario comercial declarado"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <form
                        action={applyBranchPresetAction.bind(null, b.id, "office")}
                      >
                        <Button
                          type="submit"
                          variant="outline"
                          size="sm"
                          title="Carga Admin 4, 6 y 8 hs (Lun–Vie)"
                        >
                          <Sparkles className="size-3.5" aria-hidden="true" /> Oficina
                        </Button>
                      </form>
                      <form
                        action={applyBranchPresetAction.bind(null, b.id, "shopping")}
                      >
                        <Button
                          type="submit"
                          variant="outline"
                          size="sm"
                          title="Carga Mañana 10–17, Tarde 15–22 y Refuerzo 18–22"
                        >
                          <Sparkles className="size-3.5" aria-hidden="true" /> Shopping
                          10–22
                        </Button>
                      </form>
                      <form
                        action={applyBranchPresetAction.bind(
                          null,
                          b.id,
                          "extended_sunday_half",
                        )}
                      >
                        <Button
                          type="submit"
                          variant="outline"
                          size="sm"
                          title="Carga Mañana 08–15, Tarde 15–22 y Domingo ½ día (09–13)"
                        >
                          <Sparkles className="size-3.5" aria-hidden="true" /> 8–22 + Dom
                          ½
                        </Button>
                      </form>
                    </div>
                  </div>

                  {b.shiftTemplates.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Sin franjas configuradas aún. Usá un botón rápido arriba o el
                      formulario.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {b.shiftTemplates.map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-card px-3 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-foreground">
                              {t.name}
                            </span>
                            <span className="ml-2 font-mono text-muted-foreground">
                              {t.startTime}–{t.endTime} ({formatAmountInput(t.hours)} hs)
                            </span>
                            <Badge variant="secondary" className="ml-2 text-[10px]">
                              {formatApplicableDays(t.daysOfWeek)}
                            </Badge>
                          </div>
                          <ConfirmForm
                            action={deleteShiftTemplateAction.bind(null, t.id)}
                            confirmLabel="Eliminar"
                            message={`¿Eliminar la franja "${t.name}" de ${b.name}?`}
                          >
                            <button
                              type="submit"
                              aria-label={`Eliminar franja ${t.name}`}
                              className="rounded p-1 text-muted-foreground transition-colors hover:bg-red-50 hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </button>
                          </ConfirmForm>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
