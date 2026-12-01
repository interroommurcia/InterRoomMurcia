"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IcoCamara, IcoSubir, IcoWhatsapp } from "../_components/Iconos";

type Tipo = "seguro" | "escritura" | "otro";
const TIPOS: [Tipo, string][] = [["seguro", "Seguro del hogar"], ["escritura", "Escritura"], ["otro", "Otro documento"]];

export default function SubirDocumento({
  pisos,
  tipoInicial,
  pisoInicial,
}: {
  pisos: { id: string; nombre: string }[];
  tipoInicial: Tipo;
  pisoInicial: string | null;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<Tipo>(tipoInicial);
  const [piso, setPiso] = useState<string | null>(pisoInicial ?? pisos[0]?.id ?? null);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [arrastrando, setArrastrando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const venceRef = useRef<HTMLInputElement>(null);
  const asegRef = useRef<HTMLInputElement>(null);

  function añadir(lista: FileList | null) {
    if (!lista) return;
    setArchivos((prev) => [...prev, ...Array.from(lista)].slice(0, 15));
    setError("");
    setOk("");
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (archivos.length === 0) return setError("Elige un archivo o haz una foto.");
    setEnviando(true);
    setError("");
    const fd = new FormData();
    fd.set("categoria", tipo);
    if (piso) fd.set("propiedad_id", piso);
    if (tipo === "seguro") {
      if (venceRef.current?.value) fd.set("vence_el", venceRef.current.value);
      if (asegRef.current?.value) fd.set("aseguradora", asegRef.current.value);
    }
    archivos.forEach((a) => fd.append("archivo", a));
    const r = await fetch("/api/propietario/documentos", { method: "POST", body: fd }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setEnviando(false);
    if (!r?.ok) return setError(d?.error || "No se pudo subir. Inténtalo de nuevo.");
    setArchivos([]);
    setOk(d.subidos > 1 ? `${d.subidos} archivos guardados.` : "Documento guardado.");
    router.refresh();
  }

  const etiqueta = { seguro: "seguro", escritura: "escritura", otro: "documento" }[tipo];

  return (
    <form id="subir" className="pp-card pp-form" onSubmit={enviar} style={{ boxShadow: "0 10px 30px rgba(26,26,26,0.08)" }}>
      <h2 className="pp-h2">Subir un documento</h2>

      <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
        <legend className="pp-label" style={{ padding: 0 }}>¿Qué vas a subir?</legend>
        <div className="pp-opciones">
          {TIPOS.map(([id, label]) => (
            <button key={id} type="button" className="pp-opcion" aria-pressed={tipo === id} onClick={() => setTipo(id)}>{label}</button>
          ))}
        </div>
      </fieldset>

      {pisos.length > 1 && (
        <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
          <legend className="pp-label" style={{ padding: 0 }}>¿De qué piso?</legend>
          <div className="pp-opciones">
            {pisos.map((p) => (
              <button key={p.id} type="button" className="pp-opcion" aria-pressed={piso === p.id} onClick={() => setPiso(p.id)}>{p.nombre}</button>
            ))}
          </div>
        </fieldset>
      )}

      {tipo === "seguro" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
          <div>
            <label htmlFor="aseg" className="pp-label">Aseguradora</label>
            <input id="aseg" ref={asegRef} className="pp-input" placeholder="Nombre de la compañía" maxLength={80} />
          </div>
          <div>
            <label htmlFor="vence" className="pp-label">Vence el</label>
            <input id="vence" ref={venceRef} className="pp-input" type="date" />
          </div>
          <p className="pp-nota" style={{ margin: 0, gridColumn: "1 / -1" }}>Con la fecha te avisaremos antes de que caduque.</p>
        </div>
      )}
      {tipo === "escritura" && (
        <p className="pp-nota" style={{ margin: 0, background: "var(--paper-dim)", borderRadius: 12, padding: "10px 12px" }}>
          Vale con fotos del móvil: una por página, con buena luz y que se lea bien.
        </p>
      )}

      <div
        className={`pp-drop${arrastrando ? " activo" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastrando(false); añadir(e.dataTransfer.files); }}
      >
        <span className="pp-ico" style={{ background: "#fff", width: 46, height: 46 }}><IcoSubir size={22} /></span>
        <b style={{ fontSize: 14 }}>Arrastra aquí el PDF o las fotos</b>
        <div className="pp-opciones" style={{ justifyContent: "center" }}>
          <label htmlFor="archivo" className="pp-btn" style={{ padding: "10px 16px" }}>Elegir archivo</label>
          <label htmlFor="foto" className="pp-btn oscuro" style={{ padding: "10px 16px" }}><IcoCamara /> Hacer foto</label>
        </div>
        <small style={{ fontSize: 12, color: "#5c5c5c" }}>PDF, JPG o PNG · hasta 10 MB</small>
        <input id="archivo" type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => añadir(e.target.files)} />
        <input id="foto" type="file" accept="image/*" capture="environment" hidden onChange={(e) => añadir(e.target.files)} />
      </div>

      {archivos.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {archivos.map((a, i) => (
            <li key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name}</span>
              <button type="button" className="pp-enlace" onClick={() => setArchivos(archivos.filter((_, j) => j !== i))}>Quitar</button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="pp-error">{error}</p>}
      {ok && <p className="pp-ok-msg">{ok}</p>}

      <button type="submit" className="pp-btn primario ancho" disabled={enviando}>{enviando ? "Subiendo…" : `Guardar ${etiqueta}`}</button>
      <p className="pp-nota" style={{ margin: "-6px 0 0", display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
        <span style={{ color: "#25d366", display: "inline-flex" }}><IcoWhatsapp size={15} /></span> Te confirmamos por WhatsApp cuando lo revisemos
      </p>
    </form>
  );
}
