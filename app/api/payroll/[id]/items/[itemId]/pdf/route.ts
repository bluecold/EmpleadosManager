import { renderToBuffer } from "@react-pdf/renderer";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { AuthGuardError, requireAdmin } from "@/lib/auth-guard";
import { PayrollReceiptDocument } from "@/components/pdf/payroll-receipt";
import { prisma } from "@/lib/prisma";
import { buildReceiptData } from "@/lib/services/receipt-data.service";
import { getSettings } from "@/lib/services/settings.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Comprobante interno de pago en PDF (1 página, para enviar por WhatsApp).
 * Solo para liquidaciones cerradas: el borrador todavía no es un importe final.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> },
) {
  try {
    await requireAdmin();
  } catch (e) {
    const status = e instanceof AuthGuardError ? e.status : 401;
    const message = e instanceof Error ? e.message : "Sesión no iniciada.";
    return NextResponse.json({ error: message }, { status });
  }

  const { id, itemId } = await params;
  const [settings, item] = await Promise.all([
    getSettings(),
    prisma.payrollItem.findFirst({
      where: { id: itemId, payrollId: id },
      include: {
        employee: true,
        payroll: { select: { periodMonth: true, periodYear: true, status: true } },
      },
    }),
  ]);

  if (!item) {
    return NextResponse.json({ error: "Comprobante no encontrado." }, { status: 404 });
  }
  if (item.payroll.status !== "closed") {
    return NextResponse.json(
      { error: "El comprobante se genera al cerrar la liquidación." },
      { status: 409 },
    );
  }

  const branch = item.branchId
    ? await prisma.branch.findUnique({ where: { id: item.branchId }, select: { name: true } })
    : null;
  const branchName = item.branchName ?? branch?.name ?? "Sin sucursal";

  const data = buildReceiptData(
    item,
    { periodMonth: item.payroll.periodMonth, periodYear: item.payroll.periodYear },
    settings,
    branchName,
  );

  const buffer = await renderToBuffer(PayrollReceiptDocument({ data }));

  const filename = `comprobante-${item.payroll.periodYear}-${String(item.payroll.periodMonth).padStart(2, "0")}-${item.employee.dni}.pdf`;
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
