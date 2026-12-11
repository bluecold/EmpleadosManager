import { Eye, Lock, PenLine } from "lucide-react";
import Link from "next/link";

import { GeneratePayrollForm } from "@/components/forms/payroll-forms";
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
import { periodLabel, todayDbDate } from "@/lib/dates";
import { formatARS } from "@/lib/money";
import { listPayrolls } from "@/lib/services/payroll.service";

export const dynamic = "force-dynamic";

export default async function PayrollIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { saved, error } = await searchParams;
  const payrolls = await listPayrolls();
  const today = todayDbDate();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Liquidación de sueldos</h1>
        <p className="text-sm text-muted-foreground">
          Pre-liquidación editable del mes, cierre inmutable y control de pagos.
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Generar período</CardTitle>
          <CardDescription>
            Calcula automáticamente sueldo/horas, feriados, presentismo, plus vacacional,
            SAC si corresponde, adelantos y demás conceptos ya cargados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GeneratePayrollForm
            defaultMonth={today.getUTCMonth() + 1}
            defaultYear={today.getUTCFullYear()}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historial de liquidaciones</CardTitle>
        </CardHeader>
        <CardContent>
          {payrolls.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay liquidaciones generadas. Creá la primera con el formulario de arriba.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Período</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Empleados</TableHead>
                  <TableHead className="text-right">Neto total</TableHead>
                  <TableHead className="text-right">Pagado</TableHead>
                  <TableHead className="text-right">Pendiente</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payrolls.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">
                      {periodLabel(p.periodMonth, p.periodYear)}
                    </TableCell>
                    <TableCell>
                      {p.status === "closed" ? (
                        <Badge variant="success">
                          <Lock className="mr-1 size-3" /> Cerrada
                        </Badge>
                      ) : (
                        <Badge variant="warning">
                          <PenLine className="mr-1 size-3" /> Borrador
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">{p.employeeCount}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatARS(p.netTotal)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatARS(p.paidTotal)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatARS(p.pendingTotal)}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/payroll/${p.id}`}>
                          <Eye className="size-4" /> Ver
                        </Link>
                      </Button>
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
