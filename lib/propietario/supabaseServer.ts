import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";

// Cliente de Supabase Auth con la sesión del propietario (cookies). Solo para
// leer quién es: los datos se consultan con service role filtrando por su
// cliente_id (ver lib/propietario/sesion.ts).
export function getSupabaseAuthServer() {
  const store = cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (lista: { name: string; value: string; options: CookieOptions }[]) => {
        // En Server Components no se pueden escribir cookies; el middleware ya
        // refresca la sesión, así que aquí se ignora sin romper.
        try {
          lista.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {}
      },
    },
  });
}
