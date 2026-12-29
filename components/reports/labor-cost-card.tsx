import Link from "next/link";

import { Badge } from "@/components/ui/badge";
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
import { periodLabel } from "@/lib/dates";
import { formatARS } from "@/lib/money";
import type { getLaborCostReport, LaborCostRow } from "@/lib/services/labor-cost.service";

const formatPercent = (value: number | null) =>
  value == null
    ? "—"
    : `${value.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** Costo laboral sobre ventas del período, con su evolución por sucursal. */
export function LaborCostCard({
  report,
  month,
  year,
}: {
  report: Awaited<ReturnType<typeof getLaborCostReport>>;
  month: number;
  year: number;
}) {
  const current = report.months.find((m) => m.month === month && m.year === year);
  if (!current) return null;

  const { rows, selling, company } = current.summary;
  const hasSales = selling.percent != null;
  const hasSac = Number(company.sac) > 0;
  const allSell = rows.every((r) => r.percent != null);
  const totals = !hasSales || allSell ? [company] : [selling, company];

  const trend = report.months.filter((m) => m.summary.selling.percent != null);
  const trendBranches = new Map<string, string>();
  for (const m of trend) {
    for (const r of m.summary.rows) if (r.percent != null) trendBranches.set(r.key, r.branchName);
  }

  const renderRow = (row: LaborCostRow, isTotal: boolean) => {
    const hours = report.hoursByBranch[row.key];
    return (
      <TableRow key={row.key} className={isTotal ? "bg-secondary/50 font-semibold" : undefined}>
        <TableCell className="font-medium">{row.branchName}</TableCell>
        <TableCell className="text-right font-mono">{formatARS(row.cost)}</TableCell>
        {hasSac && (
          <TableCell className="text-right font-mono text-muted-foreground">
            {formatARS(row.sac)}
          </TableCell>
        )}
        <TableCell className="text-right font-mono">
          {row.percent == null ? "—" : formatARS(row.sales)}
        </TableCell>
        <TableCell className="text-right font-mono font-semibold">
          {formatPercent(row.percent)}
        </TableCell>
        <TableCell className="text-right font-mono">
          {row.percent != null && hours ? formatARS(Number(row.sales) / hours) : "—"}
        </TableCell>
      </TableRow>
    );
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border/70 pb-4">
        <CardTitle className="text-base">Costo laboral sobre ventas</CardTitle>
        <CardDescription>
          Qué parte de las ventas del mes se va en sueldos. El costo no descuenta adelantos ni
          incluye cargas sociales, y el aguinaldo va aparte: sirve para comparar tus locales entre
          sí y mes a mes.
          {current.draft && " La liquidación está en borrador: los números pueden cambiar."}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {!hasSales && (
          <p className="border-b border-border/70 px-6 py-4 text-sm">
            Faltan las ventas de {periodLabel(month, year)}.{" "}
            <Link
              href={`/performance?month=${month}&year=${year}`}
              className="font-medium text-primary hover:underline"
            >
              Cargar ventas por sucursal
            </Link>
          </p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sucursal</TableHead>
              <TableHead className="text-right">Costo laboral</TableHead>
              {hasSac && <TableHead className="text-right">Aguinaldo</TableHead>}
              <TableHead className="text-right">Ventas</TableHead>
              <TableHead className="text-right">Costo / ventas</TableHead>
              <TableHead className="text-right">Venta por hora trabajada</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => renderRow(r, false))}
            {totals.map((r) => renderRow(r, true))}
          </TableBody>
        </Table>

        {trend.length > 1 && (
          <div className="border-t border-border/70">
            <h3 className="px-6 pb-1 pt-4 text-sm font-semibold">Costo / ventas mes a mes</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sucursal</TableHead>
                  {trend.map((m) => (
                    <TableHead key={`${m.year}-${m.month}`} className="text-right">
                      {periodLabel(m.month, m.year)}
                      {m.draft && (
                        <Badge variant="warning" className="ml-1.5">
                          Borrador
                        </Badge>
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...trendBranches].map(([key, name]) => (
                  <TableRow key={key}>
                    <TableCell className="font-medium">{name}</TableCell>
                    {trend.map((m) => (
                      <TableCell key={`${m.year}-${m.month}`} className="text-right font-mono">
                        {formatPercent(m.summary.rows.find((r) => r.key === key)?.percent ?? null)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
