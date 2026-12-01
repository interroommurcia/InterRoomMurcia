import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getSupabaseAuthServer } from "../../../../lib/propietario/supabaseServer";

export const dynamic = "force-dynamic";

// Vuelta de Google/Apple (?code=…) y de los emails de Supabase: verificar la
// cuenta y recuperar contraseña (?token_hash=…&type=…). Para los emails, la
// plantilla de Supabase debe apuntar aquí (ver docs en el resumen del portal):
//   {{ .SiteURL }}/propietario/auth/callback?token_hash={{ .TokenHash }}&type=signup
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  // Solo redirige dentro del portal (evita open redirect).
  const nextParam = url.searchParams.get("next") ?? "";
  const destino = nextParam.startsWith("/propietario") ? nextParam : type === "recovery" ? "/propietario/nueva-contrasena" : "/propietario";

  const supabase = getSupabaseAuthServer();
  let error: string | null = null;
  if (code) {
    const r = await supabase.auth.exchangeCodeForSession(code);
    error = r.error?.message ?? null;
  } else if (tokenHash && type) {
    const r = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    error = r.error?.message ?? null;
  } else {
    error = "Enlace incompleto";
  }

  if (error) {
    const entrar = new URL("/propietario/entrar", url.origin);
    entrar.searchParams.set("error", "El enlace no es válido o ha caducado. Vuelve a intentarlo.");
    return NextResponse.redirect(entrar);
  }
  return NextResponse.redirect(new URL(destino, url.origin));
}
