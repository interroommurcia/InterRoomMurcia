import "server-only";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../supabaseAdmin";
import { getSupabaseAuthServer } from "./supabaseServer";

export type AvisosPropietario = {
  factura: boolean;
  liquidacion: boolean;
  habitacion: boolean;
  documento: boolean;
};

export const AVISOS_POR_DEFECTO: AvisosPropietario = { factura: true, liquidacion: true, habitacion: true, documento: true };

export type PropietarioActivo = {
  authUserId: string;
  email: string;
  clienteId: string;
  nombre: string;
  avisos: AvisosPropietario;
};

export type SesionPropietario =
  | { estado: "sin_sesion" }
  | { estado: "sin_vincular"; email: string | null }
  | ({ estado: "ok" } & PropietarioActivo);

// ilike trata % y _ como comodines: los escapamos para comparar el email literal.
const literalIlike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// Quién es el propietario que navega y qué ficha de cliente le corresponde.
// La vinculación se crea sola en el primer acceso si el email VERIFICADO
// (Google/Apple ya lo verifican; el registro con contraseña exige confirmar el
// correo) coincide con un único cliente propietario. Si no, "sin_vincular":
// el equipo de InterRoom tiene que revisar el email en su ficha.
export async function getSesionPropietario(): Promise<SesionPropietario> {
  const supabase = getSupabaseAuthServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { estado: "sin_sesion" };

  const admin = getSupabaseAdmin();
  const { data: cuenta } = await admin
    .from("propietario_cuentas")
    .select("cliente_id, avisos")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  let clienteId = (cuenta?.cliente_id as string | undefined) ?? null;
  let avisos = { ...AVISOS_POR_DEFECTO, ...((cuenta?.avisos as Partial<AvisosPropietario> | null) ?? {}) };

  if (!clienteId) {
    const email = user.email?.toLowerCase().trim();
    if (!email || !user.email_confirmed_at) return { estado: "sin_vincular", email: email ?? null };
    const { data: candidatos } = await admin
      .from("clientes")
      .select("id")
      .ilike("email", literalIlike(email))
      .or("tipo.eq.propietario,tipo_secundario.eq.propietario")
      .limit(2);
    if (!candidatos || candidatos.length !== 1) return { estado: "sin_vincular", email };
    clienteId = candidatos[0].id as string;
    const { error } = await admin
      .from("propietario_cuentas")
      .insert({ auth_user_id: user.id, cliente_id: clienteId, email, last_login_at: new Date().toISOString() });
    if (error) return { estado: "sin_vincular", email };
    avisos = { ...AVISOS_POR_DEFECTO };
  }

  const { data: cliente } = await admin.from("clientes").select("nombre, apellidos").eq("id", clienteId).maybeSingle();
  if (!cliente) return { estado: "sin_vincular", email: user.email ?? null };

  return {
    estado: "ok",
    authUserId: user.id,
    email: user.email ?? "",
    clienteId,
    nombre: `${cliente.nombre} ${cliente.apellidos ?? ""}`.trim(),
    avisos,
  };
}

// Para las rutas /api/propietario: devuelve el propietario o la respuesta 401.
export async function requerirPropietario(): Promise<PropietarioActivo | NextResponse> {
  const s = await getSesionPropietario();
  if (s.estado !== "ok") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { estado: _e, ...p } = s;
  return p;
}
