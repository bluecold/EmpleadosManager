import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { KpiCard } from "@/components/ui/kpi-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { periodLabel } from "@/lib/dates";
import { formatARS } from "@/lib/money";
import { getLiabilitiesReport } from "@/lib/services/liabilities.service";

const formatHours = (hours: number) =>
  `${hours.toLocaleString("es-AR", { maximumFractionDigits: 2 })} hs`;

/** Pasivos con el personal a hoy y previsión del próximo aguinaldo. */
export async function LiabilitiesView() {
  const { rows, totals, sacPeriod, vacationYear } = await getLiabilitiesReport();
  const sacLabel = sacPeriod ? periodLabel(sacPeriod.month, sacPeriod.year) : null;

  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6 text-sm">
          Todavía no hay empleados.{" "}
          <Link href="/employees/new" className="font-medium text-primary hover:underline">
            Cargar un empleado
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard
          label="Horas a compensar"
          accent="amber"
          value={formatARS(totals.balanceAmount)}
          hint={`${formatHours(totals.balanceHours)} a favor de los empleados, al valor actual`}
        />
        <KpiCard
          label={`Vacaciones pendientes ${vacationYear}`}
          accent="slate"
          value={`${totals.vacationDays} días`}
          hint="Según el cupo sugerido por antigüedad"
        />
        <KpiCard
          label={sacLabel ? `Aguinaldo estimado · ${sacLabel}` : "Aguinaldo estimado"}
          accent="jade"
          value={formatARS(totals.sacAmount)}
          hint={
            totals.sacWithoutData > 0
              ? `Empleados sin meses liquidados: ${totals.sacWithoutData}`
              : "Con las remuneraciones liquidadas hasta hoy"
          }
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/70 pb-4">
          <CardTitle className="text-base">Detalle por empleado</CardTitle>
          <CardDescription>
            El aguinaldo es una estimación: toma la mejor remuneración del semestre y supone que
            cada empleado sigue hasta el final. No contempla aumentos futuros.
            {totals.sacFromPrevious &&
              " Los importes con * usan el último mes liquidado, porque todavía no hay meses de ese semestre."}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empleado</TableHead>
                <TableHead>Sucursal</TableHead>
                <TableHead className="text-right">Horas a compensar</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="text-right">Vacaciones cargadas</TableHead>
                <TableHead className="text-right">Días pendientes</TableHead>
                <TableHead className="text-right">Aguinaldo estimado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.employeeId}>
                  <TableCell>
                    <Link
                      href={`/employees/${r.employeeId}`}
                      className="font-medium hover:text-primary hover:underline"
                    >
                      {r.fullName}
                    </Link>
                    {!r.active && (
                      <Badge variant="warning" className="ml-1.5">
                        De baja
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{r.branchName}</TableCell>
                  <TableCell className="text-right font-mono">
                    {r.balanceHours === 0 ? "—" : formatHours(r.balanceHours)}
                    {r.balanceHours < 0 && (
                      <p className="font-sans text-xs text-muted-foreground">debe horas</p>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {r.balanceHours > 0 ? formatARS(r.balanceAmount) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-muted-foreground">
                    {r.vacation ? `${r.vacation.taken} de ${r.vacation.suggested}` : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    {r.vacation ? r.vacation.remaining : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {r.sac
                      ? `${formatARS(r.sac.amount)}${r.sac.basis === "previous" ? " *" : ""}`
                      : r.active
                        ? "Sin datos"
                        : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
