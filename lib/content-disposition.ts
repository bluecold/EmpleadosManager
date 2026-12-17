/**
 * Header Content-Disposition seguro para cualquier nombre de archivo.
 * Los headers HTTP solo admiten latin1: tildes descompuestas (macOS), emojis o
 * espacios especiales hacían fallar la descarga. Se envía una versión ASCII y,
 * en `filename*` (RFC 5987), el nombre real.
 */
export function contentDisposition(type: "inline" | "attachment", fileName: string): string {
  const name = fileName.normalize("NFC").toWellFormed();
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
