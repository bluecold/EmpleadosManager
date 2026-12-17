import { cn } from "@/lib/utils";

const SIZES = {
  sm: "size-8",
  md: "size-9",
  lg: "size-10",
} as const;

/**
 * Isotipo vectorial de EmpleadosManager ("Pulso de Turnos"):
 * barras escalonadas de turnos solapados + punto esmeralda de control.
 */
export function BrandLogo({
  size = "md",
  className,
}: {
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0 rounded-lg shadow-xs", SIZES[size], className)}
    >
      <rect width="40" height="40" rx="10" fill="#0D6E5B" />
      <rect
        x="0.5"
        y="0.5"
        width="39"
        height="39"
        rx="9.5"
        stroke="#6EE7B7"
        strokeOpacity="0.32"
      />
      <rect x="9" y="11" width="15" height="4.2" rx="2.1" fill="#FFFFFF" />
      <rect x="16" y="17.9" width="15" height="4.2" rx="2.1" fill="#A7F3D0" />
      <rect
        x="9"
        y="24.8"
        width="11"
        height="4.2"
        rx="2.1"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
      <circle cx="27" cy="26.9" r="3.4" fill="#34D399" />
    </svg>
  );
}
