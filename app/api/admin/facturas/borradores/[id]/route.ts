import { NextRequest, NextResponse } from "next/server";
import { aprobarBorrador, descartarBorrador } from "../../../../../../lib/factura/borradores";

const mensaje = (e: unknown) =>
  (e instanceof Error ? e.message : (e as { message?: string } | null)?.message) || "Error desconocido";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Aprueba un borrador. Admite { numero } para fijar el correlativo a mano.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await aprobarBorrador(params.id, body?.numero ?? null));
  } catch (e: unknown) {
    return NextResponse.json({ error: mensaje(e) }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await descartarBorrador(params.id);
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    return NextResponse.json({ error: mensaje(e) }, { status: 500 });
  }
}
