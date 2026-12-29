import Link from "next/link";

import { cn } from "@/lib/utils";

const TABS = [
  { id: "treasury", label: "Tesorería y costos", href: "/reports" },
  { id: "liabilities", label: "Pasivos y previsión", href: "/reports?tab=liabilities" },
] as const;

export type ReportTab = (typeof TABS)[number]["id"];

export function ReportTabs({ current }: { current: ReportTab }) {
  return (
    <nav aria-label="Secciones de reportes" className="flex gap-1 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === current ? "page" : undefined}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
            tab.id === current
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
