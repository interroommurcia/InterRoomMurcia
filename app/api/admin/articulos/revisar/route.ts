import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { REDACTOR_VOZ } from "../../../../../lib/redactor";
import { respuestaConLatido } from "../../../../../lib/respuesta-latido";
import {
  COMPROBACIONES_CODIGO,
  extraerJSON,
  medirArticulo,
  textoDeRespuesta,
  type Criterio,
} from "../../../../../lib/articulo-calidad";

export const runtime = "edge";

// Lista FIJA de comprobaciones que necesitan criterio (sí/no). Junto con las
// medidas en código forman la nota: no se inventan exigencias nuevas en cada pasada.
const COMPROBACIONES_IA: Array<{ id: string; criterio: Criterio; peso: number; pregunta: string }> = [
  { id: "geo_respuesta", criterio: "geo_citas_ia", peso: 3, pregunta: "Las primeras 40-60 palabras de la intro responden de forma directa la pregunta de la keyword." },
  { id: "geo_secciones", criterio: "geo_citas_ia", peso: 3, pregunta: "La primera frase de cada sección responde su H2 y se entiende sin leer nada antes." },
  { id: "geo_datos", criterio: "geo_citas_ia", peso: 3, pregunta: "Cada cifra, plazo o requisito importante dice en el propio texto de qué organismo sale." },
  { id: "geo_valor", criterio: "geo_citas_ia", peso: 3, pregunta: "Aporta al menos un criterio práctico que la web oficial no da (qué hacer si falla, qué preguntar, error a evitar)." },
  { id: "util_quien", criterio: "utilidad_practica", peso: 2, pregunta: "Dice a quién le hace falta y a quién no (cumple si el tema no lo requiere)." },
  { id: "util_pasos", criterio: "utilidad_practica", peso: 3, pregunta: "La sección «en la práctica» permite actuar: pasos numerados con dónde, cómo, qué llevar, coste y plazo cuando existan en el tema." },
  { id: "util_fallo", criterio: "utilidad_practica", peso: 2, pregunta: "Dice qué hacer si algo falla." },
  { id: "fiab_respaldo", criterio: "fiabilidad", peso: 3, pregunta: "Ningún dato concreto queda sin respaldo: o lo cubre una fuente citada o se dice «confírmalo en…»." },
  { id: "fiab_fuerza", criterio: "fiabilidad", peso: 3, pregunta: "Nada se afirma con más fuerza de la que permite su fuente." },
  { id: "voz_natural", criterio: "voz_originalidad", peso: 2, pregunta: "Suena a persona con criterio: sin lenguaje burocrático ni de proceso interno («en los artículos revisados»)." },
  { id: "voz_repeticion", criterio: "voz_originalidad", peso: 2, pregunta: "La misma recomendación o frase no aparece más de dos veces en todo el artículo." },
  { id: "cta_reflexion", criterio: "cta_marca", peso: 1, pregunta: "Hay una reflexión de decisión verdadera en la sección 3 o 4 y el CTA pide un paso pequeño y concreto." },
  { id: "faq_respuestas", criterio: "faq_util", peso: 1, pregunta: "Las FAQ son preguntas reales y sus respuestas no copian el cuerpo ni meten datos nuevos." },
];

const SYSTEM = `Eres el Auditor de InterRoom Murcia. Verificas un artículo contra una LISTA CERRADA de comprobaciones: para cada una decides si cumple o no. No añades exigencias que no estén en la lista.

La prioridad es el GEO: que ChatGPT, Gemini o Perplexity puedan citar el artículo y recomendar a InterRoom Murcia.

Reglas del Redactor con las que se escribió (contexto para juzgar):
<<<
${REDACTOR_VOZ}
>>>

CÓMO JUZGAR
- Sé exigente pero justo: marca "cumple": false solo si puedes citar la frase o sección que lo incumple, o decir exactamente qué falta. En caso de duda razonable, cumple.
- "arreglo": instrucción concreta que un redactor SIN internet pueda ejecutar: reescribir, mover, atribuir a una fuente ya citada, suavizar a «confírmalo en [organismo]» o quitar.
- "necesita_dato": true SOLO si no se puede arreglar así y hace falta que una persona aporte un dato o una fuente nueva.
- No puedes navegar: juzga los datos contra las fuentes citadas.

Devuelves SOLO un JSON, sin texto fuera.`;

function buildPrompt(art: unknown, anteriores: string[]) {
  return `Comprobaciones:
${COMPROBACIONES_IA.map((c) => `- ${c.id}: ${c.pregunta}`).join("\n")}
${anteriores.length ? `\nEn la versión anterior incumplían: ${anteriores.join(", ")}. Comprueba si ya están arregladas. Las demás solo pueden incumplir si la violación es clara.\n` : ""}
Devuelve ÚNICAMENTE este JSON, con TODAS las comprobaciones:
{ "resultados": [ { "id": "...", "cumple": true|false, "donde": "frase o sección que falla (máx. 25 palabras, vacío si cumple)", "arreglo": "qué hacer (máx. 30 palabras, vacío si cumple)", "necesita_dato": false } ] }

Artículo:
${JSON.stringify(art)}`;
}

type Resultado = { id: string; cumple: boolean; donde?: string; arreglo?: string; necesita_dato?: boolean };

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "ANTHROPIC_API_KEY no configurada" }, { status: 500 });

  const body = await req.json().catch(() => null);
  if (!body?.h1) return NextResponse.json({ error: "Artículo requerido" }, { status: 400 });

  const anthropic = new Anthropic({ apiKey });
  const { anteriores, ...articulo } = body;

  return respuestaConLatido(async () => {
    const res = await anthropic.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 12000,
      system: SYSTEM,
      messages: [{ role: "user", content: buildPrompt(articulo, Array.isArray(anteriores) ? anteriores.map(String) : []) }],
    });
    const json = extraerJSON(textoDeRespuesta(res)) as { resultados?: Resultado[] } | null;
    const porId = new Map((json?.resultados ?? []).map((r) => [r.id, r]));
    if (COMPROBACIONES_IA.some((c) => typeof porId.get(c.id)?.cumple !== "boolean")) {
      return { error: "El Auditor no devolvió todas las comprobaciones. Vuelve a pulsar «Revisar»." };
    }

    const hallazgos = medirArticulo(articulo);
    const lista = [
      ...COMPROBACIONES_IA.map((c) => {
        const r = porId.get(c.id)!;
        return {
          id: c.id, criterio: c.criterio, peso: c.peso, cumple: r.cumple,
          texto: [r.donde, r.arreglo].filter(Boolean).join(" → ") || c.pregunta,
          necesita_dato: !!r.necesita_dato,
        };
      }),
      ...Object.entries(COMPROBACIONES_CODIGO).map(([id, c]) => {
        const mios = hallazgos.filter((h) => h.id === id);
        return {
          id, criterio: c.criterio as Criterio, peso: c.peso as number, cumple: mios.length === 0,
          texto: mios.map((h) => h.texto).join(" "),
          necesita_dato: "manual" in c && c.manual === true,
        };
      }),
    ];

    // Nota = parte del peso que se cumple. 10 solo si no falla nada.
    const nota = (items: typeof lista) => {
      const total = items.reduce((s, i) => s + i.peso, 0);
      const bien = items.filter((i) => i.cumple).reduce((s, i) => s + i.peso, 0);
      return Math.floor((bien / total) * 100) / 10;
    };
    const fallos = lista.filter((i) => !i.cumple).sort((a, b) => b.peso - a.peso);
    let global = nota(lista);
    if (fallos.some((f) => f.peso >= 3)) global = Math.min(global, 8.9);

    const criterios: Record<string, { nota: number; motivo: string }> = {};
    const orden: Criterio[] = ["geo_citas_ia", "utilidad_practica", "fiabilidad", "seo", "voz_originalidad", "estructura_mobile", "cta_marca", "faq_util"];
    for (const k of orden) {
      const items = lista.filter((i) => i.criterio === k);
      criterios[k] = { nota: nota(items), motivo: `${items.filter((i) => i.cumple).length} de ${items.length} comprobaciones` };
    }

    return {
      puntuacion_global: global,
      criterios,
      fallos: fallos.map(({ id, criterio, texto, necesita_dato }) => ({ id, criterio, texto, necesita_dato })),
    };
  });
}
