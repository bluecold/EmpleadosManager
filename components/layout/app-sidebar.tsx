"use client";

import { useEffect, useState } from "react";
import {
  Banknote,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Coins,
  LayoutDashboard,
  Menu,
  PiggyBank,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Store,
  Trophy,
  Users,
  X,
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

type NavSection = {
  title: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Operación diaria",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, adminOnly: true },
      { label: "Planificación mensual", href: "/planning", icon: CalendarClock, adminOnly: true },
      { label: "Asistencia y turnos", href: "/attendance", icon: CalendarRange },
      { label: "Vacaciones", href: "/vacations", icon: PiggyBank },
      { label: "Adelantos y bonos", href: "/advances", icon: Coins, adminOnly: true },
    ],
  },
  {
    title: "Cierre mensual",
    items: [
      { label: "Desempeño", href: "/performance", icon: Trophy, adminOnly: true },
      { label: "Liquidación", href: "/payroll", icon: ReceiptText, adminOnly: true },
      { label: "Reportes", href: "/reports", icon: Banknote, adminOnly: true },
    ],
  },
  {
    title: "Estructura",
    items: [
      { label: "Empleados", href: "/employees", icon: Users, adminOnly: true },
      { label: "Sucursales", href: "/branches", icon: Store, adminOnly: true },
      { label: "Feriados", href: "/holidays", icon: CalendarDays, adminOnly: true },
      { label: "Parámetros", href: "/settings", icon: Settings2, adminOnly: true },
      { label: "Usuarios", href: "/users", icon: ShieldCheck, adminOnly: true },
    ],
  },
];

export const NAV: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function visibleSections(role: "admin" | "branch_manager"): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items:
      role === "admin"
        ? section.items
        : section.items.filter((item) => !item.adminOnly),
  })).filter((section) => section.items.length > 0);
}

function BrandLockup({
  role,
  branchName,
}: {
  role: "admin" | "branch_manager";
  branchName?: string | null;
}) {
  return (
    <div className="flex items-center gap-3">
      <div
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary font-mono text-xs font-bold tracking-tight text-primary-foreground shadow-sm ring-1 ring-emerald-400/30"
      >
        EM
      </div>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-semibold tracking-tight text-white">
          EmpleadosManager
        </p>
        <p className="truncate text-[11px] text-sidebar-muted">
          {role === "branch_manager"
            ? `Encargado${branchName ? ` · ${branchName}` : ""}`
            : "Tesorería y legajos"}
        </p>
      </div>
    </div>
  );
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
  const sections = visibleSections(role);
  const userInitial = (userEmail?.trim()[0] ?? "A").toUpperCase();

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground max-md:hidden">
      <div className="border-b border-sidebar-border px-4 py-4">
        <BrandLockup role={role} branchName={branchName} />
      </div>

      <nav
        aria-label="Menú principal"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {sections.map((section) => (
          <div key={section.title} className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted/80">
              {section.title}
            </p>
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40",
                    active
                      ? "bg-[#0d6e5b]/25 font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/25"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        active ? "text-emerald-300" : "text-slate-400",
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-emerald-400"
                    />
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        {userEmail ? (
          <div className="mb-2 flex items-center gap-2.5 rounded-lg bg-slate-800/60 px-2.5 py-2">
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-700 font-mono text-xs font-semibold text-emerald-300"
            >
              {userInitial}
            </span>
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-xs font-medium text-slate-200"
                title={userEmail}
              >
                {userEmail}
              </p>
              <p className="truncate text-[11px] text-sidebar-muted">
                {role === "branch_manager" ? "Encargado" : "Administrador"}
              </p>
            </div>
          </div>
        ) : null}
        <LogoutButton tone="dark" />
      </div>
    </aside>
  );
}

/** Barra superior compacta + cajón lateral oscuro para pantallas móviles. */
export function MobileNav({
  role = "admin",
  userEmail = null,
  branchName = null,
}: {
  role?: "admin" | "branch_manager";
  userEmail?: string | null;
  branchName?: string | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sections = visibleSections(role);
  const currentItem = NAV.find((item) => isActive(pathname, item.href));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-sidebar-border bg-sidebar px-4 text-sidebar-foreground md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary font-mono text-[11px] font-bold text-primary-foreground ring-1 ring-emerald-400/30"
          >
            EM
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">
              {currentItem?.label ?? "EmpleadosManager"}
            </p>
            <p className="truncate text-[11px] text-sidebar-muted">
              EmpleadosManager
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menú de navegación"
          aria-expanded={open}
          className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/70 text-slate-200 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"
        >
          <Menu className="size-4" aria-hidden="true" />
        </button>
      </header>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex overscroll-contain md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
        >
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
          />

          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-2xl">
            <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-3.5">
              <BrandLockup role={role} branchName={branchName} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar menú"
                className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <nav
              aria-label="Navegación móvil"
              className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
            >
              {sections.map((section) => (
                <div key={section.title} className="space-y-1">
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted/80">
                    {section.title}
                  </p>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors",
                          active
                            ? "bg-[#0d6e5b]/25 font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/25"
                            : "text-slate-300 hover:bg-slate-800/80 hover:text-white",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={cn(
                              "size-4 shrink-0",
                              active ? "text-emerald-300" : "text-slate-400",
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {active ? (
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-emerald-400"
                          />
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="border-t border-sidebar-border p-3">
              {userEmail ? (
                <p
                  className="truncate px-2.5 pb-2 text-xs text-sidebar-muted"
                  title={userEmail}
                >
                  {userEmail}
                </p>
              ) : null}
              <LogoutButton tone="dark" />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
