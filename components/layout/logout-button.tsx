"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton({
  compact = false,
  tone = "light",
}: {
  compact?: boolean;
  tone?: "light" | "dark";
}) {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const darkClasses =
    tone === "dark"
      ? "text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:ring-emerald-400/40 focus-visible:ring-offset-slate-900"
      : "";

  if (compact) {
    return (
      <Button
        variant="ghost"
        size="icon"
        onClick={handleLogout}
        aria-label="Cerrar sesión"
        title="Cerrar sesión"
        className={cn("shrink-0", darkClasses)}
      >
        <LogOut className="size-4" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleLogout}
      className={cn("w-full justify-start", darkClasses)}
    >
      <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
    </Button>
  );
}
