import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../../../lib/supabaseAdmin";
import { BUCKET, CARPETA, elegirFoto, listarBanco, nombreDeFoto, usosDePortadas } from "../../../../../lib/banco-fotos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const mensaje = (e: unknown) => (e instanceof Error ? e.message : "Error interno");

export async function GET() {
  try {
    return NextResponse.json({ fotos: await listarBanco(getSupabaseAdmin()) });
  } catch (e) {
    return NextResponse.json({ error: mensaje(e) }, { status: 500 });
  }
}

// Subir una foto (ya reducida en el navegador), o rellenar portadas que faltan.
export async function POST(req: NextRequest) {
  const db = getSupabaseAdmin();
  try {
    if (req.headers.get("content-type")?.includes("application/json")) {
      const fotos = await listarBanco(db);
      if (!fotos.length) return NextResponse.json({ error: "El banco está vacío: sube fotos primero." }, { status: 400 });
      const { data, error } = await db.from("articulos").select("id, slug, keyword, h1, intro").is("hero_image", null);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const usos = await usosDePortadas(db);
      let puestas = 0;
      for (const art of data ?? []) {
        const foto = elegirFoto(fotos, art, usos);
        if (!foto) continue;
        const r = await db.from("articulos")
          .update({ hero_image: foto.url, hero_image_thumb: foto.thumb, updated_at: new Date().toISOString() })
          .eq("id", art.id);
        if (!r.error) {
          puestas++;
          usos.set(foto.url, (usos.get(foto.url) ?? 0) + 1);
        }
      }
      return NextResponse.json({ puestas, sinPortada: (data ?? []).length });
    }

    const form = await req.formData();
    const foto = form.get("foto");
    const thumb = form.get("thumb");
    const nombreOriginal = form.get("nombre");
    if (!(foto instanceof File) || !(thumb instanceof File) || typeof nombreOriginal !== "string") {
      return NextResponse.json({ error: "foto, thumb y nombre requeridos" }, { status: 400 });
    }
    if (foto.type !== "image/webp" || thumb.type !== "image/webp") {
      return NextResponse.json({ error: "Solo se admite WebP" }, { status: 400 });
    }
    await db.storage.createBucket(BUCKET, { public: true }).catch(() => {});
    const nombre = `${nombreDeFoto(nombreOriginal)}.webp`;
    for (const [ruta, archivo] of [[`${CARPETA}/${nombre}`, foto], [`${CARPETA}/thumb/${nombre}`, thumb]] as const) {
      const { error } = await db.storage.from(BUCKET).upload(ruta, Buffer.from(await archivo.arrayBuffer()), {
        contentType: "image/webp",
        upsert: true,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, nombre });
  } catch (e) {
    return NextResponse.json({ error: mensaje(e) }, { status: 500 });
  }
}
