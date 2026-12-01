import { NextRequest, NextResponse } from "next/server";
import { aprobarBorradores, generarBorradoresMes, listarBorradores } from "../../../../../lib/factura/borradores";
import { whatsappConfigurado } from "../../../../../lib/whatsappCloud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function mensajeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  return /estado/.test(msg) && /column|columna/i.test(msg)
    ? "Falta correr supabase/migration_portal_propietario.sql en Supabase"
    : msg || "Error desconocido";
}

export async function GET() {
  try {
    return NextResponse.json({ borradores: await listarBorradores(), whatsapp: whatsappConfigurado() });
  } catch (e: unknown) {
    return NextResponse.json({ error: mensajeError(e) }, { status: 500 });
  }
}

// { accion: "generar" } crea ya los borradores del mes (sin esperar al cron).
// { accion: "aprobar", ids: [...] } aprueba varios en orden de correlativo.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  try {
    if (body?.accion === "generar") return NextResponse.json(await generarBorradoresMes());
    if (body?.accion === "aprobar" && Array.isArray(body.ids)) {
      return NextResponse.json(await aprobarBorradores(body.ids.map(String)));
    }
    return NextResponse.json({ error: "accion no válida" }, { status: 400 });
  } catch (e: unknown) {
    return NextResponse.json({ error: mensajeError(e) }, { status: 500 });
  }
}
