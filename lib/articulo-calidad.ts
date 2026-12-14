// Medidas OBJETIVAS de un artículo (se calculan en código, no las opina la IA).
// Las usan el Auditor (revisar) y el Corrector (corregir) para no fiarse solo del modelo.
import { REDACTOR_TICS_IA } from "./redactor";

export type ArticuloMedible = {
  keyword?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  h1?: string | null;
  intro?: string | null;
  sections?: Array<{ h2?: string | null; content?: string | null; highlight?: string | null }> | null;
  cta?: string | null;
  faq?: Array<{ question?: string | null; answer?: string | null }> | null;
  fuentes?: Array<{ label?: string | null; url?: string | null }> | null;
};

export type Hallazgo = { grave: boolean; texto: string };

export const LIMITE_SECCION = 120;
export const LIMITE_SECCION_PRACTICA = 230;
const LIMITE_PARRAFO = 45; // ~3 líneas en 390 px
const LIMITE_FAQ = 60;
const LIMITE_INTRO = 150;

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const palabras = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export const esSeccionPractica = (h2: string) => /en la practica/.test(norm(h2));

// Frases/tics de IA y urgencia inventada que el Redactor ya prohíbe.
const TICS: Array<[RegExp, string]> = [
  [/\bno solo\b[^.]{0,80}\bsino (tambien|que)\b/, "«no solo… sino también»"],
  [/\ben definitiva\b/, "«en definitiva»"],
  [/\ben conclusion\b/, "«en conclusión»"],
  [/\bes importante destacar\b/, "«es importante destacar»"],
  [/\ben el panorama actual\b/, "«en el panorama actual»"],
  [/\bsumergete\b/, "«sumérgete»"],
  [/\bdesbloquea\b/, "«desbloquea»"],
  [/\bultimas plazas\b/, "«últimas plazas»"],
  [/\bno dejes pasar\b/, "«no dejes pasar»"],
  [/\bplazas limitadas\b/, "«plazas limitadas»"],
];

function textosDelArticulo(a: ArticuloMedible): string[] {
  const t: string[] = [];
  const push = (v?: string | null) => { if (v) t.push(v); };
  push(a.h1); push(a.intro); push(a.cta);
  for (const s of a.sections ?? []) { push(s.h2); push(s.content); push(s.highlight); }
  for (const f of a.faq ?? []) { push(f.question); push(f.answer); }
  return t;
}

export function medirArticulo(a: ArticuloMedible): Hallazgo[] {
  const h: Hallazgo[] = [];
  const g = (texto: string) => h.push({ grave: true, texto });
  const l = (texto: string) => h.push({ grave: false, texto });

  const kw = norm((a.keyword ?? "").trim());
  const mt = a.meta_title ?? "";
  const md = a.meta_description ?? "";
  const intro = a.intro ?? "";
  const secs = a.sections ?? [];
  const faq = a.faq ?? [];

  if (mt.length > 60) g(`Meta título de ${mt.length} caracteres (máximo 60).`);
  if (!mt) g("Falta el meta título.");
  if (md.length > 155) g(`Meta descripción de ${md.length} caracteres (máximo 155).`);
  if (!md) g("Falta la meta descripción.");

  if (kw) {
    if (!norm(a.h1 ?? "").includes(kw)) g(`La keyword «${a.keyword}» no está en el H1.`);
    if (!norm(mt).includes(kw)) g(`La keyword «${a.keyword}» no está en el meta título.`);
    if (!norm(md).includes(kw)) l(`La keyword «${a.keyword}» no está en la meta descripción.`);
    if (!norm(intro).includes(kw)) g(`La keyword «${a.keyword}» no está en la introducción.`);
    else if (!norm(intro.split(/\s+/).slice(0, 60).join(" ")).includes(kw)) {
      l("La keyword no aparece en las primeras 60 palabras de la intro (ahí debe responderse ya la pregunta).");
    }
  } else {
    l("El artículo no tiene keyword definida.");
  }

  const pi = palabras(intro);
  if (pi > LIMITE_INTRO) l(`Intro de ${pi} palabras (máximo ${LIMITE_INTRO}).`);

  if (secs.length !== 4) g(`${secs.length} secciones H2 (deben ser exactamente 4).`);
  if (faq.length !== 5) g(`${faq.length} preguntas de FAQ (deben ser exactamente 5).`);

  let hayPractica = false;
  secs.forEach((s, i) => {
    const n = i + 1;
    const h2 = s.h2 ?? "";
    const c = s.content ?? "";
    const practica = esSeccionPractica(h2);
    if (practica) hayPractica = true;
    if (!h2.includes("¿")) l(`El H2 de la sección ${n} no es una pregunta.`);
    const pw = palabras(c);
    const lim = practica ? LIMITE_SECCION_PRACTICA : LIMITE_SECCION;
    if (pw > lim) l(`Sección ${n} con ${pw} palabras (máximo ${lim}${practica ? ", sección «en la práctica»" : ""}).`);
    // Cada paso de una lista (1. / - ) cuenta como párrafo propio.
    const largos = c.split(/\n\s*\n|\n(?=\s*(?:\d+[.)]|[-•*])\s)/).filter((p) => palabras(p) > LIMITE_PARRAFO).length;
    if (largos > 0) l(`Sección ${n}: ${largos} párrafo(s) de más de ${LIMITE_PARRAFO} palabras (muro de texto en móvil).`);
  });
  if (!hayPractica) g("No hay ninguna sección «en la práctica» (pasos cerrados: dónde, papeles, coste, plazo, qué hacer si falla).");

  faq.forEach((f, i) => {
    const w = palabras(f.answer ?? "");
    if (w > LIMITE_FAQ) l(`Respuesta de FAQ ${i + 1} con ${w} palabras (máximo ${LIMITE_FAQ}).`);
    if (!(f.question ?? "").includes("?")) l(`La FAQ ${i + 1} no está redactada como pregunta.`);
  });

  const todo = textosDelArticulo(a).join("\n");
  const ntodo = norm(todo);

  const marca = (ntodo.match(/interroom murcia/g) ?? []).length;
  if (marca < 3) g(`«InterRoom Murcia» aparece ${marca} vez/veces (mínimo 3).`);

  const verificar = (todo.match(/\[verificar\]/gi) ?? []).length;
  if (verificar > 0) g(`Quedan ${verificar} marca(s) «[verificar]» sin resolver: son datos sin confirmar.`);

  if (/https?:\/\//i.test(todo)) l("Hay URLs escritas dentro del texto (el sitio enlaza solo; las fuentes van en «fuentes»).");

  const tics = TICS.filter(([re]) => re.test(ntodo)).map(([, nombre]) => nombre);
  if (tics.length) g(`Tics de IA o urgencia inventada: ${tics.join(", ")}.`);
  if ((todo.match(/!/g) ?? []).length > 0) l("Hay exclamaciones (el Redactor las prohíbe).");
  if ((todo.match(/—/g) ?? []).length >= 4) l("Muchas rayas largas (—): tic de IA.");

  const hayDatos = /\d+\s?(€|euros|dias|días|meses|%)/i.test(todo) || /\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/i.test(todo);
  const nf = (a.fuentes ?? []).filter((f) => f.url).length;
  if (hayDatos && nf === 0) g("Hay cifras o plazos concretos y ninguna fuente oficial citada.");
  if ((a.fuentes ?? []).some((f) => f.url && !/^https:\/\//i.test(f.url))) l("Alguna fuente no usa https.");

  // GEO: señales medibles de que una IA puede citar el texto y nombrar a la marca.
  const frases = norm([intro, ...secs.map((s) => s.content ?? ""), a.cta ?? "", ...faq.map((f) => f.answer ?? "")].join("\n"))
    .split(/(?<=[.?!])\s+|\n+/);
  const defineMarca = frases.some(
    (f) => f.includes("interroom murcia") && /habitacion|alquil/.test(f) && /ayuda|es una|gestiona|alquila|busca|encontrar/.test(f) && /estudiante|propietario/.test(f),
  );
  if (!defineMarca) g("GEO: ninguna frase explica por sí sola qué es InterRoom Murcia, para quién y qué hace; una IA no puede recomendarla.");

  secs.forEach((s, i) => {
    const primera = norm((s.content ?? "").trim());
    if (/^(esto|eso|ademas|por eso|por ello|asi que|como (hemos|vimos|deciamos)|en este caso|tambien)\b/.test(primera)) {
      l(`GEO: la sección ${i + 1} empieza apoyándose en lo anterior; su primera frase debe entenderse sola.`);
    }
  });

  const atribuciones = (ntodo.match(/\b(segun|de acuerdo con|indica|establece|recoge|senala|publica)\b/g) ?? []).length;
  if (nf > 0 && atribuciones < 2) l("GEO: casi ningún dato se atribuye dentro del texto («según el INE…»).");
  if (hayDatos && nf === 1) l("GEO: una sola fuente oficial para sostener las cifras.");
  if (!/\b20\d\d\b/.test(todo)) l("GEO: no se dice de qué año son los datos.");

  return h;
}

// Recuerda al modelo la lista de tics (misma que usa el Redactor) para que la corrija.
export const TICS_PARA_PROMPT = REDACTOR_TICS_IA;

// Sonnet 5.5 puede devolver primero un bloque "thinking": hay que buscar el de texto.
export function textoDeRespuesta(res: { content: Array<{ type: string; text?: string }> }): string {
  return res.content
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .join("\n");
}

// Extrae el primer objeto JSON equilibrado de un texto (tolera ``` y texto alrededor).
export function extraerJSON(texto: string): unknown | null {
  const ini = texto.indexOf("{");
  if (ini === -1) return null;
  let prof = 0;
  let enCadena = false;
  let escape = false;
  for (let i = ini; i < texto.length; i++) {
    const c = texto[i];
    if (enCadena) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') enCadena = false;
      continue;
    }
    if (c === '"') enCadena = true;
    else if (c === "{") prof++;
    else if (c === "}") {
      prof--;
      if (prof === 0) {
        try { return JSON.parse(texto.slice(ini, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}
