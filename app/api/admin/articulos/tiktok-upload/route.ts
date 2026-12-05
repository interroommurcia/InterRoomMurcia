import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../../../lib/supabaseAdmin";

// Dos destinos para el vídeo del TikTok, siempre con subida DIRECTA a Supabase
// Storage desde el navegador (evita el límite de 4,5 MB del cuerpo de las funciones):
//  - temporal ("tiktok-videos", se vacía a los 7 días): hand-off por QR al móvil.
//  - guardado ("articulos-videos", permanente): un vídeo por artículo, con el slug
//    como nombre, para descargarlo o compartirlo luego sin volver a montarlo.
const TEMPORAL = "tiktok-videos";
const GUARDADO = "articulos-videos";

const limpiarSlug = (s: unknown) => String(s || "tiktok").replace(/[^a-zA-Z0-9-]/g, "-").slice(0, 80);

// ¿Hay ya un vídeo guardado para este artículo?
export async function GET(req: NextRequest) {
  const slug = limpiarSlug(req.nextUrl.searchParams.get("slug"));
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage.from(GUARDADO).list("", { search: `${slug}.mp4`, limit: 5 });
  if (error) return NextResponse.json({ guardado: false });
  const f = (data ?? []).find((x) => x.name === `${slug}.mp4`);
  if (!f) return NextResponse.json({ guardado: false });
  const { data: pub } = admin.storage.from(GUARDADO).getPublicUrl(`${slug}.mp4`);
  return NextResponse.json({ guardado: true, publicUrl: pub.publicUrl, fecha: f.updated_at ?? f.created_at ?? null });
}

export async function POST(req: NextRequest) {
  const supabaseAdmin = getSupabaseAdmin();
  const body = await req.json().catch(() => ({}));
  const safe = limpiarSlug(body.slug);
  const guardar = body.guardar === true;

  const bucket = guardar ? GUARDADO : TEMPORAL;
  await supabaseAdmin.storage.createBucket(bucket, { public: true, fileSizeLimit: "50MB" }).catch(() => {});

  const path = guardar ? `${safe}.mp4` : `${safe}-${Date.now()}.mp4`;
  // Guardar = sustituir: se borra el anterior para que la URL firmada pueda escribir.
  if (guardar) await supabaseAdmin.storage.from(bucket).remove([path]).catch(() => {});
  const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) {
    return NextResponse.json({ error: error?.message || "No se pudo preparar la subida" }, { status: 500 });
  }

  const { data: pub } = supabaseAdmin.storage.from(bucket).getPublicUrl(path);
  return NextResponse.json({ bucket, path, token: data.token, publicUrl: pub.publicUrl });
}
