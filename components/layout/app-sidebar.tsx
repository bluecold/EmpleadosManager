"use client";

import {
  Banknote,
  CalendarDays,
  CalendarRange,
  Coins,
  LayoutDashboard,
  PiggyBank,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Store,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { LogoutButton } from "./logout-button";

type NavItem = {
  label: string;
  href: string;
  icon: React.ElementType;
  adminOnly?: boolean;
};

export const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, adminOnly: true },
  { label: "Empleados", href: "/employees", icon: Users, adminOnly: true },
  { label: "Sucursales", href: "/branches", icon: Store, adminOnly: true },
  { label: "Feriados", href: "/holidays", icon: CalendarDays, adminOnly: true },
  { label: "Parámetros", href: "/settings", icon: Settings2, adminOnly: true },
  { label: "Asistencia y turnos", href: "/attendance", icon: CalendarRange },
  { label: "Vacaciones", href: "/vacations", icon: PiggyBank },
  { label: "Adelantos y bonos", href: "/advances", icon: Coins, adminOnly: true },
  { label: "Liquidación", href: "/payroll", icon: ReceiptText, adminOnly: true },
  { label: "Reportes", href: "/reports", icon: Banknote, adminOnly: true },
  { label: "Usuarios", href: "/users", icon: ShieldCheck, adminOnly: true },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function visibleNav(role: "admin" | "branch_manager") {
  return role === "admin" ? NAV : NAV.filter((item) => !item.adminOnly);
}

export function AppSidebar({
  userEmail,
  role = "admin",
  branchName = null,
}: {
  userEmail?: string | null;
  role?: "admin" | "branch_manager";
  branchName?: string | null;
}) {
  const pathname = usePathname();
  const items = visibleNav(role);

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r bg-card max-md:hidden">
      <div className="flex items-center gap-2 border-b px-4 py-4">
        <div className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Wallet className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-semibold">Gestión de Sueldos</p>
          <p className="truncate text-xs text-muted-foreground">
            {role === "branch_manager"
              ? `Encargado${branchName ? ` · ${branchName}` : ""}`
              : "Liquidación interna"}
          </p>
        </div>
      </div>

      <nav aria-label="Menú principal" className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground",
                isActive(pathname, item.href)
                  ? "bg-accent font-medium text-accent-foreground"
                  : "text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden="true" /> {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3">
        {userEmail && (
          <p className="truncate px-2 pb-2 text-xs text-muted-foreground" title={userEmail}>
            {userEmail}
          </p>
        )}
        <LogoutButton />
      </div>
    </aside>
  );
}

/** Barra horizontal para pantallas chicas (la sidebar es `hidden` en móvil). */
export function MobileNav({ role = "admin" }: { role?: "admin" | "branch_manager" }) {
  const pathname = usePathname();
  const items = visibleNav(role);
  return (
    <div className="flex items-center gap-2 border-b bg-card px-3 py-2 md:hidden">
      <nav aria-label="Navegación principal" className="flex min-w-0 flex-1 gap-1 overflow-x-auto pb-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm",
                isActive(pathname, item.href)
                  ? "bg-accent font-medium text-accent-foreground"
                  : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden="true" /> {item.label}
            </Link>
          );
        })}
      </nav>
      <LogoutButton compact />
    </div>
  );
}
