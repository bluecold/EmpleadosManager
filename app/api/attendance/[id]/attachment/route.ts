import { contentDisposition } from "@/lib/content-disposition";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  AuthGuardError,
  requireAttendanceAccess,
} from "@/lib/auth-guard";
import { getAttendance } from "@/lib/services/attendance.service";
import { downloadAttendanceAttachment } from "@/lib/services/storage.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  let ctx: Awaited<ReturnType<typeof requireAttendanceAccess>>;
  try {
    ctx = await requireAttendanceAccess();
  } catch (e) {
    const status = e instanceof AuthGuardError ? e.status : 401;
    const message = e instanceof Error ? e.message : "Sesión no iniciada.";
    return NextResponse.json({ error: message }, { status });
  }

  const { id } = await params;
  const record = await getAttendance(id);
  if (!record || !record.attachmentPath) {
    return NextResponse.json({ error: "Adjunto no encontrado." }, { status: 404 });
  }

  if (
    ctx.role === "branch_manager" &&
    record.branchId !== ctx.branchId &&
    record.employee.branchId !== ctx.branchId
  ) {
    return NextResponse.json(
      { error: "No tenés permiso para ver adjuntos de otra sucursal." },
      { status: 403 },
    );
  }

  try {
    const blob = await downloadAttendanceAttachment(record.attachmentPath);
    const buffer = await blob.arrayBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": blob.type || "application/octet-stream",
        "Content-Disposition": contentDisposition("inline", record.attachmentName || "adjunto"),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error al descargar el adjunto.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
