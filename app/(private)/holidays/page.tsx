import { CalendarPlus, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";

import {
  deleteHolidayAction,
  importNationalHolidaysAction,
} from "@/actions/holidays.actions";
import { ConfirmForm } from "@/components/forms/confirm-form";
import { HolidayForm } from "@/components/forms/holiday-form";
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
import { formatDate, toDateInputValue, todayDbDate } from "@/lib/dates";
import { formatAmountInput } from "@/lib/money";
import {
  getHoliday,
  listHolidayYears,
  listHolidaysByYear,
} from "@/lib/services/holidays.service";

export const dynamic = "force-dynamic";

export default async function HolidaysPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; edit?: string; saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { year: yearParam, edit, saved, error } = await searchParams;
  const currentYear = todayDbDate().getUTCFullYear();
  const year =
    yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : currentYear;
  const [years, holidays] = await Promise.all([
    listHolidayYears(),
    listHolidaysByYear(year),
  ]);
  const editing = edit
    ? (holidays.find((h) => h.id === edit) ?? (await getHoliday(edit)))
    : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Feriados</h1>
        <p className="text-sm text-muted-foreground">
          Calendario anual. Si una fecha tiene dos feriados, al liquidar se toma el
          mayor multiplicador (ej. 02/04: Malvinas + Jueves Santo).
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {editing ? "Editar feriado" : "Nuevo feriado"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <HolidayForm
            initial={
              editing
                ? {
                    id: editing.id,
                    date: toDateInputValue(editing.date),
                    name: editing.name,
                    multiplier: formatAmountInput(editing.multiplier),
                    isLocal: editing.isLocal,
                  }
                : null
            }
          />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="flex-row flex-wrap items-end justify-between gap-3 space-y-0 border-b border-border/70 pb-4">
          <div>
            <CardTitle className="text-base">
              Feriados {year} ({holidays.length})
            </CardTitle>
            <CardDescription>
              Multiplicador 2 = pago doble al personal por hora. Podés precargar el
              calendario nacional argentino y luego ajustar traslados o feriados locales.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <ConfirmForm
              action={importNationalHolidaysAction.bind(null, year)}
              variant="primary"
              confirmLabel={`Importar ${year}`}
              message={`¿Cargar los 17 feriados nacionales base de Argentina para ${year}? No se sobrescriben ni duplican los que ya existen.`}
            >
              <Button type="submit" variant="secondary">
                <CalendarPlus className="size-4" aria-hidden="true" /> Cargar nacionales{" "}
                {year}
              </Button>
            </ConfirmForm>
            <form method="get" className="flex items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="year" className="text-xs text-muted-foreground">
                  Año
                </Label>
                <Select
                  id="year"
                  name="year"
                  defaultValue={String(year)}
                  className="w-28"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="submit" variant="outline">
                Ver
              </Button>
            </form>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {holidays.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              No hay feriados cargados para {year}. Agregá el primero arriba o importá
              los nacionales.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Multiplicador</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {holidays.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="whitespace-nowrap font-mono text-xs font-medium">
                      {formatDate(h.date)}
                    </TableCell>
                    <TableCell className="font-medium">{h.name}</TableCell>
                    <TableCell className="font-mono">
                      ×{formatAmountInput(h.multiplier)}
                    </TableCell>
                    <TableCell>
                      {h.isLocal ? (
                        <Badge variant="warning">Local</Badge>
                      ) : (
                        <Badge variant="secondary">Nacional</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/holidays?year=${year}&edit=${h.id}`}>
                            <Pencil className="size-4" aria-hidden="true" /> Editar
                          </Link>
                        </Button>
                        <ConfirmForm
                          action={deleteHolidayAction.bind(null, h.id)}
                          confirmLabel="Eliminar"
                          message={`¿Eliminar el feriado "${h.name}" del ${formatDate(h.date)}?`}
                        >
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            aria-label={`Eliminar ${h.name}`}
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
