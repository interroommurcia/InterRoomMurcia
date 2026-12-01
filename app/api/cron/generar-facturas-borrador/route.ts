import { NextRequest, NextResponse } from "next/server";
import { generarBorradoresMes } from "../../../../lib/factura/borradores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Programado del 5 al 7 de cada mes (vercel.json). Idempotente: el 6 y el 7
// solo crean los borradores que faltaran (mensualidades añadidas tarde).
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}` && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await generarBorradoresMes()) });
  } catch (e: unknown) {
    // Los errores de Supabase son objetos {message}, no instancias de Error.
    const msg = e instanceof Error ? e.message : (e as { message?: string } | null)?.message;
    return NextResponse.json({ error: msg || "Error desconocido" }, { status: 500 });
  }
}
