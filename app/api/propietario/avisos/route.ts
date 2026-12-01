import { NextRequest, NextResponse } from "next/server";
import { requerirPropietario, type AvisosPropietario } from "../../../../lib/propietario/sesion";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLAVES: (keyof AvisosPropietario)[] = ["factura", "liquidacion", "habitacion", "documento"];

// Qué avisos de WhatsApp quiere recibir el propietario.
export async function PATCH(req: NextRequest) {
  const p = await requerirPropietario();
  if (p instanceof NextResponse) return p;

  const body = (await req.json().catch(() => null)) as Partial<AvisosPropietario> | null;
  if (!body) return NextResponse.json({ error: "Cuerpo no válido" }, { status: 400 });
  const avisos = { ...p.avisos };
  for (const k of CLAVES) if (typeof body[k] === "boolean") avisos[k] = body[k] as boolean;

  const { error } = await getSupabaseAdmin().from("propietario_cuentas").update({ avisos }).eq("auth_user_id", p.authUserId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ avisos });
}
