import { CheckCircle2, TriangleAlert } from "lucide-react";

/** Banners de éxito/error para PRG (?saved= / ?error=). */
export function PageMessages({
  saved,
  error,
}: {
  saved?: string | null;
  error?: string | null;
}) {
  return (
    <>
      {saved && (
        <p
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> {saved}
        </p>
      )}
      {error && (
        <p
          role="alert"
          aria-live="assertive"
          className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> <span>{error}</span>
        </p>
      )}
    </>
  );
}
