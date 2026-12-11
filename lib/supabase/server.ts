import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseAnonKey, supabaseUrl } from "@/lib/env";

/** Cliente de Supabase para Server Components / Server Actions / Route Handlers. */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // setAll desde un Server Component: se ignora, el middleware refresca la sesión.
        }
      },
    },
  });
}

export interface SessionUser {
  id: string;
  email: string | null;
}

/**
 * Usuario autenticado actual o null (null también si Supabase no está configurado).
 * Cacheado por request con React.cache() y validado vía getClaims() (JWKS local,
 * sin roundtrip HTTPS extra por cada navegación).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) return null;
  return {
    id: sub,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
  };
});
