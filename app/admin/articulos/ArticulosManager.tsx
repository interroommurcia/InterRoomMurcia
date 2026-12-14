"use client";

import { useCallback, useEffect, useState } from "react";
import { ArticleEditor, type EditableArticle } from "./ArticleEditor";
import BancoFotos from "./BancoFotos";
import { ArticlePreview } from "./ArticlePreview";
import { GenerarTikTok, type TikTokArticle } from "./GenerarTikTok";
import ArticleRail from "../../../components/ArticleRail";
import RecursosAfiliados from "../../../components/RecursosAfiliados";
import { recursosParaArticulo, RECURSOS } from "../../../lib/afiliados";
import { SITE_URL } from "../../../lib/site";

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");

type Section = { h2: string; content: string; highlight: string | null; imagePrompt?: string; image?: string };
type FAQ = { question: string; answer: string };
type Fuente = { label: string; url: string };

type DraftArticle = {
  slug: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  intro: string;
  sections: Section[];
  cta: string;
  faq: FAQ[];
  fuentes?: Fuente[];
  heroImage?: string;
  heroImageThumb?: string;
  heroImagePrompt?: string;
};

type SavedArticle = {
  id: string;
  slug: string;
  meta_title: string;
  h1: string;
  keyword: string | null;
  estado: "borrador" | "publicado";
  created_at: string;
  hero_image_thumb: string | null;
  views: number | null;
  cta_clicks: number | null;
  mostrar_en_listado: boolean;
  template: "clasico" | "minimalista" | "revista" | "con-anuncios";
  origen_generacion?: "unitario" | "masa" | null;
};

async function generateArticleFromKeyword(keyword: string, tone: string, material: string | null): Promise<DraftArticle> {
  const res = await fetch("/api/admin/articulos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keyword, tone, material }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: "Error generando artículo" }));
    throw new Error(data.error || "Error generando artículo");
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  raw += decoder.decode();

  const apiErrorMatch = raw.match(/"__api_error"\s*:\s*"([^"]*)"/);
  if (apiErrorMatch) throw new Error(`Error de la API: ${apiErrorMatch[1]}`);

  const jsonMatch = raw.match(/```json\s*([\s\S]*?)\s*```/) || raw.match(/```\s*([\s\S]*?)\s*```/);
  try {
    return JSON.parse(jsonMatch ? jsonMatch[1] : raw);
  } catch {
    const objMatch = raw.match(/\{[\s\S]*\}/);
    if (!objMatch) throw new Error("Respuesta vacía del modelo");
    try {
      return JSON.parse(objMatch[0]);
    } catch {
      throw new Error("Error parseando respuesta del modelo");
    }
  }
}

async function saveAndPublish(
  article: DraftArticle,
  keyword: string,
  mostrarEnListado: boolean,
  template: "clasico" | "minimalista" | "revista" | "con-anuncios",
  origen: "unitario" | "masa" = "unitario",
  publish = true
): Promise<string> {
  const res = await fetch("/api/admin/articulos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: article.slug,
      meta_title: article.metaTitle,
      meta_description: article.metaDescription,
      h1: article.h1,
      intro: article.intro,
      sections: article.sections,
      cta: article.cta,
      faq: article.faq,
      fuentes: article.fuentes ?? [],
      hero_image: article.heroImage ?? null,
      hero_image_thumb: article.heroImageThumb ?? null,
      keyword,
      mostrar_en_listado: mostrarEnListado,
      template,
      origen_generacion: origen,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Error guardando artículo");

  if (publish) {
    const pub = await fetch("/api/admin/articulos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: data.id, estado: "publicado" }),
    });
    if (!pub.ok) throw new Error("Guardado pero no se pudo publicar");
  }

  return data.id as string;
}

type BulkItem = {
  keyword: string;
  status: "pendiente" | "generando" | "hecho" | "error";
  message?: string;
  draft?: DraftArticle;
  id?: string;
  publicado?: boolean;
};

type Bucket = { key: string; label: string; count: number; pct: number };
type ArticleStats = {
  total: number;
  unique: number;
  returning: number;
  newVisitors: number;
  bots: number;
  sources: Bucket[];
  aiTraffic?: { total: number; pct: number; byEngine: Bucket[] };
  devices: Bucket[];
  countries: Bucket[];
  cities: Bucket[];
  referrers: Bucket[];
  utmCampaigns: Bucket[];
  utmSources: Bucket[];
  dailyViews: { date: string; views: number }[];
  linkClicks?: Bucket[];
  linkClicksTotal?: number;
};

type GroupResumen = { articulos: number; views: number; ctaClicks: number; ctr: number; viewsMedia: number };
type GroupStats = {
  masa: GroupResumen;
  unitario: GroupResumen;
  ranking: { slug: string; h1: string; keyword: string | null; views: number; ctaClicks: number; ctr: number }[];
  temas: Bucket[];
  linkClicks: Bucket[];
  linkClicksTotal: number;
};

export default function ArticulosManager() {
  const [keyword, setKeyword] = useState("");
  const [tone, setTone] = useState<"cercano" | "profesional">("cercano");
  const [material, setMaterial] = useState("");
  const [pasteJson, setPasteJson] = useState("");
  const [template, setTemplate] = useState<"clasico" | "minimalista" | "revista" | "con-anuncios">("clasico");
  const [loading, setLoading] = useState(false);
  const [loadingImages, setLoadingImages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [article, setArticle] = useState<DraftArticle | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [savedEstado, setSavedEstado] = useState<"borrador" | "publicado" | null>(null);
  const [savedArticles, setSavedArticles] = useState<SavedArticle[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [expandedStats, setExpandedStats] = useState<string | null>(null);
  const [statsData, setStatsData] = useState<Record<string, ArticleStats>>({});
  const [listTab, setListTab] = useState<"publicados" | "borradores">("publicados");
  const [origenFiltro, setOrigenFiltro] = useState<"todos" | "unitario" | "masa">("todos");
  const [editingArticle, setEditingArticle] = useState<EditableArticle | null>(null);
  const [tiktokArticle, setTiktokArticle] = useState<TikTokArticle | null>(null);
  const [bulkKeywords, setBulkKeywords] = useState("");
  const [bulkTone, setBulkTone] = useState<"cercano" | "profesional">("cercano");
  const [bulkTemplate, setBulkTemplate] = useState<"clasico" | "minimalista" | "revista" | "con-anuncios">("clasico");
  const [bulkItems, setBulkItems] = useState<BulkItem[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkAutoPublish, setBulkAutoPublish] = useState(false);
  const [previewDraft, setPreviewDraft] = useState<{ draft: DraftArticle; template: string } | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  const [grupoStats, setGrupoStats] = useState<GroupStats | null>(null);
  const [grupoOpen, setGrupoOpen] = useState(false);
  const [loadingGrupo, setLoadingGrupo] = useState(false);

  async function toggleGrupoStats() {
    if (grupoOpen) {
      setGrupoOpen(false);
      return;
    }
    setGrupoOpen(true);
    setLoadingGrupo(true);
    const res = await fetch("/api/admin/articulos/stats-grupo");
    if (res.ok) setGrupoStats(await res.json());
    setLoadingGrupo(false);
  }

  async function runBulkGenerate() {
    const keywords = bulkKeywords
      .split("\n")
      .map((k) => k.trim())
      .filter(Boolean);
    if (keywords.length === 0) return;

    setBulkRunning(true);
    const items: BulkItem[] = keywords.map((k) => ({ keyword: k, status: "pendiente" }));
    setBulkItems(items);

    for (let i = 0; i < keywords.length; i++) {
      setBulkItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, status: "generando" } : it)));
      try {
        const draft = await generateArticleFromKeyword(keywords[i], bulkTone, null);
        const id = await saveAndPublish(draft, keywords[i], false, bulkTemplate, "masa", bulkAutoPublish);
        setBulkItems((prev) =>
          prev.map((it, idx) => (idx === i ? { ...it, status: "hecho", draft, id, publicado: bulkAutoPublish } : it))
        );
      } catch (e: unknown) {
        setBulkItems((prev) =>
          prev.map((it, idx) => (idx === i ? { ...it, status: "error", message: e instanceof Error ? e.message : "Error" } : it))
        );
      }
    }

    setBulkRunning(false);
    await loadList();
    // Si el panel de grupo está abierto, refréscalo con la nueva tanda.
    if (grupoOpen) {
      const res = await fetch("/api/admin/articulos/stats-grupo");
      if (res.ok) setGrupoStats(await res.json());
    }
  }

  async function publishBulkItem(i: number) {
    const item = bulkItems[i];
    if (!item?.id || item.publicado) return;
    setPublishingId(item.id);
    const res = await fetch("/api/admin/articulos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, estado: "publicado" }),
    });
    if (res.ok) {
      setBulkItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, publicado: true } : it)));
      await loadList();
    }
    setPublishingId(null);
  }

  async function publishAllBulk() {
    for (let i = 0; i < bulkItems.length; i++) {
      if (bulkItems[i].status === "hecho" && bulkItems[i].id && !bulkItems[i].publicado) {
        await publishBulkItem(i);
      }
    }
  }

  async function openEditor(id: string) {
    const res = await fetch(`/api/admin/articulos?id=${id}`);
    if (!res.ok) return;
    const data = await res.json();
    setEditingArticle({
      id: data.id,
      slug: data.slug,
      meta_title: data.meta_title,
      meta_description: data.meta_description,
      h1: data.h1,
      intro: data.intro,
      sections: data.sections ?? [],
      cta: data.cta,
      faq: data.faq ?? [],
      fuentes: data.fuentes ?? [],
      keyword: data.keyword ?? null,
      hero_image: data.hero_image ?? null,
      mostrar_en_listado: data.mostrar_en_listado ?? true,
      template: data.template ?? "clasico",
    });
  }

  async function openTikTok(id: string) {
    const res = await fetch(`/api/admin/articulos?id=${id}`);
    if (!res.ok) return;
    const data = await res.json();
    setTiktokArticle({
      slug: data.slug,
      h1: data.h1,
      intro: data.intro ?? "",
      keyword: data.keyword ?? null,
      hero_image: data.hero_image ?? null,
      sections: (data.sections ?? []).map((s: { h2: string; content?: string; highlight?: string | null; image?: string | null }) => ({
        h2: s.h2,
        content: s.content ?? "",
        highlight: s.highlight ?? null,
        image: s.image ?? null,
      })),
      faq: data.faq ?? [],
      cta: data.cta ?? "",
      fuentes: data.fuentes ?? [],
    });
  }

  const loadList = useCallback(async () => {
    setLoadingList(true);
    const res = await fetch("/api/admin/articulos");
    if (res.ok) setSavedArticles(await res.json());
    setLoadingList(false);
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  function loadFromText(raw: string) {
    setError("");
    let parsed: Partial<DraftArticle> & { keyword?: string };
    try {
      parsed = JSON.parse(raw);
    } catch {
      setError("No se pudo leer el JSON. Revisa que esté completo.");
      return;
    }
    if (!parsed || !parsed.h1 || !Array.isArray(parsed.sections)) {
      setError("El JSON no parece un artículo (faltan 'h1' o 'sections').");
      return;
    }
    setArticle({
      slug: parsed.slug ?? "",
      metaTitle: parsed.metaTitle ?? "",
      metaDescription: parsed.metaDescription ?? "",
      h1: parsed.h1,
      intro: parsed.intro ?? "",
      sections: parsed.sections ?? [],
      cta: parsed.cta ?? "",
      faq: parsed.faq ?? [],
      fuentes: parsed.fuentes ?? [],
      heroImage: parsed.heroImage,
      heroImageThumb: parsed.heroImageThumb,
      heroImagePrompt: parsed.heroImagePrompt,
    });
    if (parsed.keyword) setKeyword(parsed.keyword);
    setSavedId(null);
    setSavedEstado(null);
  }

  function loadFromPaste() {
    loadFromText(pasteJson);
  }

  async function handleUploadJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite volver a subir el mismo archivo
    if (!file) return;
    try {
      const text = await file.text();
      setPasteJson(text);
      loadFromText(text);
    } catch {
      setError("No se pudo leer el archivo.");
    }
  }

  async function generate() {
    if (!keyword.trim()) {
      setError("Introduce la keyword principal");
      return;
    }
    setError("");
    setLoading(true);
    setArticle(null);
    setSavedId(null);
    setSavedEstado(null);
    try {
      const data = await generateArticleFromKeyword(keyword.trim(), tone, material.trim() || null);
      setArticle(data);
    } catch (e: unknown) {
      setError("Error: " + (e instanceof Error ? e.message : "desconocido"));
    } finally {
      setLoading(false);
    }
  }

  async function generateImages() {
    if (!article?.heroImagePrompt) return;
    setLoadingImages(true);
    setError("");
    try {
      const sectionPrompts = article.sections.slice(0, 4).map((s) => s.imagePrompt || null);
      const res = await fetch("/api/admin/articulos/generate-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: article.slug, heroImagePrompt: article.heroImagePrompt, sectionPrompts }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: "Error desconocido" }));
        setError("Error generando imágenes: " + (errData.error || res.statusText));
        return;
      }
      const { images, errors: imgErrors, fallbacks } = await res.json();
      const generated = Object.values(images).filter(Boolean).length;
      if (generated === 0) {
        setError("No se pudieron generar las imágenes. " + (imgErrors?.join("; ") || "Revisa la GEMINI_API_KEY en Vercel."));
        return;
      }
      setArticle((prev) => {
        if (!prev) return prev;
        const updated = { ...prev };
        if (images.hero) {
          updated.heroImage = images.hero;
          updated.heroImageThumb = images.heroThumb || images.hero;
        }
        updated.sections = prev.sections.map((s, i) => (images[`s${i}`] ? { ...s, image: images[`s${i}`] } : s));
        return updated;
      });
      if (fallbacks?.length) {
        setError(`Aviso: ${fallbacks.length} imagen(es) (${fallbacks.join(", ")}) salieron de Pollinations porque el proveedor principal falló; el estilo puede no coincidir. Revísalas o vuelve a generar.`);
      } else if (imgErrors?.length) {
        setError("Algunas imágenes no se generaron: " + imgErrors.join("; "));
      }
    } catch (e: unknown) {
      setError("Error generando imágenes: " + (e instanceof Error ? e.message : "desconocido"));
    } finally {
      setLoadingImages(false);
    }
  }

  async function saveArticle(publish: boolean) {
    if (!article) return;
    setSaving(true);
    const res = await fetch("/api/admin/articulos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: article.slug,
        meta_title: article.metaTitle,
        meta_description: article.metaDescription,
        h1: article.h1,
        intro: article.intro,
        sections: article.sections,
        cta: article.cta,
        faq: article.faq,
        fuentes: article.fuentes ?? [],
        hero_image: article.heroImage ?? null,
        hero_image_thumb: article.heroImageThumb ?? null,
        keyword: keyword.trim(),
        template,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setSavedId(data.id);
      setSavedEstado("borrador");
      if (publish) await toggleEstado(data.id, "publicado");
      else await loadList();
    }
    setSaving(false);
  }

  async function toggleEstado(id: string, estado: "borrador" | "publicado") {
    const res = await fetch("/api/admin/articulos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, estado }),
    });
    if (res.ok) {
      setSavedEstado(estado);
      await loadList();
    }
  }

  async function deleteArticle(id: string) {
    if (!confirm("¿Eliminar este artículo?")) return;
    await fetch("/api/admin/articulos", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    await loadList();
    if (savedId === id) {
      setSavedId(null);
      setSavedEstado(null);
    }
  }

  async function toggleStats(slug: string) {
    if (expandedStats === slug) {
      setExpandedStats(null);
      return;
    }
    setExpandedStats(slug);
    if (statsData[slug]) return;
    const res = await fetch(`/api/admin/articulos/stats?slug=${slug}`);
    if (res.ok) {
      const d = await res.json();
      setStatsData((prev) => ({ ...prev, [slug]: d }));
    }
  }

  const borradores = savedArticles.filter((a) => a.estado === "borrador");
  const publicados = savedArticles.filter((a) => a.estado === "publicado");
  const publicadosFiltrados = publicados.filter((a) =>
    origenFiltro === "todos"
      ? true
      : origenFiltro === "masa"
        ? a.origen_generacion === "masa"
        : a.origen_generacion !== "masa"
  );

  return (
    <div className="articulos-manager">
      {editingArticle && (
        <ArticleEditor
          article={editingArticle}
          onClose={() => setEditingArticle(null)}
          onSaved={() => loadList()}
        />
      )}
      {tiktokArticle && (
        <GenerarTikTok article={tiktokArticle} onClose={() => setTiktokArticle(null)} />
      )}
      <BancoFotos />
      <div className="articulos-generator">
        <div className="piso-form">
          <label>
            Keyword principal *
            <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="ej: habitaciones cerca de la UCAM" />
          </label>
          <div className="lead-form-row">
            <label>
              Tono
              <select value={tone} onChange={(e) => setTone(e.target.value as "cercano" | "profesional")}>
                <option value="cercano">Cercano</option>
                <option value="profesional">Profesional</option>
              </select>
            </label>
            <label>
              Plantilla
              <select value={template} onChange={(e) => setTemplate(e.target.value as typeof template)}>
                <option value="clasico">Clásico</option>
                <option value="minimalista">Minimalista</option>
                <option value="revista">Revista</option>
                <option value="con-anuncios">Con anuncios (raíl lateral)</option>
              </select>
            </label>
          </div>
          <label>
            Material de referencia (opcional)
            <textarea rows={4} value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="Pega texto, datos o notas..." />
          </label>
          {error && <p className="lead-form-error">{error}</p>}
          <div className="lead-form-actions">
            <button type="button" className="btn-primary" onClick={generate} disabled={loading}>
              {loading ? "Generando..." : "Generar artículo"}
            </button>
          </div>
        </div>

        <div className="piso-form">
          <label>
            …o pega el JSON de un artículo, o sube un archivo .json
            <textarea
              rows={4}
              value={pasteJson}
              onChange={(e) => setPasteJson(e.target.value)}
              placeholder={'{"slug":"...","h1":"...","intro":"...","sections":[...],"faq":[...]}'}
            />
          </label>
          <div className="lead-form-actions">
            <label className="btn-ghost" style={{ cursor: "pointer" }}>
              Subir .json
              <input type="file" accept=".json,application/json" onChange={handleUploadJson} style={{ display: "none" }} />
            </label>
            <button type="button" className="btn-ghost" onClick={loadFromPaste} disabled={!pasteJson.trim()}>
              Cargar y previsualizar
            </button>
          </div>
        </div>

        {article && (
          <>
          <div className="articulos-meta-card">
            <div className="articulos-meta-label">Meta título ({article.metaTitle.length}/60)</div>
            <div className="articulos-meta-value">{article.metaTitle}</div>
            <div className="articulos-meta-label">Meta descripción ({article.metaDescription.length}/155)</div>
            <div className="articulos-meta-value">{article.metaDescription}</div>
            <div className="articulos-meta-label">URL</div>
            <div className="articulos-meta-value mono">{SITE_HOST}/blog/{article.slug}</div>

            {savedId && savedEstado && (
              <div className={`articulos-status ${savedEstado}`}>
                {savedEstado === "publicado" ? "● Publicado" : "○ Borrador"}
                {savedEstado === "publicado" && (
                  <a href={`/blog/${article.slug}`} target="_blank" rel="noopener">
                    Ver en web -&gt;
                  </a>
                )}
              </div>
            )}

            <div className="lead-form-actions">
              {article.heroImagePrompt && !article.heroImage && (
                <button type="button" className="btn-ghost" onClick={generateImages} disabled={loadingImages}>
                  {loadingImages ? "Generando imágenes..." : "Generar imágenes IA"}
                </button>
              )}
            </div>
            <div className="lead-form-actions">
              {!savedId ? (
                <>
                  <button type="button" className="btn-ghost" onClick={() => saveArticle(false)} disabled={saving}>
                    {saving ? "..." : "Guardar borrador"}
                  </button>
                  <button type="button" className="btn-primary" onClick={() => saveArticle(true)} disabled={saving}>
                    {saving ? "..." : "Publicar"}
                  </button>
                </>
              ) : savedEstado === "borrador" ? (
                <button type="button" className="btn-primary" onClick={() => toggleEstado(savedId, "publicado")}>
                  Publicar en {SITE_HOST}/blog
                </button>
              ) : (
                <button type="button" className="btn-ghost" onClick={() => toggleEstado(savedId, "borrador")}>
                  Despublicar
                </button>
              )}
            </div>
          </div>
          <ArticlePreview
            data={{
              h1: article.h1,
              intro: article.intro,
              keyword: keyword || null,
              heroImage: article.heroImage ?? null,
              sections: article.sections,
              cta: article.cta,
              faq: article.faq,
              fuentes: article.fuentes ?? [],
            }}
            template={template}
            onTemplateChange={setTemplate}
          />
          </>
        )}
      </div>

      <div className="articulos-bulk">
        <div className="section-head">
          <h2>Generación masiva</h2>
          <p>Una keyword por línea. Se generan, publican y quedan ocultos del listado del blog (indexables, solo por URL directa).</p>
        </div>
        <div className="piso-form">
          <label>
            Keywords (una por línea)
            <textarea
              rows={6}
              value={bulkKeywords}
              onChange={(e) => setBulkKeywords(e.target.value)}
              placeholder={"habitaciones baratas cerca de la UMU\npisos compartidos en Espinardo\nalquiler estudiantes Cartagena centro"}
              disabled={bulkRunning}
            />
          </label>
          <div className="lead-form-row">
            <label>
              Tono
              <select value={bulkTone} onChange={(e) => setBulkTone(e.target.value as "cercano" | "profesional")} disabled={bulkRunning}>
                <option value="cercano">Cercano</option>
                <option value="profesional">Profesional</option>
              </select>
            </label>
            <label>
              Plantilla
              <select value={bulkTemplate} onChange={(e) => setBulkTemplate(e.target.value as typeof bulkTemplate)} disabled={bulkRunning}>
                <option value="clasico">Clásico</option>
                <option value="minimalista">Minimalista</option>
                <option value="revista">Revista</option>
                <option value="con-anuncios">Con anuncios (raíl lateral)</option>
              </select>
            </label>
          </div>
          <label className="articulos-bulk-check">
            <input
              type="checkbox"
              checked={bulkAutoPublish}
              onChange={(e) => setBulkAutoPublish(e.target.checked)}
              disabled={bulkRunning}
            />
            Publicar automáticamente al generar (si no, se quedan en borrador para revisarlos)
          </label>
          <div className="lead-form-actions">
            <button type="button" className="btn-primary" onClick={runBulkGenerate} disabled={bulkRunning || !bulkKeywords.trim()}>
              {bulkRunning ? "Generando en lote…" : "Generar en lote"}
            </button>
          </div>
        </div>

        {bulkItems.length > 0 && (
          <div className="articulos-bulk-progress">
            {bulkItems.some((it) => it.status === "hecho" && it.id && !it.publicado) && (
              <div className="articulos-bulk-toolbar">
                <span>Revisa los borradores y publícalos cuando quieras.</span>
                <button type="button" className="btn-ghost" onClick={publishAllBulk} disabled={!!publishingId}>
                  Publicar todos
                </button>
              </div>
            )}
            {bulkItems.map((it, i) => (
              <div key={i} className="articulos-bulk-row">
                <span className={`articulos-bulk-status ${it.status}`}>
                  {it.status === "pendiente" && "○"}
                  {it.status === "generando" && "⏳"}
                  {it.status === "hecho" && "✓"}
                  {it.status === "error" && "✕"}
                </span>
                <span className="articulos-bulk-keyword">{it.keyword}</span>
                {it.message && <span className="articulos-bulk-message">{it.message}</span>}
                {it.status === "hecho" && it.draft && (
                  <span className="articulos-bulk-actions">
                    <button
                      type="button"
                      className="btn-ghost btn-mini"
                      onClick={() => setPreviewDraft({ draft: it.draft!, template: bulkTemplate })}
                    >
                      Leer
                    </button>
                    {it.publicado ? (
                      <span className="articulos-bulk-pub">Publicado ✓</span>
                    ) : (
                      <button
                        type="button"
                        className="btn-mini btn-primary"
                        onClick={() => publishBulkItem(i)}
                        disabled={publishingId === it.id}
                      >
                        {publishingId === it.id ? "…" : "Publicar"}
                      </button>
                    )}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="articulos-grupo">
          <button type="button" className="btn-ghost" onClick={toggleGrupoStats}>
            {grupoOpen ? "Ocultar rendimiento del grupo" : "📊 Rendimiento: masa vs unitario"}
          </button>
          {grupoOpen && (
            loadingGrupo || !grupoStats ? (
              <div className="articulos-stats-box">Cargando…</div>
            ) : (
              <GrupoStatsPanel stats={grupoStats} />
            )
          )}
        </div>
      </div>

      {loading && <div className="admin-empty">Claude está redactando el artículo... suele tardar 20-40s.</div>}

      {article && <DraftPreview draft={article} template={template} />}

      {previewDraft && (
        <div className="articulos-preview-modal" onClick={() => setPreviewDraft(null)}>
          <div className="articulos-preview-modal-inner" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="articulos-preview-close" onClick={() => setPreviewDraft(null)}>
              Cerrar ✕
            </button>
            <DraftPreview draft={previewDraft.draft} template={previewDraft.template} />
          </div>
        </div>
      )}

      <div className="articulos-list-section">
        <div className="articulos-tabs">
          <button
            type="button"
            className={`articulos-tab ${listTab === "publicados" ? "activa" : ""}`}
            onClick={() => setListTab("publicados")}
          >
            Publicados ({publicados.length})
          </button>
          <button
            type="button"
            className={`articulos-tab ${listTab === "borradores" ? "activa" : ""}`}
            onClick={() => setListTab("borradores")}
          >
            Borradores ({borradores.length})
          </button>
        </div>

        {listTab === "publicados" && (
          <>
            <div className="articulos-filtro">
              {(["todos", "unitario", "masa"] as const).map((o) => (
                <button
                  type="button"
                  key={o}
                  className={`articulos-filtro-btn ${origenFiltro === o ? "activa" : ""}`}
                  onClick={() => setOrigenFiltro(o)}
                >
                  {o === "todos" ? "Todos" : o === "unitario" ? "Unitario" : "Masa"}
                </button>
              ))}
            </div>
            {loadingList ? (
              <p className="admin-empty">Cargando...</p>
            ) : publicadosFiltrados.length === 0 ? (
              <p className="admin-empty">No hay artículos publicados{origenFiltro !== "todos" ? ` (${origenFiltro})` : ""}.</p>
            ) : (
              publicadosFiltrados.map((a) => (
                <ArticleRow
                  key={a.id}
                  art={a}
                  expanded={expandedStats === a.slug}
                  stats={statsData[a.slug]}
                  onToggleStats={() => toggleStats(a.slug)}
                  onToggleEstado={() => toggleEstado(a.id, "borrador")}
                  onDelete={() => deleteArticle(a.id)}
                  onEdit={() => openEditor(a.id)}
                  onTikTok={() => openTikTok(a.id)}
                />
              ))
            )}
          </>
        )}

        {listTab === "borradores" && (
          loadingList ? (
            <p className="admin-empty">Cargando...</p>
          ) : borradores.length === 0 ? (
            <p className="admin-empty">No hay borradores.</p>
          ) : (
            borradores.map((a) => (
              <ArticleRow
                key={a.id}
                art={a}
                expanded={expandedStats === a.slug}
                stats={statsData[a.slug]}
                onToggleStats={() => toggleStats(a.slug)}
                onToggleEstado={() => toggleEstado(a.id, "publicado")}
                onDelete={() => deleteArticle(a.id)}
                onEdit={() => openEditor(a.id)}
                onTikTok={() => openTikTok(a.id)}
              />
            ))
          )
        )}
      </div>
    </div>
  );
}

// Vista previa fiel de un borrador: muestra el artículo y, si la plantilla es
// "con-anuncios", lo envuelve con el raíl lateral (en demo) y el bloque de
// recursos recomendados para ver exactamente cómo quedará antes de publicar.
function DraftPreview({ draft, template }: { draft: DraftArticle; template: string }) {
  const conAnuncios = template === "con-anuncios";
  const texto = `${draft.h1} ${draft.intro}`;
  const demoRecursos = RECURSOS.filter((r) => r.tipo === "afiliado" && !r.temas).slice(0, 4);

  const cuerpo = (
    <>
      <div className="article-meta">Vista previa{conAnuncios ? " · con anuncios" : ""}</div>
      <h1>{draft.h1}</h1>
      <p className="article-intro">{draft.intro}</p>
      {draft.heroImage && (
        <div className="article-hero">
          <img src={draft.heroImage} alt={draft.h1} />
        </div>
      )}
      {draft.sections.map((s, i) => (
        <div className="article-section" key={i}>
          <h2>{s.h2}</h2>
          {s.image && <img className="article-section-img" src={s.image} alt={s.h2} />}
          {s.highlight && <blockquote className="article-highlight">{s.highlight}</blockquote>}
          {s.content.split("\n\n").map((p, j) => (
            <p key={j}>{p}</p>
          ))}
        </div>
      ))}
      {draft.cta && (
        <div className="article-cta">
          <p>{draft.cta}</p>
        </div>
      )}
      {draft.faq.length > 0 && (
        <div className="article-faq">
          <h2>Preguntas frecuentes</h2>
          {draft.faq.map((f, i) => (
            <div className="article-faq-item" key={i}>
              <h3>{f.question}</h3>
              <p>{f.answer}</p>
            </div>
          ))}
        </div>
      )}
      <RecursosAfiliados recursos={conAnuncios ? demoRecursos : recursosParaArticulo(texto, 4)} />
    </>
  );

  if (conAnuncios) {
    return (
      <div className="articulos-preview">
        <div className="article-layout">
          <div className="article-wrap">{cuerpo}</div>
          <div className="articulos-preview-rail">
            <div className="articulos-preview-rail-label">📢 Aquí van los anuncios (raíl lateral)</div>
            <ArticleRail texto={texto} demo />
          </div>
        </div>
      </div>
    );
  }

  return <div className="articulos-preview">{cuerpo}</div>;
}

function ArticleRow({
  art,
  expanded,
  stats,
  onToggleStats,
  onToggleEstado,
  onDelete,
  onEdit,
  onTikTok,
}: {
  art: SavedArticle;
  expanded: boolean;
  stats?: ArticleStats;
  onToggleStats: () => void;
  onToggleEstado: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onTikTok: () => void;
}) {
  return (
    <div className="pisos-list-item">
      <div className="pisos-list-thumb" style={art.hero_image_thumb ? { backgroundImage: `url(${art.hero_image_thumb})` } : undefined} />
      <div className="pisos-list-body">
        <h4>{art.h1}</h4>
        <div className="loc">
          {art.keyword && <>{art.keyword} · </>}
          {new Date(art.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}
          {art.estado === "publicado" && (
            <>
              {" "}
              · {art.views ?? 0} vistas · {art.cta_clicks ?? 0} clicks
            </>
          )}
          {art.estado === "publicado" && !art.mostrar_en_listado && (
            <span className="editor-badge-hidden"> · oculto del listado</span>
          )}
          {art.template !== "clasico" && <span> · {art.template}</span>}
          {art.origen_generacion === "masa" && <span className="articulos-badge-masa"> · masa</span>}
        </div>
        {expanded && (
          <ArticleStatsPanel stats={stats} views={art.views ?? 0} ctaClicks={art.cta_clicks ?? 0} />
        )}
      </div>
      <div className="pisos-list-actions">
        <button type="button" className="btn-ghost" onClick={onEdit}>
          Editar
        </button>
        <button type="button" className="btn-ghost" onClick={onTikTok}>
          🎵 TikTok
        </button>
        {art.estado === "publicado" && (
          <button type="button" className="btn-ghost" onClick={onToggleStats}>
            {expanded ? "Ocultar stats" : "Stats"}
          </button>
        )}
        {art.estado === "publicado" && (
          <a href={`/blog/${art.slug}`} target="_blank" rel="noopener" className="btn-ghost">
            Ver
          </a>
        )}
        <button type="button" className="btn-ghost" onClick={onToggleEstado}>
          {art.estado === "publicado" ? "Despublicar" : "Publicar"}
        </button>
        <button type="button" className="btn-ghost" onClick={onDelete}>
          Borrar
        </button>
      </div>
    </div>
  );
}

function ArticleStatsPanel({ stats, views, ctaClicks }: { stats?: ArticleStats; views: number; ctaClicks: number }) {
  if (!stats) return <div className="articulos-stats-box">Cargando…</div>;
  if (stats.total === 0 && stats.bots === 0) {
    return <div className="articulos-stats-box">Sin visitas registradas aún. Dale unas horas desde que se publicó.</div>;
  }
  const ctr = views > 0 ? Math.round((ctaClicks / views) * 100) : 0;
  const maxDaily = Math.max(1, ...stats.dailyViews.map((d) => d.views));

  return (
    <div className="articulos-stats-wrap">
      <div className="articulos-stats-kpis">
        <StatKpi label="Vistas humanas" value={stats.total.toLocaleString("es-ES")} />
        <StatKpi label="Visitantes únicos" value={stats.unique.toLocaleString("es-ES")} />
        <StatKpi label="Nuevos" value={stats.newVisitors.toLocaleString("es-ES")} />
        <StatKpi label="Recurrentes" value={stats.returning.toLocaleString("es-ES")} />
        <StatKpi label="Clicks CTA" value={`${ctaClicks} · ${ctr}%`} />
        {(stats.linkClicksTotal ?? 0) > 0 && (
          <StatKpi label="Clicks en enlaces" value={(stats.linkClicksTotal ?? 0).toLocaleString("es-ES")} />
        )}
        {stats.aiTraffic && <StatKpi label="Tráfico de IA" value={`${stats.aiTraffic.total} · ${stats.aiTraffic.pct}%`} />}
        {stats.bots > 0 && <StatKpi label="Bots / IA crawlers" value={stats.bots.toLocaleString("es-ES")} tone="muted" />}
      </div>

      {stats.dailyViews.length > 0 && (
        <div className="articulos-stats-chart">
          <div className="articulos-stats-chart-title">Últimos 30 días</div>
          <div className="articulos-stats-chart-bars">
            {stats.dailyViews.map((d) => (
              <div
                key={d.date}
                className="articulos-stats-chart-bar"
                style={{ height: `${(d.views / maxDaily) * 100}%` }}
                title={`${d.date}: ${d.views} vista${d.views === 1 ? "" : "s"}`}
              />
            ))}
          </div>
          <div className="articulos-stats-chart-axis">
            <span>{stats.dailyViews[0]?.date.slice(5)}</span>
            <span>{stats.dailyViews[stats.dailyViews.length - 1]?.date.slice(5)}</span>
          </div>
        </div>
      )}

      <div className="articulos-stats-grid">
        <StatBlock title="De dónde vienen" rows={stats.sources} empty="Sin datos" />
        {stats.aiTraffic && stats.aiTraffic.byEngine.length > 0 && (
          <StatBlock title="Motores de IA" rows={stats.aiTraffic.byEngine} empty="Sin tráfico de IA" />
        )}
        <StatBlock title="Dispositivo" rows={stats.devices} empty="Sin datos" />
        <StatBlock title="País" rows={stats.countries} empty="Sin datos" />
        <StatBlock title="Ciudad" rows={stats.cities} empty="Sin datos" />
        {stats.referrers.length > 0 && <StatBlock title="Webs concretas (referrer)" rows={stats.referrers} empty="Ninguna" />}
        {stats.utmCampaigns.length > 0 && <StatBlock title="Campañas UTM" rows={stats.utmCampaigns} empty="Ninguna" />}
      </div>

      {(stats.linkClicks ?? []).length > 0 && (
        <div className="articulos-stats-grid articulos-stats-links">
          <StatBlock title="Enlaces pulsados (texto → destino)" rows={stats.linkClicks ?? []} empty="Ninguno" />
        </div>
      )}
    </div>
  );
}

function GrupoStatsPanel({ stats }: { stats: GroupStats }) {
  const { masa, unitario } = stats;
  const fmt = (n: number) => n.toLocaleString("es-ES");
  const maxRankViews = Math.max(1, ...stats.ranking.map((r) => r.views));
  return (
    <div className="articulos-stats-wrap">
      {/* Comparador masa vs unitario */}
      <div className="articulos-grupo-compare">
        {([
          { titulo: "Generación en masa", d: masa, destacado: true },
          { titulo: "Unitarios", d: unitario, destacado: false },
        ] as const).map(({ titulo, d, destacado }) => (
          <div key={titulo} className={`articulos-grupo-col${destacado ? " destacado" : ""}`}>
            <div className="articulos-grupo-col-title">{titulo}</div>
            <div className="articulos-stats-kpis">
              <StatKpi label="Artículos" value={fmt(d.articulos)} />
              <StatKpi label="Vistas totales" value={fmt(d.views)} />
              <StatKpi label="Vistas / artículo" value={fmt(d.viewsMedia)} />
              <StatKpi label="Clicks CTA" value={`${fmt(d.ctaClicks)} · ${d.ctr}%`} />
            </div>
          </div>
        ))}
      </div>

      {masa.articulos === 0 ? (
        <div className="articulos-stats-box">Aún no hay artículos generados en masa. Genera una tanda arriba y vuelve aquí.</div>
      ) : (
        <>
          {/* Ranking: qué artículo de la masa funciona mejor */}
          <div className="articulos-stats-block">
            <div className="articulos-stats-block-title">Mejores artículos del grupo masivo (por vistas)</div>
            {stats.ranking.map((r, i) => (
              <div key={r.slug} className="articulos-stats-bar-row">
                <div className="articulos-stats-bar-label" title={r.h1}>
                  {i + 1}. {r.h1}
                </div>
                <div className="articulos-stats-bar-track">
                  <div className="articulos-stats-bar-fill" style={{ width: `${(r.views / maxRankViews) * 100}%` }} />
                </div>
                <div className="articulos-stats-bar-val">{r.views}<span>·{r.ctr}% CTR</span></div>
              </div>
            ))}
          </div>

          <div className="articulos-stats-grid">
            <StatBlock title="Temas que mejor funcionan (vistas)" rows={stats.temas} empty="Sin datos" />
            {stats.linkClicks.length > 0 && (
              <StatBlock title="Enlaces más pulsados del grupo" rows={stats.linkClicks} empty="Ninguno" />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function StatKpi({ label, value, tone }: { label: string; value: string; tone?: "muted" }) {
  return (
    <div className={`articulos-stats-kpi${tone === "muted" ? " muted" : ""}`}>
      <div className="articulos-stats-kpi-value">{value}</div>
      <div className="articulos-stats-kpi-label">{label}</div>
    </div>
  );
}

function StatBlock({ title, rows, empty }: { title: string; rows: Bucket[]; empty: string }) {
  if (rows.length === 0) {
    return (
      <div className="articulos-stats-block">
        <div className="articulos-stats-block-title">{title}</div>
        <div className="articulos-stats-empty">{empty}</div>
      </div>
    );
  }
  const maxCount = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="articulos-stats-block">
      <div className="articulos-stats-block-title">{title}</div>
      {rows.map((r) => (
        <div key={r.key} className="articulos-stats-bar-row">
          <div className="articulos-stats-bar-label" title={r.label}>{r.label}</div>
          <div className="articulos-stats-bar-track">
            <div className="articulos-stats-bar-fill" style={{ width: `${(r.count / maxCount) * 100}%` }} />
          </div>
          <div className="articulos-stats-bar-val">{r.count}<span>·{r.pct}%</span></div>
        </div>
      ))}
    </div>
  );
}
