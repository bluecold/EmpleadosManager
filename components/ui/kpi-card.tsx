import * as React from "react";

import { cn } from "@/lib/utils";

const ACCENT_STYLES = {
  jade: "before:bg-primary",
  emerald: "before:bg-emerald-600",
  crimson: "before:bg-red-600",
  amber: "before:bg-amber-500",
  slate: "before:bg-slate-400",
} as const;

const VALUE_TONES = {
  default: "text-foreground",
  jade: "text-primary",
  emerald: "text-emerald-700",
  crimson: "text-red-700",
  amber: "text-amber-700",
} as const;

export function KpiCard({
  label,
  value,
  hint,
  accent = "slate",
  valueTone = "default",
  mono = true,
  icon,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  accent?: keyof typeof ACCENT_STYLES;
  valueTone?: keyof typeof VALUE_TONES;
  mono?: boolean;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-border/90 bg-card p-4 shadow-xs before:absolute before:inset-x-0 before:top-0 before:h-[3px]",
        ACCENT_STYLES[accent],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground">
          {label}
        </p>
        {icon ? (
          <span className="text-muted-foreground/80 [&_svg]:size-4" aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl",
          mono && "font-mono tabular-nums",
          VALUE_TONES[valueTone],
        )}
      >
        {value}
      </p>
      {hint ? (
        <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
      ) : null}
    </div>
  );
}
