import { NextResponse } from "next/server";
import { requerirPropietario } from "../../../../../lib/propietario/sesion";
import { getSupabaseAdmin } from "../../../../../lib/supabaseAdmin";
import { descargarClienteDocumento } from "../../../../../lib/clienteDocumentos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const p = await requerirPropietario();
  if (p instanceof NextResponse) return p;

  const { data: doc } = await getSupabaseAdmin()
    .from("cliente_documentos")
    .select("cliente_id, solo_contabilidad")
    .eq("id", params.id)
    .maybeSingle();
  if (!doc || doc.cliente_id !== p.clienteId || doc.solo_contabilidad) {
    return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  }

  const archivo = await descargarClienteDocumento(params.id);
  if (!archivo) return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  const descargar = new URL(req.url).searchParams.has("descargar");
  const nombre = encodeURIComponent(archivo.nombre);
  return new NextResponse(new Uint8Array(archivo.buffer), {
    headers: {
      "Content-Type": archivo.contentType,
      "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename*=UTF-8''${nombre}`,
      "Cache-Control": "private, no-store",
    },
  });
}
