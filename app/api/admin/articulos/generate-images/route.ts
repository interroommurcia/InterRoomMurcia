import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { getSupabaseAdmin } from "../../../../../lib/supabaseAdmin";

export const maxDuration = 120;

const STYLE_SUFFIX =
  "Style: ultra-realistic professional photography of the Region of Murcia (Spain), 16:9 landscape aspect ratio, 8K, warm Mediterranean golden-hour light, terracotta and ochre palette, palm trees and Levantine architecture when appropriate, no watermarks, no text overlays, no logos, no people";

// Modelo principal: Nano Banana 2 Lite (el más barato y rápido de Gemini).
// gemini-2.5-flash-image está deprecado (se apaga el 15-03-2027) y queda solo
// como respaldo. Se puede forzar otro con GEMINI_IMAGE_MODEL en Vercel.
const MODELOS_GEMINI = [process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"];
const REINTENTOS_GEMINI = 2;
const DELAY_ENTRE_IMAGENES_MS = process.env.IMAGENES_PROVEEDOR === "together" ? 11_000 : 1500;
const PRESUPUESTO_MS = 95_000; // maxDuration 120 s: no empezar imágenes nuevas pasado esto

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

type Resultado = { buffer: Buffer | null; error?: string; rateLimited?: boolean };

async function llamarGemini(model: string, prompt: string, apiKey: string, conAspecto: boolean): Promise<Resultado & { status?: number }> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Generate a photorealistic image: ${prompt}. ${STYLE_SUFFIX}` }] }],
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
        ...(conAspecto ? { imageConfig: { aspectRatio: "16:9" } } : {}),
      },
    }),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    console.error(`[gemini-image] ${model}`, res.status, err.slice(0, 300));
    return { buffer: null, error: `${model} ${res.status}`, rateLimited: res.status === 429, status: res.status };
  }
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts as Array<{ inlineData?: { data: string } }> | undefined;
  const b64 = parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (!b64) return { buffer: null, error: `${model}: sin imagen en la respuesta` };
  return { buffer: Buffer.from(b64, "base64") };
}

async function generateImageGemini(prompt: string): Promise<Resultado> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { buffer: null, error: "GEMINI_API_KEY no configurada" };

  let ultimoError = "";
  for (const model of MODELOS_GEMINI) {
    for (let intento = 0; intento < REINTENTOS_GEMINI; intento++) {
      if (intento > 0) await delay(4000);
      let r = await llamarGemini(model, prompt, apiKey, true);
      // Si el modelo rechaza imageConfig, repetir sin él (el prompt ya pide 16:9).
      if (!r.buffer && r.status === 400) r = await llamarGemini(model, prompt, apiKey, false);
      if (r.buffer) return r;
      ultimoError = r.error || "error desconocido";
      // 400/403/404: reintentar el mismo modelo no sirve; pasar al siguiente.
      if (r.status && [400, 403, 404].includes(r.status)) break;
    }
  }
  return { buffer: null, error: ultimoError };
}

// Together AI: FLUX.1 [schnell] Free (endpoint gratuito, usa TOGETHER_API_KEY).
async function generateImageTogether(prompt: string): Promise<Resultado> {
  const apiKey = process.env.TOGETHER_API_KEY;
  if (!apiKey) return { buffer: null, error: "TOGETHER_API_KEY no configurada" };
  let ultimo = "";
  for (let intento = 0; intento < 3; intento++) {
    if (intento > 0) await delay(12_000); // el endpoint gratuito limita peticiones por minuto
    try {
      const res = await fetch("https://api.together.xyz/v1/images/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "black-forest-labs/FLUX.1-schnell-Free",
          prompt: `${prompt}. ${STYLE_SUFFIX}`.slice(0, 1400),
          width: 1024,
          height: 576,
          steps: 4,
          n: 1,
          response_format: "b64_json",
        }),
      });
      if (!res.ok) {
        const err = await res.text().catch(() => "");
        console.error("[together-image]", res.status, err.slice(0, 300));
        ultimo = `Together ${res.status}`;
        if (res.status === 429 || res.status >= 500) continue;
        break; // 400/401/402/403: reintentar no sirve
      }
      const data = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      if (!b64) { ultimo = "Together: sin imagen en la respuesta"; continue; }
      return { buffer: Buffer.from(b64, "base64") };
    } catch (err) {
      ultimo = `Together: ${err instanceof Error ? err.message : "error de red"}`;
    }
  }
  return { buffer: null, error: ultimo };
}

async function generateImagePollinations(prompt: string): Promise<{ buffer: Buffer | null; error?: string }> {
  const shortStyle = "ultra-realistic photo, Murcia Spain, 16:9, golden-hour light, no text, no watermarks, no people";
  const cleaned = prompt.replace(/\s+/g, " ").trim().slice(0, 380);
  const styledPrompt = `${cleaned}. ${shortStyle}`;
  const encoded = encodeURIComponent(styledPrompt);
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=1024&height=576&nologo=true&seed=${Date.now()}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await delay(5000);
    try {
      const res = await fetch(url, { redirect: "follow" });
      if (res.status === 429 || res.status === 402 || res.status === 500 || res.status === 400) {
        console.warn(`[pollinations-imagen] intento ${attempt + 1}: status ${res.status}`);
        continue;
      }
      if (!res.ok) {
        console.error("[pollinations-imagen]", res.status);
        return { buffer: null, error: `Pollinations ${res.status}` };
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length < 1000) {
        console.warn(`[pollinations-imagen] intento ${attempt + 1}: respuesta muy pequeña (${buffer.length}b)`);
        continue;
      }
      return { buffer };
    } catch (err) {
      console.warn(`[pollinations-imagen] intento ${attempt + 1}: ${err}`);
    }
  }
  return { buffer: null, error: "Pollinations falló tras 3 intentos" };
}

// Gemini primero (con reintentos y modelo de respaldo). Pollinations solo si
// Gemini agota todo, y se avisa con `fallback: true` para que se vea en el panel.
async function generateImage(prompt: string): Promise<{ buffer: Buffer | null; error?: string; fallback?: boolean }> {
  // IMAGENES_PROVEEDOR en Vercel: "pollinations" (gratis), "together" (FLUX
  // gratis, con Pollinations de respaldo) o vacío (Gemini, de pago).
  const proveedor = process.env.IMAGENES_PROVEEDOR;
  if (proveedor === "pollinations") {
    const poll = await generateImagePollinations(prompt);
    return poll.buffer ? { buffer: poll.buffer } : { buffer: null, error: poll.error };
  }
  const principal = proveedor === "together" ? await generateImageTogether(prompt) : await generateImageGemini(prompt);
  if (principal.buffer) return principal;
  const nombre = proveedor === "together" ? "Together" : "Gemini";
  console.log(`[generate-image] ${nombre} falló (${principal.error}), fallback a Pollinations`);
  const poll = await generateImagePollinations(prompt);
  if (poll.buffer) return { buffer: poll.buffer, fallback: true };
  return { buffer: null, error: `${nombre}: ${principal.error} | Pollinations: ${poll.error}` };
}

// Cualquier formato de entrada → WebP 16:9. Grande (1280x720) y miniatura (480x270).
async function optimizar(buffer: Buffer): Promise<{ grande: Buffer; mini: Buffer }> {
  const base = sharp(buffer).rotate();
  const [grande, mini] = await Promise.all([
    base.clone().resize(1280, 720, { fit: "cover", position: "attention" }).webp({ quality: 78 }).toBuffer(),
    base.clone().resize(480, 270, { fit: "cover", position: "attention" }).webp({ quality: 70 }).toBuffer(),
  ]);
  return { grande, mini };
}

async function uploadImage(buffer: Buffer, path: string): Promise<string | null> {
  const supabaseAdmin = getSupabaseAdmin();
  await supabaseAdmin.storage.createBucket("blog-imagenes", { public: true }).catch(() => {});
  const { error } = await supabaseAdmin.storage
    .from("blog-imagenes")
    .upload(path, buffer, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
  if (error) {
    console.error("[upload-image]", error.message);
    return null;
  }
  const { data } = supabaseAdmin.storage.from("blog-imagenes").getPublicUrl(path);
  return data.publicUrl;
}

export async function POST(req: NextRequest) {
  const { slug, heroImagePrompt, sectionPrompts } = await req.json();
  if (!slug || !heroImagePrompt) {
    return NextResponse.json({ error: "slug y heroImagePrompt requeridos" }, { status: 400 });
  }

  // sectionPrompts conserva la posición de cada sección (null = sin prompt),
  // así la imagen s{i} siempre corresponde a la sección i.
  const prompts = (Array.isArray(sectionPrompts) ? sectionPrompts : []) as Array<string | null>;
  const ts = Date.now();
  const jobs: Array<{ prompt: string; path: string; key: string }> = [
    { prompt: heroImagePrompt, path: `${slug}/${ts}-hero.webp`, key: "hero" },
  ];
  prompts.slice(0, 4).forEach((p, i) => {
    if (typeof p === "string" && p.trim()) jobs.push({ prompt: p, path: `${slug}/${ts}-s${i}.webp`, key: `s${i}` });
  });

  const inicio = Date.now();
  const errors: string[] = [];
  const fallbacks: string[] = [];
  const images: Record<string, string | null> = {};

  for (const job of jobs) {
    if (Date.now() - inicio > PRESUPUESTO_MS) {
      errors.push(`${job.key}: sin tiempo, vuelve a pulsar «Generar imágenes»`);
      images[job.key] = null;
      continue;
    }
    const { buffer, error, fallback } = await generateImage(job.prompt);
    if (!buffer) {
      errors.push(`${job.key}: ${error || "generación falló"}`);
      images[job.key] = null;
    } else {
      try {
        const { grande, mini } = await optimizar(buffer);
        const url = await uploadImage(grande, job.path);
        if (!url) errors.push(`${job.key}: upload falló`);
        images[job.key] = url;
        if (url && fallback) fallbacks.push(job.key);
        if (job.key === "hero") images.heroThumb = await uploadImage(mini, job.path.replace("-hero.webp", "-hero-thumb.webp"));
      } catch (e) {
        errors.push(`${job.key}: no se pudo procesar la imagen (${e instanceof Error ? e.message : "error"})`);
        images[job.key] = null;
      }
    }
    if (job !== jobs[jobs.length - 1]) await delay(DELAY_ENTRE_IMAGENES_MS);
  }

  if (errors.length) console.warn("[generate-images] errores:", errors);
  return NextResponse.json({
    images,
    errors: errors.length ? errors : undefined,
    fallbacks: fallbacks.length ? fallbacks : undefined,
  });
}
