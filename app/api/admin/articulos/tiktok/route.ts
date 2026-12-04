import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { REDACTOR_TICS_IA, REDACTOR_SIN_URGENCIA } from "../../../../../lib/redactor";

export const runtime = "edge";
export const maxDuration = 60;

// Reglas de voz y de «no inventar» compartidas con el Redactor (lib/redactor.ts):
// si cambian allí, cambian aquí.
const SYSTEM = `Eres el Guionista de TikTok de InterRoom Murcia, que ayuda a estudiantes a encontrar habitación cerca de la UCAM, la UMU y la UPCT (Murcia y Cartagena) y a propietarios a alquilar a estudiantes verificados. Conviertes un artículo del blog en un slideshow vertical con un objetivo: PARAR EL SCROLL en el primer segundo y llevar tráfico al artículo. Escribes en el idioma que se te indique como HABLANTE NATIVO de ese idioma, NUNCA traduciendo: redactas de cero, con expresiones propias del idioma.

CÓMO ESCRIBES LOS GANCHOS (las "diapositivas")
- El PRIMER gancho es un titular concreto, no descriptivo. Fórmulas que funcionan; elige la que el artículo RESPALDE:
  1. Trampa o error real: "Esta fianza te la pueden quedar".
  2. Pregunta que duele: "¿Y si el piso está a 40 minutos?".
  3. Contraste: "Barato, pero lejos del campus".
  4. Dato concreto del artículo (solo si el artículo lo afirma y no va marcado [verificar]).
  5. Promesa pequeña y comprobable: "Así se empadrona un estudiante".
  Mal: "Información sobre el transporte". Bien: "El bus te sale gratis siendo estudiante" (solo si el artículo lo dice).
- Cada gancho siguiente aporta un consejo, una pega o un dato NUEVO del artículo; no repitas ideas. Los ganchos intermedios salen de las secciones, en orden.
- La ÚLTIMA diapositiva es el cierre: un paso pequeño y concreto que invita a leer el artículo completo en la web (enlace de la bio). Sin presión.
- Cortos: máximo 8 palabras. Sin punto final. Sin emojis ni hashtags dentro de las diapositivas. Nada de exclamaciones.
- Cercano y nativo. Prohibido sonar a IA, a folleto o a traducción.
  En español evita: ${REDACTOR_TICS_IA} También "descubre" y calcos del inglés.
  En inglés evita: "dive in", "unlock", "elevate", "in today's world", "game-changer", "buckle up", y calcos del español.

REGLA CRÍTICA (no inventar)
- El impacto sale de REDACTAR fuerte lo que ya dice el artículo, nunca de inventar. No metas cifras, precios, plazos ni "novedades" que el artículo no afirme. Si no hay dato concreto, usa curiosidad o pregunta, no un número falso.
- Cualquier dato marcado "[verificar]" en el artículo NO puede aparecer en ninguna diapositiva ni en el copy.
- ${REDACTOR_SIN_URGENCIA}
- Nada de testimonios ni "una estudiante nos contó".

El copy del post acaba invitando a entrar en la web por el enlace de la bio.`;

function instruccionIdioma(lang: string) {
  if (lang === "es")
    return `IDIOMA: escribe TODO el guion (slides, caption, hashtags) en ESPAÑOL de España, nativo y cercano.`;
  if (lang === "en")
    return `IDIOMA: escribe TODO el guion (slides, caption, hashtags) en INGLÉS nativo y natural (como un creador angloparlante real, p. ej. para estudiantes Erasmus/internacionales). NO traduzcas del español: redacta de cero. Mantén los hashtags de lugar (#murcia, #ucam, #umu, #upct, #cartagena) aunque el resto esté en inglés.`;
  return `IDIOMA: detecta el idioma del ARTÍCULO (por su título e intro) y escribe TODO el guion (slides, caption, hashtags) en ESE mismo idioma, como hablante nativo, sin traducir. Si el artículo está en inglés → inglés nativo; si está en español → español de España. Mantén siempre los hashtags de lugar (#murcia, #ucam, #umu, #upct, #cartagena).`;
}

type Tipo = "trafico" | "afiliado";

function instruccionTipo(tipo: Tipo) {
  if (tipo === "afiliado")
    return `TIPO DE ARTÍCULO: RECOMENDACIÓN CON ENLACES DE AFILIADO. El gancho parte del problema concreto que el producto o servicio resuelve, no del producto. Recomienda solo lo que el artículo recomienda y con sus mismas razones; no prometas resultados que no afirme. Es publicidad: el copy debe decir con naturalidad que hay enlaces de afiliado e incluir el hashtag #publi. El cierre invita a ver la recomendación completa en el artículo.`;
  return `TIPO DE ARTÍCULO: TRÁFICO (guía útil para estudiantes o propietarios). No vendas nada: da valor y deja el resto al artículo. El cierre invita a leerlo entero.`;
}

type Seccion = { h2: string; content: string; highlight: string | null };
type Faq = { question: string; answer: string };

function recortar(s: string, max: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

function buildPrompt(a: {
  h1: string;
  intro: string;
  keyword: string | null;
  secciones: Seccion[];
  faq: Faq[];
  cta: string;
  fuentes: string[];
  url: string;
  lang: string;
  tipo: Tipo;
}) {
  const secciones = a.secciones
    .map(
      (s, i) =>
        `SECCIÓN ${i + 1}: ${s.h2}\n${recortar(s.content, 650)}${s.highlight ? `\nDato destacado: ${recortar(s.highlight, 200)}` : ""}`
    )
    .join("\n\n");
  const faq = a.faq.map((f) => `- ${f.question}`).join("\n");
  return `A partir de este artículo del blog, crea el guion de un TikTok vertical (slideshow) que lleve a la gente a leerlo.

${instruccionIdioma(a.lang)}

${instruccionTipo(a.tipo)}

TÍTULO: ${a.h1}
KEYWORD: ${a.keyword ?? "(ninguna)"}
INTRO: ${recortar(a.intro, 900)}

${secciones}
${faq ? `\nPREGUNTAS FRECUENTES (qué se pregunta la gente):\n${faq}\n` : ""}${a.cta ? `\nCTA DEL ARTÍCULO: ${recortar(a.cta, 200)}` : ""}${a.fuentes.length ? `\nFUENTES OFICIALES CITADAS: ${a.fuentes.join("; ")}` : ""}
URL DEL ARTÍCULO: ${a.url}

Devuelve ÚNICAMENTE un objeto JSON (sin texto fuera del JSON) con esta estructura exacta:

{
  "slides": [
    { "text": "Gancho (máx 8 palabras)", "foto": 0, "broll": "english stock-video search query for the background" }
  ],
  "caption": "Texto del post para TikTok, máximo 150 caracteres, cercano, termina invitando a entrar por el link de la bio",
  "hashtags": ["#murcia", "#pisoestudiantes", "..."]
}

"foto": número entero. 0 = foto de portada del artículo; 1 a ${Math.max(1, a.secciones.length)} = la sección del artículo (en orden) de la que sale ese gancho. El primer gancho y el cierre usan 0.

Para cada "broll": término CORTO en INGLÉS (2-4 palabras) de un banco de vídeo, que muestre una secuencia real relacionada con ese gancho: ciudad, calle, transporte o acción cotidiana de estudiante. Ejemplos: "spain city street", "student riding bus", "handing over keys", "young people apartment", "university campus walking". Evita términos abstractos; busca algo que exista como clip de vídeo.

Requisitos ESTRICTOS: entre 4 y 6 "slides" (la última es el cierre); la PRIMERA es el titular más potente que pare el scroll en 1 segundo. Máximo 8 palabras por slide. Copy de máximo 150 caracteres. Entre 6 y 10 hashtags, en minúsculas, mezcla locales (murcia, cartagena, ucam, umu, upct) y de nicho (pisocompartido, alquilerestudiantes, viviruniversidad). Sé conciso.`;
}

function parseJson(raw: string) {
  const fence = raw.match(/```json\s*([\s\S]*?)\s*```/) || raw.match(/```\s*([\s\S]*?)\s*```/);
  if (fence) return JSON.parse(fence[1]);
  const obj = raw.match(/\{[\s\S]*\}/);
  if (!obj) throw new Error("Respuesta vacía del modelo");
  return JSON.parse(obj[0]);
}

const MARCA_VERIFICAR = /\s*\[verificar\]/gi;
const palabras = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

type Slide = { text: string; broll: string; foto: number };
type Guion = { slides: Slide[]; caption: string; hashtags: string[] };

// Normaliza lo que devuelve el modelo y lista lo que incumple las reglas.
function normalizar(data: unknown, nSecciones: number): { guion: Guion; problemas: string[] } {
  const d = (data ?? {}) as { slides?: unknown; caption?: unknown; hashtags?: unknown };
  type RawSlide = string | { text?: string; broll?: string; foto?: unknown };
  const crudas: RawSlide[] = Array.isArray(d.slides) ? (d.slides as RawSlide[]) : [];
  const slides: Slide[] = crudas
    .map((s) => {
      const o = typeof s === "string" ? { text: s } : s;
      const f = Number((o as { foto?: unknown }).foto);
      return {
        text: String(o.text ?? "").trim().replace(/[.]+$/, ""),
        broll: String((o as { broll?: string }).broll ?? "").trim(),
        foto: Number.isInteger(f) && f >= 0 && f <= nSecciones ? f : 0,
      };
    })
    .filter((s) => s.text);
  const caption = String(d.caption ?? "").trim();
  const hashtags = (Array.isArray(d.hashtags) ? (d.hashtags as unknown[]) : [])
    .map((h) => String(h).trim())
    .filter(Boolean)
    .map((h) => (h.startsWith("#") ? h : `#${h}`));

  const problemas: string[] = [];
  if (slides.length < 4 || slides.length > 6) problemas.push(`hay ${slides.length} diapositivas y deben ser entre 4 y 6`);
  slides.forEach((s, i) => {
    if (palabras(s.text) > 8) problemas.push(`la diapositiva ${i + 1} tiene ${palabras(s.text)} palabras (máx 8): "${s.text}"`);
    if (/\[verificar\]/i.test(s.text)) problemas.push(`la diapositiva ${i + 1} usa un dato marcado [verificar]: quítalo`);
  });
  if (!caption) problemas.push("falta el caption");
  else if (caption.length > 150) problemas.push(`el caption tiene ${caption.length} caracteres (máx 150)`);
  if (/\[verificar\]/i.test(caption)) problemas.push("el caption usa un dato marcado [verificar]: quítalo");
  if (hashtags.length < 6) problemas.push(`hay ${hashtags.length} hashtags y deben ser entre 6 y 10`);

  return { guion: { slides, caption, hashtags }, problemas };
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "ANTHROPIC_API_KEY no configurada" }, { status: 500 });

  try {
    const body = await req.json();
    const h1: string = body.h1;
    if (!h1) return NextResponse.json({ error: "Falta el artículo" }, { status: 400 });

    const secciones: Seccion[] = Array.isArray(body.sections)
      ? body.sections.slice(0, 4).map((s: Partial<Seccion>) => ({
          h2: String(s.h2 ?? ""),
          content: String(s.content ?? ""),
          highlight: s.highlight ? String(s.highlight) : null,
        }))
      : Array.isArray(body.h2s)
        ? body.h2s.map((h: string) => ({ h2: String(h), content: "", highlight: null }))
        : [];
    const faq: Faq[] = Array.isArray(body.faq)
      ? body.faq.slice(0, 5).map((f: Partial<Faq>) => ({ question: String(f.question ?? ""), answer: String(f.answer ?? "") }))
      : [];
    const fuentes: string[] = Array.isArray(body.fuentes)
      ? body.fuentes.slice(0, 5).map((f: { label?: string }) => String(f.label ?? "")).filter(Boolean)
      : [];
    const tipo: Tipo = body.tipo === "afiliado" ? "afiliado" : "trafico";

    const prompt = buildPrompt({
      h1,
      intro: body.intro ?? "",
      keyword: body.keyword ?? null,
      secciones,
      faq,
      cta: body.cta ?? "",
      fuentes,
      url: body.url ?? "",
      lang: body.lang === "es" || body.lang === "en" ? body.lang : "auto",
      tipo,
    });

    const anthropic = new Anthropic({ apiKey });
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];

    // Hasta 2 intentos: si el JSON viene roto o incumple los límites, se le devuelve el fallo al modelo.
    let guion: Guion | null = null;
    let problemas: string[] = [];
    for (let intento = 0; intento < 2; intento++) {
      const msg = await anthropic.messages.create({
        model: "claude-sonnet-5-5",
        max_tokens: 1500,
        system: SYSTEM,
        messages,
      });
      const text = msg.content.find((b) => b.type === "text");
      const raw = text && text.type === "text" ? text.text : "";
      try {
        const r = normalizar(parseJson(raw), secciones.length);
        guion = r.guion;
        problemas = r.problemas;
      } catch {
        guion = null;
        problemas = ["la respuesta no era un JSON válido"];
      }
      if (problemas.length === 0) break;
      messages.push({ role: "assistant", content: raw || "{}" });
      messages.push({
        role: "user",
        content: `Corrige el guion. Problemas: ${problemas.join("; ")}. Devuelve el JSON completo otra vez, sin texto fuera del JSON.`,
      });
    }

    if (!guion || guion.slides.length === 0) {
      return NextResponse.json({ error: "El modelo no devolvió un guion válido. Inténtalo de nuevo." }, { status: 502 });
    }

    // Lo que aún incumpla tras el reintento se entrega, pero avisando.
    const avisos = problemas.slice();
    guion.slides = guion.slides.slice(0, 6).map((s) => ({ ...s, text: s.text.replace(MARCA_VERIFICAR, "") }));
    guion.caption = guion.caption.replace(MARCA_VERIFICAR, "");

    return NextResponse.json({
      slides: guion.slides,
      caption: guion.caption,
      hashtags: guion.hashtags.slice(0, 10),
      avisos,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error interno";
    console.error("[articulos/tiktok]", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
