"use client";

import { useRef, useState } from "react";
import { ArticlePreview } from "./ArticlePreview";

type Section = { h2: string; content: string; highlight: string | null; image?: string; video?: string };
type FAQ = { question: string; answer: string };
type Fuente = { label: string; url: string };

export type EditableArticle = {
  id: string;
  slug: string;
  meta_title: string;
  meta_description: string;
  h1: string;
  intro: string;
  sections: Section[];
  cta: string;
  faq: FAQ[];
  fuentes: Fuente[];
  keyword: string | null;
  hero_image: string | null;
  mostrar_en_listado: boolean;
  template: "clasico" | "minimalista" | "revista" | "con-anuncios";
};

async function uploadFile(slug: string, file: File): Promise<string> {
  const form = new FormData();
  form.append("slug", slug);
  form.append("file", file);
  const res = await fetch("/api/admin/articulos/upload", { method: "POST", body: form });
  if (!res.ok) {
    const d = await res.json().catch(() => ({ error: "Error subiendo archivo" }));
    throw new Error(d.error || "Error subiendo archivo");
  }
  const { url } = await res.json();
  return url as string;
}

type Fallo = { id: string; criterio: string; texto: string; necesita_dato: boolean };
type Revision = {
  puntuacion_global: number;
  criterios: Record<string, { nota: number; motivo: string }>;
  fallos: Fallo[];
};

const MAX_VUELTAS = 5;

async function pedir<T>(ruta: string, cuerpo: unknown): Promise<T> {
  const res = await fetch(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const d = await res.json();
  if (!res.ok || d.error) throw new Error(d.error || `Error ${res.status}`);
  return d as T;
}

const textoDe = (a: EditableArticle) => ({
  keyword: a.keyword,
  meta_title: a.meta_title,
  meta_description: a.meta_description,
  h1: a.h1,
  intro: a.intro,
  sections: a.sections,
  cta: a.cta,
  faq: a.faq,
  fuentes: a.fuentes,
});

const pedirRevision = (a: EditableArticle, anteriores: string[] = []) =>
  pedir<Revision>("/api/admin/articulos/revisar", { ...textoDe(a), anteriores });

// La IA solo reescribe el texto: se conservan slug, keyword, fuentes, hero,
// plantilla e imágenes/vídeos de cada sección.
async function pedirCorreccion(a: EditableArticle, revision: Revision): Promise<EditableArticle> {
  const d = await pedir<Partial<EditableArticle>>("/api/admin/articulos/corregir", { ...textoDe(a), revision });
  return {
    ...a,
    meta_title: d.meta_title ?? a.meta_title,
    meta_description: d.meta_description ?? a.meta_description,
    h1: d.h1 ?? a.h1,
    intro: d.intro ?? a.intro,
    cta: d.cta ?? a.cta,
    faq: Array.isArray(d.faq) ? d.faq : a.faq,
    sections: Array.isArray(d.sections)
      ? d.sections.map((s, i) => ({
          h2: s.h2,
          content: s.content,
          highlight: s.highlight ?? null,
          image: a.sections[i]?.image,
          video: a.sections[i]?.video,
        }))
      : a.sections,
  };
}

export function ArticleEditor({
  article: initial,
  onClose,
  onSaved,
}: {
  article: EditableArticle;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [art, setArt] = useState<EditableArticle>(initial);
  const [mode, setMode] = useState<"editar" | "previa">("editar");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState<string | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [corregido, setCorregido] = useState("");
  const [progreso, setProgreso] = useState("");
  const [revision, setRevision] = useState<Revision | null>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);

  // Revisa, corrige todos los fallos y vuelve a revisar hasta que no quede nada
  // que la IA pueda arreglar sola. Se queda con la versión de mejor nota.
  async function corregir() {
    setCorrigiendo(true);
    setError("");
    setCorregido("");
    let mejor: { art: EditableArticle; rev: Revision } | null = null;
    try {
      setProgreso("Revisando…");
      let actual = art;
      let rev = await pedirRevision(actual);
      const inicial = rev.puntuacion_global;
      mejor = { art: actual, rev };
      let sinMejorar = 0;
      for (let vuelta = 1; vuelta <= MAX_VUELTAS; vuelta++) {
        const arreglables = rev.fallos.filter((f) => !f.necesita_dato);
        if (!arreglables.length) break;
        setProgreso(`Vuelta ${vuelta}: nota ${rev.puntuacion_global}, corrigiendo ${arreglables.length} fallos…`);
        actual = await pedirCorreccion(actual, rev);
        setProgreso(`Vuelta ${vuelta}: comprobando…`);
        rev = await pedirRevision(actual, arreglables.map((f) => f.id));
        // Para tras dos vueltas seguidas sin mejorar la mejor nota.
        if (rev.puntuacion_global > mejor.rev.puntuacion_global) {
          mejor = { art: actual, rev };
          sinMejorar = 0;
        } else if (++sinMejorar >= 2) break;
      }
      setCorregido(`Nota: de ${inicial} a ${mejor.rev.puntuacion_global}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de red");
    } finally {
      if (mejor) {
        setArt(mejor.art);
        setRevision(mejor.rev);
      }
      setProgreso("");
      setCorrigiendo(false);
    }
  }

  async function revisar() {
    setRevisando(true);
    setError("");
    setRevision(null);
    setCorregido("");
    try {
      setRevision(await pedirRevision(art));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de red");
    } finally {
      setRevisando(false);
    }
  }

  function setField<K extends keyof EditableArticle>(key: K, val: EditableArticle[K]) {
    setArt((a) => ({ ...a, [key]: val }));
  }
  function setSection<K extends keyof Section>(i: number, key: K, val: Section[K]) {
    setArt((a) => ({ ...a, sections: a.sections.map((s, idx) => (idx === i ? { ...s, [key]: val } : s)) }));
  }
  function setFaq(i: number, key: keyof FAQ, val: string) {
    setArt((a) => ({ ...a, faq: a.faq.map((f, idx) => (idx === i ? { ...f, [key]: val } : f)) }));
  }
  function addSection() {
    setArt((a) => ({ ...a, sections: [...a.sections, { h2: "", content: "", highlight: null }] }));
  }
  function removeSection(i: number) {
    setArt((a) => ({ ...a, sections: a.sections.filter((_, idx) => idx !== i) }));
  }
  function addFaq() {
    setArt((a) => ({ ...a, faq: [...a.faq, { question: "", answer: "" }] }));
  }
  function removeFaq(i: number) {
    setArt((a) => ({ ...a, faq: a.faq.filter((_, idx) => idx !== i) }));
  }
  function setFuente(i: number, key: keyof Fuente, val: string) {
    setArt((a) => ({ ...a, fuentes: a.fuentes.map((f, idx) => (idx === i ? { ...f, [key]: val } : f)) }));
  }
  function addFuente() {
    setArt((a) => ({ ...a, fuentes: [...a.fuentes, { label: "", url: "" }] }));
  }
  function removeFuente(i: number) {
    setArt((a) => ({ ...a, fuentes: a.fuentes.filter((_, idx) => idx !== i) }));
  }

  async function handleHeroUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading("hero");
    setError("");
    try {
      const url = await uploadFile(art.slug, file);
      setField("hero_image", url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error subiendo imagen");
    } finally {
      setUploading(null);
      e.target.value = "";
    }
  }

  async function handleSectionImageUpload(i: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(`section-img-${i}`);
    setError("");
    try {
      const url = await uploadFile(art.slug, file);
      setSection(i, "image", url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error subiendo imagen");
    } finally {
      setUploading(null);
      e.target.value = "";
    }
  }

  async function handleSectionVideoUpload(i: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(`section-video-${i}`);
    setError("");
    try {
      const url = await uploadFile(art.slug, file);
      setSection(i, "video", url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error subiendo vídeo (máx. 4MB; para vídeos más grandes usa un enlace de YouTube/Vimeo)");
    } finally {
      setUploading(null);
      e.target.value = "";
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/articulos", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: art.id,
          slug: art.slug,
          meta_title: art.meta_title,
          meta_description: art.meta_description,
          h1: art.h1,
          intro: art.intro,
          sections: art.sections,
          cta: art.cta,
          faq: art.faq,
          fuentes: art.fuentes,
          keyword: art.keyword,
          hero_image: art.hero_image,
          mostrar_en_listado: art.mostrar_en_listado,
          template: art.template,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || `Error ${res.status} guardando`);
      } else {
        onSaved();
        onClose();
      }
    } catch (err: unknown) {
      setError("Error de red: " + (err instanceof Error ? err.message : "desconocido"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="editor-overlay">
      <div className="editor-panel">
        <div className="editor-header">
          <span className="editor-title">Editar artículo</span>
          <div className="editor-header-actions">
            {error && <span className="editor-error">{error}</span>}
            <button type="button" className="btn-ghost" onClick={() => setMode((m) => (m === "previa" ? "editar" : "previa"))}>
              {mode === "previa" ? "Editar" : "Vista previa"}
            </button>
            <button type="button" className="btn-ghost" onClick={revisar} disabled={revisando || corrigiendo || saving}>
              {revisando ? "Revisando…" : "Revisar con IA"}
            </button>
            <button type="button" className="btn-ghost" onClick={corregir} disabled={corrigiendo || revisando || saving} title="Revisa y corrige varias veces hasta que no quede nada que pueda arreglar solo (varios minutos). No se guarda hasta que pulses Guardar.">
              {corrigiendo ? progreso || "Corrigiendo…" : "Corregir con IA"}
            </button>
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="btn-primary" onClick={save} disabled={saving}>
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </div>

        <div className="editor-body">
          {mode === "previa" ? (
            <ArticlePreview
              data={{
                h1: art.h1,
                intro: art.intro,
                keyword: art.keyword,
                heroImage: art.hero_image,
                sections: art.sections,
                cta: art.cta,
                faq: art.faq,
                fuentes: art.fuentes,
              }}
              template={art.template}
              onTemplateChange={(t) => setField("template", t)}
            />
          ) : (
          <>
          {corregido && (
            <div className="editor-revision" style={{ borderColor: "#2e7d32" }}>
              <div className="editor-revision-head">
                <span className="editor-revision-score" data-nivel="alto">✓</span>
                <span>{corregido} Revisa la Vista previa y pulsa <b>Guardar cambios</b>: nada se ha guardado todavía.</span>
                <button type="button" className="editor-remove" onClick={() => setCorregido("")}>×</button>
              </div>
            </div>
          )}
          {revision && (
            <div className="editor-revision">
              <div className="editor-revision-head">
                <span className="editor-revision-score" data-nivel={revision.puntuacion_global >= 8 ? "alto" : revision.puntuacion_global >= 5 ? "medio" : "bajo"}>
                  {revision.puntuacion_global.toFixed(1)}/10
                </span>
                <span>{revision.fallos.length ? `Fallan ${revision.fallos.length} comprobaciones` : "Cumple todas las comprobaciones"}</span>
                <button type="button" className="editor-remove" onClick={() => setRevision(null)}>×</button>
              </div>
              <div className="editor-revision-criterios">
                {Object.entries(revision.criterios).map(([k, v]) => (
                  <div key={k} className="editor-revision-criterio">
                    <b>{v.nota}/10</b> {k.replace(/_/g, " ")} — <span>{v.motivo}</span>
                  </div>
                ))}
              </div>
              {revision.fallos.some((f) => f.necesita_dato) && (
                <div className="editor-revision-riesgos">
                  <b>Necesitan un dato o una fuente tuya:</b>
                  <ul>{revision.fallos.filter((f) => f.necesita_dato).map((f) => <li key={f.id}>{f.texto}</li>)}</ul>
                </div>
              )}
              {revision.fallos.some((f) => !f.necesita_dato) && (
                <div className="editor-revision-sugerencias">
                  <b>Los arregla «Corregir con IA»:</b>
                  <ul>{revision.fallos.filter((f) => !f.necesita_dato).map((f) => <li key={f.id}>{f.texto}</li>)}</ul>
                </div>
              )}
            </div>
          )}

          <label className="editor-checkbox">
            <input
              type="checkbox"
              checked={art.mostrar_en_listado}
              onChange={(e) => setField("mostrar_en_listado", e.target.checked)}
            />
            Mostrar en el listado del blog (si lo desmarcas, sigue publicado e indexable, pero solo accesible por su URL directa)
          </label>

          <label>
            Plantilla visual
            <select value={art.template} onChange={(e) => setField("template", e.target.value as EditableArticle["template"])}>
              <option value="clasico">Clásico</option>
              <option value="minimalista">Minimalista (con scroll-reveal)</option>
              <option value="revista">Revista (imágenes a ancho completo)</option>
            </select>
          </label>

          <div className="editor-grid-2">
            <label>
              Meta título ({art.meta_title.length}/60)
              <input value={art.meta_title} onChange={(e) => setField("meta_title", e.target.value)} />
            </label>
            <label>
              Keyword / Categoría
              <input value={art.keyword ?? ""} onChange={(e) => setField("keyword", e.target.value || null)} />
            </label>
          </div>

          <label>
            Meta descripción ({art.meta_description.length}/155)
            <textarea rows={2} value={art.meta_description} onChange={(e) => setField("meta_description", e.target.value)} />
          </label>

          <label>
            H1 — Título principal
            <input value={art.h1} onChange={(e) => setField("h1", e.target.value)} />
          </label>

          <label>
            Introducción
            <textarea rows={3} value={art.intro} onChange={(e) => setField("intro", e.target.value)} />
          </label>

          <div className="editor-upload-row">
            <span className="editor-label">Imagen destacada (hero)</span>
            {art.hero_image && <img src={art.hero_image} alt="" className="editor-thumb" />}
            <button type="button" className="btn-ghost" onClick={() => heroInputRef.current?.click()} disabled={uploading === "hero"}>
              {uploading === "hero" ? "Subiendo…" : art.hero_image ? "Cambiar imagen" : "Subir imagen"}
            </button>
            <input ref={heroInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleHeroUpload} />
          </div>

          <div className="editor-section-list">
            <div className="editor-section-list-head">
              <span className="editor-label">Secciones ({art.sections.length})</span>
              <button type="button" className="btn-ghost" onClick={addSection}>
                + Añadir sección
              </button>
            </div>

            {art.sections.map((s, i) => (
              <SectionBlock
                key={i}
                section={s}
                index={i}
                uploading={uploading}
                onChange={(key, val) => setSection(i, key, val)}
                onRemove={() => removeSection(i)}
                onImageUpload={(e) => handleSectionImageUpload(i, e)}
                onVideoUpload={(e) => handleSectionVideoUpload(i, e)}
              />
            ))}
          </div>

          <label>
            CTA
            <textarea rows={2} value={art.cta} onChange={(e) => setField("cta", e.target.value)} />
          </label>

          <div className="editor-section-list">
            <div className="editor-section-list-head">
              <span className="editor-label">FAQ ({art.faq.length})</span>
              <button type="button" className="btn-ghost" onClick={addFaq}>
                + Añadir pregunta
              </button>
            </div>
            {art.faq.map((f, i) => (
              <div className="editor-block" key={i}>
                <div className="editor-block-head">
                  <span>Pregunta {i + 1}</span>
                  <button type="button" className="editor-remove" onClick={() => removeFaq(i)}>
                    ✕
                  </button>
                </div>
                <input value={f.question} onChange={(e) => setFaq(i, "question", e.target.value)} placeholder="Pregunta…" />
                <textarea rows={2} value={f.answer} onChange={(e) => setFaq(i, "answer", e.target.value)} placeholder="Respuesta…" />
              </div>
            ))}
          </div>

          <div className="editor-section-list">
            <div className="editor-section-list-head">
              <span className="editor-label">Fuentes oficiales ({art.fuentes.length})</span>
              <button type="button" className="btn-ghost" onClick={addFuente}>
                + Añadir fuente
              </button>
            </div>
            {art.fuentes.map((f, i) => (
              <div className="editor-block" key={i}>
                <div className="editor-block-head">
                  <span>Fuente {i + 1}</span>
                  <button type="button" className="editor-remove" onClick={() => removeFuente(i)}>
                    ✕
                  </button>
                </div>
                <input value={f.label} onChange={(e) => setFuente(i, "label", e.target.value)} placeholder="Nombre (p. ej. Ayuntamiento de Murcia — Padrón)…" />
                <input value={f.url} onChange={(e) => setFuente(i, "url", e.target.value)} placeholder="https://url-oficial-concreta…" />
              </div>
            ))}
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionBlock({
  section,
  index,
  uploading,
  onChange,
  onRemove,
  onImageUpload,
  onVideoUpload,
}: {
  section: Section;
  index: number;
  uploading: string | null;
  onChange: <K extends keyof Section>(key: K, val: Section[K]) => void;
  onRemove: () => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onVideoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const imgInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const uploadingImg = uploading === `section-img-${index}`;
  const uploadingVideo = uploading === `section-video-${index}`;

  return (
    <div className="editor-block">
      <div className="editor-block-head">
        <span>Sección {index + 1}</span>
        <button type="button" className="editor-remove" onClick={onRemove}>
          ✕ Eliminar
        </button>
      </div>
      <input value={section.h2} onChange={(e) => onChange("h2", e.target.value)} placeholder="H2…" />
      <textarea rows={4} value={section.content} onChange={(e) => onChange("content", e.target.value)} placeholder="Contenido…" />
      <input
        value={section.highlight ?? ""}
        onChange={(e) => onChange("highlight", e.target.value || null)}
        placeholder="Destacado (opcional)…"
      />

      <div className="editor-upload-row">
        <span className="editor-label">Imagen</span>
        {section.image && <img src={section.image} alt="" className="editor-thumb" />}
        <button type="button" className="btn-ghost" onClick={() => imgInputRef.current?.click()} disabled={uploadingImg}>
          {uploadingImg ? "Subiendo…" : section.image ? "Cambiar" : "Subir imagen"}
        </button>
        {section.image && (
          <button type="button" className="editor-remove" onClick={() => onChange("image", undefined)}>
            Quitar
          </button>
        )}
        <input ref={imgInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onImageUpload} />
      </div>

      <div className="editor-upload-row">
        <span className="editor-label">Vídeo</span>
        <input
          value={section.video ?? ""}
          onChange={(e) => onChange("video", e.target.value || undefined)}
          placeholder="Pega un enlace de YouTube/Vimeo…"
          className="editor-video-input"
        />
        <button type="button" className="btn-ghost" onClick={() => videoInputRef.current?.click()} disabled={uploadingVideo}>
          {uploadingVideo ? "Subiendo…" : "Subir archivo (máx. 4MB)"}
        </button>
        {section.video && (
          <button type="button" className="editor-remove" onClick={() => onChange("video", undefined)}>
            Quitar
          </button>
        )}
        <input ref={videoInputRef} type="file" accept="video/*" style={{ display: "none" }} onChange={onVideoUpload} />
      </div>
    </div>
  );
}
