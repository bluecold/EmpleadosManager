import { NextResponse } from "next/server";

import { AuthGuardError, requireAdmin } from "@/lib/auth-guard";
import { backupFileName, createBackup } from "@/lib/services/backup.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Descarga el respaldo completo de los datos (solo administradores). */
export async function GET() {
  try {
    await requireAdmin();
  } catch (e) {
    const status = e instanceof AuthGuardError ? e.status : 401;
    const message = e instanceof Error ? e.message : "Sesión no iniciada.";
    return NextResponse.json({ error: message }, { status });
  }

  try {
    const content = await createBackup();
    return new NextResponse(new Uint8Array(content), {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="${backupFileName()}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("Error al generar el respaldo:", e);
    return NextResponse.json({ error: "No se pudo generar el respaldo." }, { status: 500 });
  }
}
