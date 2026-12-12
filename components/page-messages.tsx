import { randomUUID } from "node:crypto";

import { PageToast } from "./page-toast";

/** Notificaciones flotantes (toast) para respuestas PRG (?saved= / ?error=). */
export function PageMessages({
  saved,
  error,
}: {
  saved?: string | null;
  error?: string | null;
}) {
  if (!saved && !error) return null;
  return <PageToast key={randomUUID()} saved={saved} error={error} />;
}
