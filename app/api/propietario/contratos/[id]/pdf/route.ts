import { NextResponse } from "next/server";
import { requerirPropietario } from "../../../../../../lib/propietario/sesion";
import { descargarPdfContrato, getContrato } from "../../../../../../lib/contratos";
import { generarYSubirPdfSiProcede } from "../../../../../../lib/contratos-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// El contrato de gestión firmado aparece solo en Documentos: no hay que subirlo.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const p = await requerirPropietario();
  if (p instanceof NextResponse) return p;

  const contrato = await getContrato(params.id);
  if (!contrato || contrato.cliente_id !== p.clienteId || contrato.deleted_at) {
    return NextResponse.json({ error: "Contrato no encontrado" }, { status: 404 });
  }
  if (contrato.estado !== "firmado") {
    return NextResponse.json({ error: "El PDF estará disponible cuando ambas partes hayan firmado" }, { status: 409 });
  }
  if (!contrato.pdf_storage_path) await generarYSubirPdfSiProcede(contrato.id);

  const pdf = await descargarPdfContrato(contrato.id);
  if (!pdf) return NextResponse.json({ error: "PDF no disponible" }, { status: 404 });
  const descargar = new URL(req.url).searchParams.has("descargar");
  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="contrato-gestion-${contrato.id.slice(0, 8)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
