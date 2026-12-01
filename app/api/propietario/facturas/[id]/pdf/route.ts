import { NextResponse } from "next/server";
import { requerirPropietario } from "../../../../../../lib/propietario/sesion";
import { descargarFacturaPdf, getFactura } from "../../../../../../lib/factura/facturas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const p = await requerirPropietario();
  if (p instanceof NextResponse) return p;

  const factura = await getFactura(params.id);
  // Solo sus facturas y solo emitidas (los borradores no existen para él).
  if (!factura || factura.cliente_id !== p.clienteId || factura.estado !== "emitida") {
    return NextResponse.json({ error: "Factura no encontrada" }, { status: 404 });
  }
  const pdf = await descargarFacturaPdf(factura.id);
  if (!pdf) return NextResponse.json({ error: "PDF no disponible" }, { status: 404 });

  const descargar = new URL(req.url).searchParams.has("descargar");
  return new NextResponse(new Uint8Array(pdf.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="${pdf.nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
