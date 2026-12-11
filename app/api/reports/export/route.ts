import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { AuthGuardError, requireAdmin } from "@/lib/auth-guard";
import { periodLabel } from "@/lib/dates";
import { buildPayrollCsv, buildPayrollXlsx } from "@/lib/services/export.service";
import { getPayrollItemsByPeriod } from "@/lib/services/reports.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
  } catch (e) {
    const status = e instanceof AuthGuardError ? e.status : 401;
    const message = e instanceof Error ? e.message : "Sesión no iniciada.";
    return NextResponse.json({ error: message }, { status });
  }

  const params = request.nextUrl.searchParams;
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  const format = params.get("format") === "xlsx" ? "xlsx" : "csv";

  if (!month || month < 1 || month > 12 || !year) {
    return NextResponse.json({ error: "Parámetros month/year inválidos." }, { status: 400 });
  }

  const payroll = await getPayrollItemsByPeriod(month, year);
  if (!payroll) {
    return NextResponse.json(
      { error: `No hay liquidación para ${periodLabel(month, year)}.` },
      { status: 404 },
    );
  }

  const fileBase = `resumen-sueldos-${year}-${String(month).padStart(2, "0")}`;

  if (format === "csv") {
    return new NextResponse(buildPayrollCsv(payroll), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileBase}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const buffer = await buildPayrollXlsx(payroll);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
