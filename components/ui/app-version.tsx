import { cn } from "@/lib/utils";

/** Versión publicada. Se completa sola en cada build (ver `next.config.ts`). */
export function AppVersion({ className }: { className?: string }) {
  return (
    <p className={cn("text-[11px]", className)}>
      Versión {process.env.NEXT_PUBLIC_APP_VERSION}
    </p>
  );
}
