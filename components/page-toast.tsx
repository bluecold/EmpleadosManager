"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, TriangleAlert, X } from "lucide-react";

export function PageToast({
  saved,
  error,
}: {
  saved?: string | null;
  error?: string | null;
}) {
  const [showSaved, setShowSaved] = useState(Boolean(saved));
  const [showError, setShowError] = useState(Boolean(error));

  useEffect(() => {
    if (!saved && !error) return;

    // Limpia ?saved= y ?error= de la barra de direcciones para evitar que un F5 repita el aviso.
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      let touched = false;
      if (url.searchParams.has("saved")) {
        url.searchParams.delete("saved");
        touched = true;
      }
      if (url.searchParams.has("error")) {
        url.searchParams.delete("error");
        touched = true;
      }
      if (touched) {
        const next = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, "", next);
      }
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    if (saved) {
      timers.push(setTimeout(() => setShowSaved(false), saved.length > 70 ? 12_000 : 4500));
    }
    if (error) {
      timers.push(setTimeout(() => setShowError(false), 7500));
    }
    return () => timers.forEach(clearTimeout);
  }, [saved, error]);

  if ((!saved || !showSaved) && (!error || !showError)) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-[calc(100vw-2rem)] max-w-md flex-col gap-2.5">
      {saved && showSaved ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-emerald-200 bg-card px-4 py-3 text-sm text-foreground shadow-lg ring-1 ring-black/5"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"
          >
            <CheckCircle2 className="size-4" />
          </span>
          <p className="min-w-0 flex-1 pt-0.5 font-medium text-foreground">{saved}</p>
          <button
            type="button"
            onClick={() => setShowSaved(false)}
            aria-label="Cerrar notificación"
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {error && showError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-red-200 bg-card px-4 py-3 text-sm text-foreground shadow-lg ring-1 ring-black/5"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700"
          >
            <TriangleAlert className="size-4" />
          </span>
          <p className="min-w-0 flex-1 pt-0.5 font-medium text-red-900">{error}</p>
          <button
            type="button"
            onClick={() => setShowError(false)}
            aria-label="Cerrar alerta de error"
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
