import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";

export const ATTACHMENT_BUCKET = "attendance-attachments";
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function sanitizeFilename(name: string): string {
  const base = name.trim().replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(-100) || "certificado";
}

export async function uploadAttendanceAttachment(
  employeeId: string,
  dateIso: string,
  file: File,
): Promise<{ path: string; name: string }> {
  if (file.size <= 0) {
    throw new Error("El archivo adjunto está vacío.");
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("El adjunto supera el límite de 5 MB.");
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error("Formato no permitido. Subí un PDF o una imagen (JPG, PNG o WEBP).");
  }

  const safeName = sanitizeFilename(file.name);
  const path = `${employeeId}/${dateIso}-${randomUUID().slice(0, 8)}-${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const supabase = await createClient();
  const { error } = await supabase.storage
    .from(ATTACHMENT_BUCKET)
    .upload(path, buffer, { contentType: file.type, upsert: true });

  if (error) {
    throw new Error(`No se pudo subir el adjunto a Storage: ${error.message}`);
  }

  return { path, name: file.name.trim() || safeName };
}

export async function removeAttendanceAttachment(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    const supabase = await createClient();
    await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]);
  } catch {
    // Limpieza best-effort: no bloquea el guardado si el objeto ya no existe.
  }
}

export async function downloadAttendanceAttachment(path: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(ATTACHMENT_BUCKET)
    .download(path);
  if (error || !data) {
    throw new Error(error?.message || "No se pudo descargar el adjunto.");
  }
  return data;
}
