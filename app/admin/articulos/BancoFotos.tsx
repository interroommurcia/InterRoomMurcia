"use client";

import { useEffect, useState } from "react";

type Foto = { nombre: string; url: string; thumb: string };

// Recorta al centro en 16:9 y convierte a WebP en el navegador (sin pasar de 4 MB).
async function aWebp(img: ImageBitmap, anchoMax: number, calidad: number): Promise<Blob> {
  const ratio = 16 / 9;
  let sw = img.width;
  let sh = Math.round(sw / ratio);
  if (sh > img.height) {
    sh = img.height;
    sw = Math.round(sh * ratio);
  }
  const w = Math.min(anchoMax, sw);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = Math.round(w / ratio);
  canvas.getContext("2d")!.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, mal) =>
    canvas.toBlob((b) => (b && b.type === "image/webp" ? ok(b) : mal(new Error("El navegador no pudo crear el WebP"))), "image/webp", calidad),
  );
}

export default function BancoFotos() {
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState("");

  async function cargar() {
    const res = await fetch("/api/admin/articulos/banco");
    const d = await res.json();
    if (res.ok) setFotos(d.fotos);
    else setAviso(d.error || "No se pudo leer el banco");
  }

  useEffect(() => {
    cargar().catch(() => setAviso("No se pudo leer el banco"));
  }, []);

  async function subir(files: FileList) {
    setAviso("");
    const pequenas: string[] = [];
    const fallos: string[] = [];
    const lista = Array.from(files);
    for (let i = 0; i < lista.length; i++) {
      const file = lista[i];
      setOcupado(`Subiendo ${i + 1} de ${lista.length}…`);
      try {
        const img = await createImageBitmap(file);
        if (img.width < 1000) pequenas.push(file.name);
        const form = new FormData();
        form.set("foto", await aWebp(img, 1600, 0.82), "foto.webp");
        form.set("thumb", await aWebp(img, 480, 0.75), "thumb.webp");
        form.set("nombre", file.name);
        const res = await fetch("/api/admin/articulos/banco", { method: "POST", body: form });
        if (!res.ok) throw new Error((await res.json()).error);
      } catch (e) {
        fallos.push(`${file.name} (${e instanceof Error ? e.message : "error"})`);
      }
    }
    setOcupado("");
    const partes: string[] = [];
    if (fallos.length) partes.push(`No se subieron: ${fallos.join(", ")}.`);
    if (pequenas.length) partes.push(`Poca resolución, se verán blandas: ${pequenas.join(", ")}.`);
    setAviso(partes.join(" "));
    await cargar();
  }

  async function rellenar() {
    if (!confirm("Pondrá una foto del banco a todos los artículos sin portada, también a los publicados. ¿Seguir?")) return;
    setOcupado("Poniendo portadas…");
    const res = await fetch("/api/admin/articulos/banco", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "rellenar" }),
    });
    const d = await res.json();
    setAviso(res.ok ? `Portada puesta en ${d.puestas} de ${d.sinPortada} artículos que no tenían.` : d.error);
    setOcupado("");
  }

  return (
    <div className="editor-revision">
      <div className="editor-revision-head">
        <button type="button" className="editor-remove" onClick={() => setAbierto((a) => !a)}>
          {abierto ? "▾" : "▸"}
        </button>
        <span>
          <b>Banco de fotos reales ({fotos.length})</b>: los artículos nuevos sin imagen cogen la portada de aquí.
        </span>
      </div>
      {abierto && (
        <>
          <p>
            El nombre del archivo decide cuándo se usa: <b>Murcia</b> o <b>Cartagena</b>, y <b>Ayuntamiento</b> (trámites) o{" "}
            <b>Paisaje</b>. Sube solo fotos que tengas derecho a publicar.
          </p>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={!!ocupado}
            onChange={(e) => {
              if (e.target.files?.length) subir(e.target.files);
              e.target.value = "";
            }}
          />{" "}
          <button type="button" disabled={!!ocupado || !fotos.length} onClick={rellenar}>
            Poner portada a los artículos sin imagen
          </button>
          {ocupado && <p>{ocupado}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {fotos.map((f) => (
              <figure key={f.nombre} style={{ margin: 0, width: 140 }}>
                <img src={f.thumb} alt={f.nombre} className="editor-thumb" style={{ width: 140, height: 79, objectFit: "cover" }} />
                <figcaption style={{ fontSize: 11 }}>{f.nombre.replace(/\.webp$/, "")}</figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
      {aviso && <p>{aviso}</p>}
    </div>
  );
}
