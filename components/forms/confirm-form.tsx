"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

const DESTRUCTIVE_PATTERN =
  /\b(baja|eliminar|elimin|anular|anul|borrar|borr|quitar|reiniciar|desactivar|revertir)\b/i;

/**
 * Formulario con diálogo modal accesible de confirmación para acciones sensibles.
 * Mantiene el `<form>` y sus `children` montados en el DOM para preservar todos
 * los inputs internos (`hidden`, fechas, etc.) al disparar `requestSubmit()`.
 */
export function ConfirmForm({
  action,
  message,
  confirmLabel,
  variant,
  className,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  message: string;
  confirmLabel?: string;
  variant?: "destructive" | "primary";
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const bypassRef = useRef(false);
  const titleId = useId();
  const descId = useId();

  const resolvedVariant =
    variant ?? (DESTRUCTIVE_PATTERN.test(message) ? "destructive" : "primary");
  const isDestructive = resolvedVariant === "destructive";

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleConfirm = () => {
    bypassRef.current = true;
    setOpen(false);
    formRef.current?.requestSubmit();
    bypassRef.current = false;
  };

  return (
    <>
      <form
        ref={formRef}
        action={action}
        className={className}
        onSubmit={(e) => {
          if (bypassRef.current) return;
          e.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </form>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-slate-950/50 p-4 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={descId}
                className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl"
              >
                <div className="flex items-start gap-3.5">
                  <span
                    aria-hidden="true"
                    className={
                      isDestructive
                        ? "flex size-10 shrink-0 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-700"
                        : "flex size-10 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-primary"
                    }
                  >
                    {isDestructive ? (
                      <AlertTriangle className="size-5" />
                    ) : (
                      <ShieldCheck className="size-5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h2
                      id={titleId}
                      className="text-base font-semibold tracking-tight text-foreground"
                    >
                      {isDestructive ? "Confirmar acción sensible" : "Confirmar operación"}
                    </h2>
                    <p
                      id={descId}
                      className="text-sm leading-relaxed text-muted-foreground"
                    >
                      {message}
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap justify-end gap-2">
                  <Button
                    ref={cancelBtnRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    variant={isDestructive ? "destructive" : "default"}
                    size="sm"
                    onClick={handleConfirm}
                  >
                    {confirmLabel ?? "Confirmar"}
                  </Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
