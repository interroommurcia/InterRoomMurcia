import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { REDACTOR_VOZ } from "../../../../../lib/redactor";
import { respuestaConLatido } from "../../../../../lib/respuesta-latido";
import {
  COMPROBACIONES_CODIGO,
  LIMITE_SECCION,
  LIMITE_SECCION_PRACTICA,
  extraerJSON,
  medirArticulo,
  textoDeRespuesta,
  type ArticuloMedible,
  type Hallazgo,
} from "../../../../../lib/articulo-calidad";

export const runtime = "edge";

// El Corrector escribe con la MISMA voz que el Redactor (lib/redactor.ts) y solo
// reescribe lo que falla: lo que ya está bien y verificado se conserva.
const SYSTEM = `Eres el Corrector de InterRoom Murcia. Recibes un artículo ya escrito y, si existe, la auditoría con sus fallos. Lo reescribes SOLO en lo que falla para que supere al Auditor, con esta voz y estas reglas:

<<<REGLAS DEL REDACTOR
${REDACTOR_VOZ}
REGLAS DEL REDACTOR>>>

REGLAS DE LA CORRECCIÓN (mandan sobre lo anterior si chocan)
- No cambias el tema ni la intención de búsqueda. La keyword indicada sigue en el H1, el meta título y la introducción (y, si cabe, en la meta descripción).
- No reescribas por reescribir: lo que ya cumple, se queda igual (palabra por palabra si es un dato).
- DATOS: todo dato concreto que ya está en el artículo (cifras, plazos, direcciones, nombres de trámite, requisitos) viene de fuentes oficiales y se CONSERVA tal cual. NUNCA añades un dato nuevo (precio, plazo, fecha, dirección, norma, URL): no tienes internet. Si el Auditor señala un dato dudoso o más fuerte que su fuente, lo suavizas («confírmalo en [organismo]») o lo quitas. No uses «[verificar]»: si dudas, «confírmalo en [organismo]».
- La sección «en la práctica» se conserva con sus pasos numerados y cerrados; puedes mejorarla (más claridad, un caso que falte) pero no quitar pasos reales. Puede llegar a ${LIMITE_SECCION_PRACTICA} palabras. Las demás secciones, máximo ${LIMITE_SECCION}.
- Atribuye un dato a un organismo («según…») solo si es de una fuente citada y el artículo ya los relaciona; si no, «confírmalo en [organismo]». Nunca atribuyas a una fuente algo que no sabes que dice.
- Para arreglar un fallo no vacíes el artículo: suaviza o reescribe antes que borrar pasos o datos útiles.
- Exactamente 4 secciones, en el MISMO orden y con el MISMO tema que las originales (las imágenes van ligadas a cada posición). Exactamente 5 preguntas de FAQ.
- Intro máximo 150 palabras; párrafos de máximo 3 líneas en móvil (unas 40 palabras); respuestas de FAQ máximo 60 palabras; meta título máximo 60 caracteres; meta descripción máximo 155.
- "InterRoom Murcia" al menos 3 veces, natural. Ni URLs en el texto ni emojis ni exclamaciones.

Devuelves SOLO el JSON pedido.`;

type Entrada = Record<string, unknown> & {
  keyword?: string;
  sections?: Array<{ h2?: string; content?: string; highlight?: string | null }>;
  fuentes?: Array<{ label?: string; url?: string }>;
  revision?: unknown;
};

// Los fallos del Auditor, como lista de tareas obligatorias.
function fallosDe(revision: unknown): string {
  const fallos = (revision as { fallos?: Array<{ id: string; texto: string; necesita_dato?: boolean }> } | undefined)?.fallos;
  const mios = (fallos ?? []).filter((f) => !f.necesita_dato);
  if (!mios.length) return "";
  return `El Auditor ha marcado estos fallos. Arregla TODOS, uno por uno, sin estropear lo que ya cumple:\n${mios.map((f, i) => `${i + 1}. [${f.id}] ${f.texto}`).join("\n")}\n\n`;
}

function buildPrompt(art: Entrada, extra: string) {
  return `Corrige el siguiente artículo. Keyword principal: "${art.keyword ?? ""}".

${fallosDe(art.revision)}${extra}Fuentes oficiales ya citadas (respaldan los datos del texto; no las toques):
${JSON.stringify((art.fuentes ?? []).map((f) => ({ label: f.label, url: f.url })))}

Artículo actual (JSON):
${JSON.stringify({
    meta_title: art.meta_title,
    meta_description: art.meta_description,
    h1: art.h1,
    intro: art.intro,
    sections: art.sections?.map((s) => ({ h2: s.h2, content: s.content, highlight: s.highlight })),
    cta: art.cta,
    faq: art.faq,
  })}

Devuelve ÚNICAMENTE un objeto JSON con esta forma exacta:
{
  "meta_title": "...",
  "meta_description": "...",
  "h1": "...",
  "intro": "...",
  "sections": [ { "h2": "pregunta", "content": "párrafos cortos separados por doble salto de línea", "highlight": "dato clave o null" } ],
  "cta": "...",
  "faq": [ { "question": "...", "answer": "..." } ]
}
NO incluyas slug, keyword, fuentes ni imágenes: se conservan.`;
}

async function llamar(anthropic: Anthropic, art: Entrada, extra: string) {
  const res = await anthropic.messages.create({
    model: "claude-sonnet-5-5",
    // El razonamiento del modelo también cuenta aquí: con poco margen corta el JSON.
    max_tokens: 20000,
    system: SYSTEM,
    messages: [{ role: "user", content: buildPrompt(art, extra) }],
  });
  const json = extraerJSON(textoDeRespuesta(res)) as Record<string, unknown> | null;
  if (!json) console.warn("[articulos/corregir] sin JSON válido", res.stop_reason, res.usage.output_tokens);
  return json;
}

const arreglable = (h: Hallazgo) => !("manual" in COMPROBACIONES_CODIGO[h.id]);

function aMedible(art: Entrada, json: Record<string, unknown>): ArticuloMedible {
  return { ...(json as ArticuloMedible), keyword: art.keyword ?? null, fuentes: art.fuentes ?? [] };
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "ANTHROPIC_API_KEY no configurada" }, { status: 500 });

  const body = (await req.json().catch(() => null)) as Entrada | null;
  if (!body?.h1) return NextResponse.json({ error: "Artículo requerido" }, { status: 400 });

  const anthropic = new Anthropic({ apiKey });
  const originales = body.sections?.length ?? 0;

  return respuestaConLatido(async () => {
    const t0 = Date.now();
    let json = await llamar(anthropic, body, "");
    // A veces el modelo rompe el JSON (una comilla sin escapar): se pide otra vez.
    if (!json) json = await llamar(anthropic, body, "");
    if (!json) return { error: "El Corrector no devolvió un artículo legible dos veces seguidas. Vuelve a pulsar «Corregir»." };

    let pendientes = medirArticulo(aMedible(body, json)).filter(arreglable);

    // Un único reintento con los fallos medidos, solo si queda tiempo.
    if (pendientes.length > 0 && Date.now() - t0 < 60000) {
      const extra = `Tu versión anterior todavía incumple esto (medido en código). Arréglalo sin tocar lo demás:\n${pendientes.map((h) => `- ${h.texto}`).join("\n")}\n\nVersión anterior que debes corregir:\n${JSON.stringify(json)}\n\n`;
      const segundo = await llamar(anthropic, body, extra);
      if (segundo) {
        const p2 = medirArticulo(aMedible(body, segundo)).filter(arreglable);
        if (p2.length <= pendientes.length) {
          json = segundo;
          pendientes = p2;
        }
      }
    }

    const secs = Array.isArray(json.sections) ? (json.sections as unknown[]) : [];
    if (secs.length !== originales) {
      return { error: `El Corrector devolvió ${secs.length} secciones y el artículo tiene ${originales}; no se aplica para no desordenar las imágenes. Vuelve a pulsar «Corregir».` };
    }

    const restantes = medirArticulo(aMedible(body, json)).map((h) => h.texto);
    return ({ ...json, pendientes: restantes });
  });
}
