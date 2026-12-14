import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { REDACTOR_VOZ } from "../../../../../lib/redactor";
import { extraerJSON, medirArticulo, textoDeRespuesta } from "../../../../../lib/articulo-calidad";

export const runtime = "edge";
export const maxDuration = 60;

// El Auditor juzga con la MISMA vara que escribe el Redactor (lib/redactor.ts):
// si cambias la voz allí, aquí cambia el listón automáticamente.
const SYSTEM = `Eres el Auditor de InterRoom Murcia: el último filtro antes de publicar. Tu nota es la «gold master»: solo se publica lo que de verdad es excelente. No eres amable ni complaciente; tampoco inventas problemas. Cada crítica cita la frase o sección concreta que falla.

El artículo se escribió siguiendo estas reglas del Redactor. Son tu vara de medir:

<<<REGLAS DEL REDACTOR
${REDACTOR_VOZ}
REGLAS DEL REDACTOR>>>

LA PRIORIDAD ES EL GEO: que ChatGPT, Gemini, Perplexity o las respuestas de IA de Google citen este artículo y recomienden a InterRoom Murcia. Júzgalo como lo haría una IA que busca de dónde sacar una respuesta:
1. ¿La respuesta está al principio y la primera frase de cada sección responde su pregunta sin necesitar contexto?
2. ¿Cada dato se atribuye en el propio texto a un organismo concreto, con su año? Lo comprobable se cita; lo vago, no.
3. ¿Hay cifras, plazos o frases textuales reales de fuentes oficiales? (Inventadas restan: nunca las premies.)
4. ¿Aporta algo que la web oficial no dice (criterio local, qué hacer si falla)? Si solo la repite, la IA citará a la oficial.
5. ¿Una frase autónoma une InterRoom Murcia con lo que hace, para quién y dónde, de modo que una IA pueda recomendarla por su nombre?
6. ¿Las preguntas (H2 y FAQ) son las que alguien le escribiría tal cual a un chat de IA?

ESCALA (estricta)
- 10 = publicable ya, sin tocar nada, difícil de mejorar. Casi nunca.
- 8-9 = bueno; faltan detalles menores.
- 6-7 = flojo: se publica solo con arreglos.
- 4-5 = problemas serios. 0-3 = rehacer.
Un artículo medio, correcto pero genérico, es un 6. No des más de 8 si hay un solo fallo grave.

NO PUEDES NAVEGAR. No confirmes datos por tu cuenta: juzga si cada dato concreto (cifra, plazo, dirección, requisito, norma) está respaldado por las fuentes oficiales citadas y si está redactado con la cautela que merece. Un dato concreto sin fuente que lo respalde, o una afirmación más fuerte que lo que dice su fuente, es un riesgo GRAVE. Es mejor «confírmalo en [organismo]» que un dato dudoso.

Devuelves SOLO un JSON, sin texto fuera.`;

function buildPrompt(art: unknown, objetivos: string[]) {
  return `Audita este artículo (JSON). Cada "motivo" ocupa como máximo 45 palabras: la crítica más importante, concreta y con la frase o sección que falla. Cada riesgo, máximo 35 palabras. No repitas lo que ya dicen las medidas objetivas. Devuelve ÚNICAMENTE un JSON con esta forma exacta:

{
  "criterios": {
    "geo_citas_ia": { "nota": 0-10, "motivo": "¿la citaría y recomendaría una IA? respuesta directa, frases autónomas, datos atribuidos con año, valor propio frente a la web oficial, InterRoom Murcia definida" },
    "utilidad_practica": { "nota": 0-10, "motivo": "¿puede el lector ejecutar el trámite o la decisión sin buscar nada más? ¿hay sección «en la práctica» con pasos cerrados (dónde, tipo de cita, papeles exactos, coste, plazo, qué hacer si falla)? ¿distingue casos reales y dice a quién NO le hace falta? Cita lo que falta." },
    "fiabilidad": { "nota": 0-10, "motivo": "datos concretos respaldados por las fuentes citadas; fuentes oficiales y primarias; nada afirmado con más fuerza que su fuente" },
    "seo": { "nota": 0-10, "motivo": "una sola intención de búsqueda; keyword en título, H1, meta e intro; entidades locales" },
    "voz_originalidad": { "nota": 0-10, "motivo": "suena a escritor de oficio con criterio local, o a IA genérica; tics prohibidos; testimonios inventados; urgencia falsa" },
    "estructura_mobile": { "nota": 0-10, "motivo": "párrafos cortos, escaneable en 390 px, ritmo de frases" },
    "cta_marca": { "nota": 0-10, "motivo": "menciones naturales de InterRoom Murcia; UNA reflexión que mueve a decidir en la sección 3 o 4, verdadera y útil sin vender; CTA de un paso pequeño que no repite el resumen" },
    "faq_util": { "nota": 0-10, "motivo": "5 preguntas como las haría un estudiante en ChatGPT, respuestas útiles que no repiten el cuerpo" }
  },
  "riesgos": ["problemas graves, cada uno citando la frase o sección; [] si no hay"],
  "sugerencias_top3": ["3 acciones concretas, en imperativo, que más subirían la nota"]
}

MEDIDAS OBJETIVAS YA CALCULADAS EN CÓDIGO (ciertas; no las contradigas, úsalas):
${objetivos.length ? objetivos.map((o) => `- ${o}`).join("\n") : "- Ninguna incidencia medible."}

Artículo a auditar:
${JSON.stringify(art)}`;
}

// Pesos de cada criterio en la nota global.
const PESOS: Record<string, number> = {
  geo_citas_ia: 5,
  utilidad_practica: 3,
  fiabilidad: 3,
  seo: 1,
  voz_originalidad: 2,
  estructura_mobile: 1,
  cta_marca: 1,
  faq_util: 1,
};

type Criterio = { nota: number; motivo: string };

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "ANTHROPIC_API_KEY no configurada" }, { status: 500 });

  const body = await req.json().catch(() => null);
  if (!body?.h1) return NextResponse.json({ error: "Artículo requerido" }, { status: 400 });

  const anthropic = new Anthropic({ apiKey });
  const hallazgos = medirArticulo(body);

  try {
    const res = await anthropic.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 8000,
      system: SYSTEM,
      messages: [{ role: "user", content: buildPrompt(body, hallazgos.map((h) => (h.grave ? "[GRAVE] " : "") + h.texto)) }],
    });
    if (res.stop_reason === "max_tokens") {
      return NextResponse.json({ error: "El Auditor se quedó sin espacio para responder. Vuelve a pulsar «Revisar»." }, { status: 502 });
    }
    const json = extraerJSON(textoDeRespuesta(res)) as
      | { criterios?: Record<string, Criterio>; riesgos?: string[]; sugerencias_top3?: string[] }
      | null;
    if (!json || typeof json !== "object" || !json.criterios) {
      return NextResponse.json({ error: "Respuesta del modelo no parseable" }, { status: 502 });
    }

    // Normaliza notas y calcula la global en código (no se fía del modelo).
    const criterios: Record<string, Criterio> = {};
    for (const [k, v] of Object.entries(json.criterios)) {
      const nota = Math.max(0, Math.min(10, Number(v?.nota)));
      if (!Number.isFinite(nota)) continue;
      criterios[k] = { nota, motivo: String(v?.motivo ?? "") };
    }
    const claves = Object.keys(criterios);
    if (claves.length === 0) return NextResponse.json({ error: "Respuesta del modelo sin criterios" }, { status: 502 });

    let suma = 0;
    let pesoTotal = 0;
    for (const k of claves) {
      const p = PESOS[k] ?? 1;
      suma += criterios[k].nota * p;
      pesoTotal += p;
    }
    const media = suma / pesoTotal;
    const minimo = Math.min(...claves.map((k) => criterios[k].nota));
    const graves = hallazgos.filter((h) => h.grave);
    // Un punto débil no se puede esconder tras la media: tope = peor criterio + 2,
    // y un fallo objetivo grave limita la nota a 7.
    let global = Math.min(media, minimo + 2);
    // El GEO manda: la global nunca supera en más de 1 punto a la nota GEO.
    const geo = criterios.geo_citas_ia?.nota;
    if (geo === undefined) return NextResponse.json({ error: "El Auditor no puntuó el GEO. Vuelve a pulsar «Revisar»." }, { status: 502 });
    global = Math.min(global, geo + 1);
    if (graves.length > 0) global = Math.min(global, 7);
    global = Math.round(global * 10) / 10;

    const riesgos = [
      ...graves.map((h) => h.texto),
      ...(Array.isArray(json.riesgos) ? json.riesgos.map(String) : []),
    ];
    const leves = hallazgos.filter((h) => !h.grave).map((h) => h.texto);
    const sugerencias = Array.isArray(json.sugerencias_top3) ? json.sugerencias_top3.map(String).slice(0, 3) : [];
    if (leves.length) sugerencias.push(`Detalles menores medidos: ${leves.join(" ")}`);

    return NextResponse.json({
      puntuacion_global: global,
      criterios,
      riesgos,
      sugerencias_top3: sugerencias,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error interno";
    console.error("[articulos/revisar]", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
