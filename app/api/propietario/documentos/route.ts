import { NextRequest, NextResponse } from "next/server";
import { requerirPropietario } from "../../../../lib/propietario/sesion";
import { propiedadEsDelPropietario } from "../../../../lib/propietario/datos";
import { subirClienteDocumento } from "../../../../lib/clienteDocumentos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 10 * 1024 * 1024;
const TIPOS_OK = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/;
const CATEGORIAS = { seguro: "Seguro del hogar", escritura: "Escritura", otro: "Documento" } as const;

// Subida desde el portal: seguro del hogar, escritura (una o varias fotos) u otro.
export async function POST(req: NextRequest) {
  const p = await requerirPropietario();
  if (p instanceof NextResponse) return p;

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Formulario no válido" }, { status: 400 });

  const categoria = String(form.get("categoria") ?? "");
  if (!(categoria in CATEGORIAS)) return NextResponse.json({ error: "Tipo de documento no válido" }, { status: 400 });

  const propiedadId = String(form.get("propiedad_id") ?? "") || null;
  if (propiedadId && !(await propiedadEsDelPropietario(propiedadId, p.clienteId))) {
    return NextResponse.json({ error: "Ese piso no es tuyo" }, { status: 403 });
  }

  const venceEl = String(form.get("vence_el") ?? "") || null;
  if (venceEl && !/^\d{4}-\d{2}-\d{2}$/.test(venceEl)) {
    return NextResponse.json({ error: "Fecha de vencimiento no válida" }, { status: 400 });
  }
  const aseguradora = String(form.get("aseguradora") ?? "").trim().slice(0, 80);

  const archivos = form.getAll("archivo").filter((a): a is File => a instanceof File && a.size > 0);
  if (archivos.length === 0) return NextResponse.json({ error: "Adjunta al menos un archivo" }, { status: 400 });
  if (archivos.length > 15) return NextResponse.json({ error: "Máximo 15 archivos a la vez" }, { status: 400 });
  for (const a of archivos) {
    if (a.size > MAX_BYTES) return NextResponse.json({ error: `${a.name} pesa más de 10 MB` }, { status: 400 });
    if (!TIPOS_OK.test(a.type)) return NextResponse.json({ error: `${a.name}: solo PDF o imagen` }, { status: 400 });
  }

  try {
    const etiqueta = CATEGORIAS[categoria as keyof typeof CATEGORIAS] + (aseguradora ? ` · ${aseguradora}` : "");
    const subidos = [];
    for (const [i, a] of archivos.entries()) {
      const ext = a.name.includes(".") ? a.name.slice(a.name.lastIndexOf(".")) : "";
      const nombre = archivos.length > 1 ? `${etiqueta} (pág. ${i + 1})${ext}` : `${etiqueta}${ext}`;
      subidos.push(
        await subirClienteDocumento(p.clienteId, nombre, categoria as "seguro" | "escritura" | "otro", Buffer.from(await a.arrayBuffer()), a.type, {
          propiedad_id: propiedadId,
          vence_el: categoria === "seguro" ? venceEl : null,
          subido_por: "propietario",
        }),
      );
    }
    return NextResponse.json({ ok: true, subidos: subidos.length });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? "Error");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
