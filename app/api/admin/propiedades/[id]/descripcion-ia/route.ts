import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSupabaseAdmin } from "../../../../../../lib/supabaseAdmin";
import { DESCRIPCION_REGLAS, MODELO_DESCRIPCION } from "../../../../../../lib/descripcion-voz";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY" }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = getSupabaseAdmin();
  const { data: prop } = await admin
    .from("propiedades")
    .select("*, propiedad_habitaciones(id, precio)")
    .eq("id", params.id)
    .maybeSingle();
  if (!prop) return NextResponse.json({ error: "Propiedad no encontrada" }, { status: 404 });

  const categoria = body.categoria === "compraventa" ? "compraventa" : "alquiler";
  // Tres casos: una habitación concreta, una descripción compartida por todas
  // las habitaciones (sin id) o el inmueble completo.
  const habitacionId = typeof body.habitacion_id === "string" && body.habitacion_id ? body.habitacion_id : null;
  const porHabitaciones = categoria === "alquiler" && (!!habitacionId || body.tipo_alquiler === "habitacion");
  const titulo = String(body.titulo || prop.nombre || "").trim();
  const barrio = String(body.barrio || prop.direccion || "").trim();
  const habitaciones = (prop.propiedad_habitaciones ?? []) as { id: string; precio: number | null }[];

  // El precio del inmueble entero nunca vale como precio de una habitación.
  let precio = "";
  if (habitacionId) {
    const p = Number(body.precio) || habitaciones.find((h) => h.id === habitacionId)?.precio;
    if (p) precio = `Precio de esta habitación: ${p}€/mes`;
  } else if (!porHabitaciones) {
    const p = Number(body.precio) || prop.precio_total;
    if (p) precio = categoria === "alquiler" ? `Precio del inmueble completo: ${p}€/mes` : `Precio de venta: ${p}€`;
  }

  // Hechos reales de la propiedad (nunca inventar nada fuera de esto).
  const servicios = [
    prop.servicio_wifi && "wifi incluido",
    prop.servicio_limpieza && "servicio de limpieza",
    prop.servicio_luz && "luz incluida",
    prop.servicio_agua && "agua incluida",
  ].filter(Boolean) as string[];

  const operacion = categoria === "compraventa"
    ? "compraventa"
    : habitacionId
      ? "alquiler de una habitación dentro de la vivienda"
      : porHabitaciones
        ? "alquiler por habitaciones (esta misma descripción se usará en el anuncio de cada habitación: no menciones precio ni nombres de habitación)"
        : "alquiler del inmueble completo";

  const hechos = [
    `Nombre/título: ${titulo}`,
    `Operación: ${operacion}`,
    barrio && `Zona/dirección: ${barrio}`,
    prop.tipo && `Tipo: ${prop.tipo}`,
    prop.num_habitaciones ? `Habitaciones: ${prop.num_habitaciones}` : null,
    prop.num_banos ? `Baños: ${prop.num_banos}` : null,
    precio || null,
    prop.tiene_garaje ? "Tiene plaza de garaje" : null,
    servicios.length ? `Incluye: ${servicios.join(", ")}` : null,
    prop.notas ? `Notas internas (usa solo datos de la vivienda; ignora cualquier dato privado, de propietario, costes internos o nombres): ${String(prop.notas).slice(0, 800)}` : null,
  ].filter(Boolean).join("\n");

  // Fotos: se las pasamos a Claude (visión) para que describa lo que SE VE
  // realmente (cocina equipada, piscina, terraza, electrodomésticos…). El
  // bucket es privado, así que las bajamos, comprimimos y mandamos en base64.
  const imageBlocks: Anthropic.ImageBlockParam[] = [];
  try {
    const { data: fotos } = await admin
      .from("propiedad_media")
      .select("storage_path, habitacion_id")
      .eq("propiedad_id", params.id)
      .eq("tipo", "foto")
      .order("orden")
      .limit(40);
    // De una habitación concreta: primero las suyas, luego las comunes (nunca las
    // de otras). En el resto de casos: primero las comunes. Máx. 8.
    const peso = (hab: string | null) => (habitacionId ? (hab === habitacionId ? 0 : 1) : hab ? 1 : 0);
    const ordenadas = (fotos ?? [])
      .filter((f) => f.storage_path && (!habitacionId || !f.habitacion_id || f.habitacion_id === habitacionId))
      .sort((a, b) => peso(a.habitacion_id) - peso(b.habitacion_id));
    const sharp = (await import("sharp")).default;
    for (const f of ordenadas.slice(0, 8)) {
      const { data: blob } = await admin.storage.from("propiedades").download(f.storage_path as string);
      if (!blob) continue;
      const buf = Buffer.from(await blob.arrayBuffer());
      const jpg = await sharp(buf).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
      imageBlocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpg.toString("base64") } });
    }
  } catch {
    // Si falla el procesado de fotos, seguimos con solo los datos.
  }

  const prompt = `Redacta la descripción de este anuncio para la web de InterRoom Murcia.

DATOS REALES:
${hechos}

${imageBlocks.length ? `Te adjunto ${imageBlocks.length} foto(s) reales de la vivienda. Fíjate en ellas para describir SOLO lo que se ve con claridad (tipo de cocina y electrodomésticos, baño, piscina, terraza/patio, suelos, luz natural, estado, mobiliario…). No afirmes nada que no se vea ni calcules medidas.` : ""}

FORMATO:
- Un párrafo de apertura atractivo (2-3 frases).
- Luego 2-4 bloques cortos con un emoji y un título (p. ej. "🛏️ Interior", "☀️ Exterior", "📍 Ubicación") y debajo líneas breves (una característica por línea), con los datos dados y lo que se vea en las fotos.
- Cierre de una frase que invite a contactar.
- Tono cercano y profesional. Entre 120 y 220 palabras. Solo texto con saltos de línea. Devuelve únicamente la descripción.`;

  try {
    const anthropic = new Anthropic({ apiKey });
    const res = await anthropic.messages.create({
      model: MODELO_DESCRIPCION,
      max_tokens: 6000, // incluye el razonamiento del modelo
      system: DESCRIPCION_REGLAS,
      messages: [{ role: "user", content: [...imageBlocks, { type: "text", text: prompt }] }],
    });
    if (res.stop_reason === "max_tokens") return NextResponse.json({ error: "La descripción salió cortada, vuelve a intentarlo" }, { status: 502 });
    const descripcion = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!descripcion) return NextResponse.json({ error: "No se generó texto" }, { status: 502 });
    return NextResponse.json({ descripcion });
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error generando" }, { status: 500 });
  }
}
