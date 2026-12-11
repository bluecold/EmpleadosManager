"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  if (compact) {
    return (
      <Button
        variant="ghost"
        size="icon"
        onClick={handleLogout}
        aria-label="Cerrar sesión"
        title="Cerrar sesión"
        className="shrink-0"
      >
        <LogOut className="size-4" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <Button variant="ghost" size="sm" onClick={handleLogout} className="w-full justify-start">
      <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
    </Button>
  );
}
