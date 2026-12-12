"use client";

import { useEffect, useRef, useState } from "react";
import { SITE_URL } from "../../../lib/site";

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");
const CORE_BASE = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";

export type TikTokArticle = {
  slug: string;
  h1: string;
  intro: string;
  keyword: string | null;
  hero_image: string | null;
  sections: { h2: string; content?: string; highlight?: string | null; image?: string | null }[];
  faq?: { question: string; answer: string }[];
  cta?: string;
  fuentes?: { label: string; url: string }[];
};

type RawSlide = { text: string; broll: string; foto?: number };
type Script = { slides: RawSlide[]; caption: string; hashtags: string[]; avisos?: string[] };
// idx: índice del clip elegido en `candidates`; -1 = usar foto del artículo.
// foto: 0 = portada, 1..4 = foto de esa sección (la que mejor encaja con el gancho).
type EditSlide = { text: string; broll: string; foto: number; candidates: string[]; idx: number };

const proxy = (url: string) => `/api/admin/articulos/broll?url=${encodeURIComponent(url)}`;

async function cargarBitmap(url: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(url, { mode: "cors" });
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch {
    return null;
  }
}

async function proxyBytes(url: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(proxy(url));
    if (!r.ok) return null;
    return new Uint8Array(await r.arrayBuffer());
  } catch {
    return null;
  }
}

async function buscarCandidatos(query: string): Promise<string[]> {
  if (!query) return [];
  try {
    const res = await fetch("/api/admin/articulos/broll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const results: { url: string }[] = data.results ?? [];
    return results.map((r) => r.url).filter(Boolean);
  } catch {
    return [];
  }
}

function wrap(x: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (x.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

async function pintarOverlay(texto: string, idx: number, total: number, escala: number): Promise<Uint8Array> {
  const W = 720, H = 1280;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;

  const gt = x.createLinearGradient(0, 0, 0, 320);
  gt.addColorStop(0, "rgba(0,0,0,0.55)");
  gt.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = gt;
  x.fillRect(0, 0, W, 320);
  const gb = x.createLinearGradient(0, 400, 0, H);
  gb.addColorStop(0, "rgba(0,0,0,0)");
  gb.addColorStop(1, "rgba(0,0,0,0.88)");
  x.fillStyle = gb;
  x.fillRect(0, 400, W, H - 400);

  x.textBaseline = "top";
  x.font = "800 36px Inter, Arial, sans-serif";
  x.fillStyle = "#fff";
  x.shadowColor = "rgba(0,0,0,0.6)";
  x.shadowBlur = 8;
  // Zona segura de TikTok (720x1280): la interfaz tapa ~100px arriba, ~260px abajo
  // (usuario, descripción, audio) y ~90px a la derecha (botones). Todo el texto
  // queda dentro: marca bajo la barra superior, gancho y botón sobre y=960.
  x.fillText("InterRoom Murcia", 36, 112);

  const fs = Math.round(66 * escala);
  x.font = `800 ${fs}px Inter, Arial, sans-serif`;
  const lines = wrap(x, texto, 560);
  const lh = Math.round(78 * escala);
  let y = 872 - lines.length * lh;
  x.shadowBlur = 14;
  for (const ln of lines) {
    x.fillStyle = "#fff";
    x.fillText(ln, 40, y);
    y += lh;
  }
  x.shadowBlur = 0;

  const cta = idx === total - 1 ? `Léelo en ${SITE_HOST}` : SITE_HOST;
  x.font = "700 32px Inter, Arial, sans-serif";
  const tw = x.measureText(cta).width;
  const px = 40, py = 900, pw = tw + 40, ph = 54, r = 27;
  x.fillStyle = "#ea6a12";
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + pw, py, px + pw, py + ph, r);
  x.arcTo(px + pw, py + ph, px, py + ph, r);
  x.arcTo(px, py + ph, px, py, r);
  x.arcTo(px, py, px + pw, py, r);
  x.closePath();
  x.fill();
  x.fillStyle = "#fff";
  x.fillText(cta, px + 20, py + 11);

  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("ov"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

async function pintarFondo(bmp: ImageBitmap | null, grande = false): Promise<Uint8Array> {
  // Con zoom se pinta a 1080x1920 para que el movimiento salga suave (sin saltos de píxel).
  const W = grande ? 1080 : 720, H = grande ? 1920 : 1280;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  if (bmp) {
    const s = Math.max(W / bmp.width, H / bmp.height);
    const dw = bmp.width * s, dh = bmp.height * s;
    x.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#1f2937");
    g.addColorStop(1, "#ea6a12");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("bg"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

export function GenerarTikTok({ article, onClose }: { article: TikTokArticle; onClose: () => void }) {
  // UTM para que el tráfico de TikTok cuente como TikTok (su navegador interno
  // oculta el referrer; sin UTM caería en "Directo").
  const url = `${SITE_URL}/blog/${article.slug}?utm_source=tiktok&utm_medium=social`;
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [slides, setSlides] = useState<EditSlide[] | null>(null);
  const [segDur, setSegDur] = useState(3); // segundos por diapositiva
  const [escala, setEscala] = useState(1); // tamaño de letra del gancho
  const [animar, setAnimar] = useState(true); // la letra aparece en cada cambio
  const [lang, setLang] = useState<"auto" | "es" | "en">("auto"); // idioma del guion
  const [tipo, setTipo] = useState<"trafico" | "afiliado">("trafico"); // tipo de artículo
  const [avisos, setAvisos] = useState<string[]>([]);
  const [zoom, setZoom] = useState(true); // zoom lento (Ken Burns) en las fotos
  const [notas, setNotas] = useState<string[]>([]); // incidencias del montaje
  const [coverUrl, setCoverUrl] = useState("");
  const [guardado, setGuardado] = useState<{ url: string; fecha: string | null } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const segSigRef = useRef<Record<number, string>>({}); // diapositivas ya montadas (se reutilizan al rehacer)
  // Fotos del artículo alineadas con `foto`: [portada, sección 1, 2, 3, 4].
  const fotosPool: (string | null)[] = [article.hero_image, ...article.sections.map((s) => s.image ?? null)];
  const hayFotos = fotosPool.some(Boolean);
  const fotoUrl = (foto: number) => fotosPool[foto] || fotosPool.find(Boolean) || null;
  const [loadingScript, setLoadingScript] = useState(false);
  const [buscandoClips, setBuscandoClips] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [fase, setFase] = useState("");
  const [pct, setPct] = useState(0);
  const [resultUrl, setResultUrl] = useState("");
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState("");
  const [qrData, setQrData] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const ffmpegRef = useRef<unknown>(null);
  const progRef = useRef({ seg: 0, total: 1 });

  // ¿Ya hay un vídeo guardado de este artículo?
  useEffect(() => {
    let vivo = true;
    fetch(`/api/admin/articulos/tiktok-upload?slug=${encodeURIComponent(article.slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d?.guardado) setGuardado({ url: d.publicUrl, fecha: d.fecha ?? null }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [article.slug]);

  async function generarGuion() {
    setLoadingScript(true);
    setError("");
    try {
      const res = await fetch("/api/admin/articulos/tiktok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          h1: article.h1,
          intro: article.intro,
          keyword: article.keyword,
          sections: article.sections.map((s) => ({ h2: s.h2, content: s.content ?? "", highlight: s.highlight ?? null })),
          faq: article.faq ?? [],
          cta: article.cta ?? "",
          fuentes: article.fuentes ?? [],
          url,
          lang,
          tipo,
        }),
      });
      const data: Script = await res.json();
      if (!res.ok) throw new Error((data as { error?: string }).error || "Error generando guion");
      setCaption(data.caption ?? "");
      setHashtags(data.hashtags ?? []);
      setAvisos(data.avisos ?? []);
      const base: EditSlide[] = data.slides.map((s) => ({ text: s.text, broll: s.broll, foto: s.foto ?? 0, candidates: [], idx: -1 }));
      setSlides(base);
      // Buscar clips candidatos de cada diapositiva.
      setBuscandoClips(true);
      const cands = await Promise.all(base.map((s) => buscarCandidatos(s.broll)));
      setSlides((prev) =>
        // Por defecto, la foto del artículo (Murcia, estilo coherente, sin problemas de licencia);
        // el clip de Pixabay queda como opción. Sin fotos, se usa el primer clip.
        (prev ?? base).map((s, i) => ({ ...s, candidates: cands[i], idx: !hayFotos && cands[i].length ? 0 : -1 }))
      );
      setBuscandoClips(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error generando guion");
    } finally {
      setLoadingScript(false);
    }
  }

  function setSlideText(i: number, text: string) {
    setSlides((prev) => (prev ? prev.map((s, j) => (j === i ? { ...s, text } : s)) : prev));
  }
  function otroClip(i: number) {
    setSlides((prev) =>
      prev
        ? prev.map((s, j) => {
            if (j !== i || s.candidates.length === 0) return s;
            const next = s.idx < 0 ? 0 : (s.idx + 1) % s.candidates.length;
            return { ...s, idx: next };
          })
        : prev
    );
  }
  function ponerTodas(modo: "foto" | "clip") {
    setSlides((prev) =>
      prev
        ? prev.map((s) => (modo === "foto" ? { ...s, idx: -1 } : { ...s, idx: s.candidates.length ? Math.max(s.idx, 0) : -1 }))
        : prev
    );
  }
  function usarFoto(i: number) {
    setSlides((prev) => (prev ? prev.map((s, j) => (j === i ? { ...s, idx: -1 } : s)) : prev));
  }

  async function generarVideo() {
    if (!slides) return;
    setError("");
    setResultUrl("");
    setResultBlob(null);
    setCoverUrl("");
    setNotas([]);
    setGenerando(true);
    setPct(0);
    progRef.current = { seg: 0, total: slides.length + 1 };
    try {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const { toBlobURL } = await import("@ffmpeg/util");
      let ffmpeg = ffmpegRef.current as InstanceType<typeof FFmpeg> | null;
      if (!ffmpeg) {
        ffmpeg = new FFmpeg();
        ffmpeg.on("progress", ({ progress }) => {
          const { seg, total } = progRef.current;
          // Con zoompan (imagen de 1 fotograma) ffmpeg informa de progresos absurdos (negativos): se acota a 0-1.
          const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
          setPct(Math.min(99, Math.round(((seg + p) / total) * 100)));
        });
        try {
          await ffmpeg.load({
            coreURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, "text/javascript"),
            wasmURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, "application/wasm"),
          });
        } catch {
          throw new Error("No se pudo cargar el motor de vídeo (~30 MB). Revisa la conexión y vuelve a pulsar.");
        }
        ffmpegRef.current = ffmpeg;
        segSigRef.current = {};
      }
      const ff = ffmpeg;
      // Fotos del artículo: cada diapositiva usa la de su sección (o la portada).
      const imgUrls = Array.from(new Set(fotosPool.filter(Boolean) as string[]));
      const cargadas = await Promise.all(imgUrls.map(cargarBitmap));
      const bitmapPorUrl = new Map<string, ImageBitmap>();
      imgUrls.forEach((u, k) => {
        if (cargadas[k]) bitmapPorUrl.set(u, cargadas[k]!);
      });
      const bitmaps = Array.from(bitmapPorUrl.values());

      // Descargar el clip elegido de cada diapositiva (el que usa foto -> null).
      setFase("Descargando vídeos de fondo…");
      const clips = await Promise.all(
        slides.map((s) => (s.idx >= 0 && s.candidates[s.idx] ? proxyBytes(s.candidates[s.idx]) : Promise.resolve(null)))
      );
      const dur = String(segDur);
      const frames = segDur * 30;
      const CROP = "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280";
      // Animación del texto: funde el bloque (alpha) y lo sube ~40px en 0.4s. La
      // primera diapositiva sale sin animar para que su primer fotograma ya lleve
      // el gancho (así sirve de portada en TikTok).
      const ovChain = (i: number) =>
        animar && i > 0
          ? "[1:v]format=yuva420p,fade=t=in:st=0:d=0.4:alpha=1[ov];[v][ov]overlay=0:'if(lt(t,0.4),40-100*t,0)'[o]"
          : "[v][1:v]overlay=0:0[o]";
      // Cola común de codificación de cada segmento.
      const salida = (i: number) =>
        ["-map", "[o]", "-an", "-t", dur, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", `seg${i}.mp4`];
      // exec NO lanza si ffmpeg falla: devuelve el código de salida.
      const ejecutar = async (args: string[]) => {
        const rc = await ff.exec(args);
        if (rc !== 0) throw new Error(`ffmpeg ${rc}`);
      };
      const borrar = async (nombres: string[]) => {
        for (const n of nombres) {
          try { await ff.deleteFile(n); } catch { /* no existía */ }
        }
      };
      const montarClip = async (i: number) => {
        await ff.writeFile(`clip${i}.mp4`, clips[i]!);
        await ejecutar([
          "-ss", "0", "-t", dur, "-i", `clip${i}.mp4`,
          "-loop", "1", "-i", `ov${i}.png`,
          "-filter_complex", `[0:v]${CROP},setpts=PTS-STARTPTS,fps=30[v];${ovChain(i)}`,
          ...salida(i),
        ]);
      };
      const montarFoto = async (i: number, conZoom: boolean) => {
        const u = fotoUrl(slides[i].foto);
        const bmp = (u && bitmapPorUrl.get(u)) || (bitmaps.length ? bitmaps[i % bitmaps.length] : null);
        await ff.writeFile(`bg${i}.png`, await pintarFondo(bmp, conZoom));
        if (conZoom) {
          // Zoom lento hacia dentro y hacia fuera, alternando para dar variedad.
          const z = i % 2 === 0 ? `1+0.12*on/${frames}` : `1.12-0.12*on/${frames}`;
          await ejecutar([
            "-i", `bg${i}.png`,
            "-loop", "1", "-i", `ov${i}.png`,
            "-filter_complex",
            `[0:v]zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=30[v];${ovChain(i)}`,
            ...salida(i),
          ]);
        } else {
          await ejecutar([
            "-loop", "1", "-t", dur, "-i", `bg${i}.png`,
            "-loop", "1", "-i", `ov${i}.png`,
            "-filter_complex", `[0:v]${CROP},fps=30[v];${ovChain(i)}`,
            ...salida(i),
          ]);
        }
      };

      const incidencias: string[] = [];
      for (let i = 0; i < slides.length; i++) {
        progRef.current.seg = i;
        // Firma de la diapositiva: si no ha cambiado desde el último montaje, se reutiliza.
        const quiereClip = slides[i].idx >= 0 && !!slides[i].candidates[slides[i].idx];
        const sig = [
          slides[i].text, quiereClip ? `c:${slides[i].candidates[slides[i].idx]}` : `p:${fotoUrl(slides[i].foto)}`,
          dur, escala, animar, zoom, i === slides.length - 1, i === 0, i % 2,
        ].join("|");
        if (segSigRef.current[i] === sig) continue;
        delete segSigRef.current[i];

        setFase(`Montando diapositiva ${i + 1} de ${slides.length}…`);
        try {
          await ff.writeFile(`ov${i}.png`, await pintarOverlay(slides[i].text, i, slides.length, escala));
          if (quiereClip && !clips[i]) incidencias.push(`Diapositiva ${i + 1}: no se pudo descargar el clip; se usó la foto`);
          let hecho = false;
          if (clips[i]) {
            try { await montarClip(i); hecho = true; }
            catch (e) {
              console.error("[tiktok] clip", i, e);
              incidencias.push(`Diapositiva ${i + 1}: el clip falló al montarse; se usó la foto`);
            }
          }
          if (!hecho) {
            try { await montarFoto(i, zoom); }
            catch (e) {
              if (!zoom) throw e;
              console.error("[tiktok] zoom", i, e);
              incidencias.push(`Diapositiva ${i + 1}: el zoom falló; sale sin movimiento`);
              await montarFoto(i, false);
            }
          }
          segSigRef.current[i] = sig;
        } catch (e) {
          console.error("[tiktok] diapositiva", i, e);
          throw new Error(`Falló la diapositiva ${i + 1}. Pulsa de nuevo «Generar vídeo»: solo se rehacen las que faltan. Si vuelve a fallar, pon foto en esa diapositiva o acórtale el texto.`);
        } finally {
          // Libera memoria del navegador: lo que ya está en el segmento no hace falta.
          await borrar([`ov${i}.png`, `bg${i}.png`, `clip${i}.mp4`]);
        }
      }
      setNotas(incidencias);
      progRef.current.seg = slides.length;
      setFase("Uniendo el vídeo…");
      const list = slides.map((_, i) => `file 'seg${i}.mp4'`).join("\n") + "\n";
      await ff.writeFile("list.txt", new TextEncoder().encode(list));
      await ejecutar(["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "out.mp4"]);

      const data = (await ff.readFile("out.mp4")) as Uint8Array;
      const blob = new Blob([data as unknown as BlobPart], { type: "video/mp4" });
      // Portada: un fotograma de la primera diapositiva (lleva ya el gancho escrito).
      try {
        await ejecutar(["-ss", "0.3", "-i", "out.mp4", "-frames:v", "1", "cover.png"]);
        const cov = (await ff.readFile("cover.png")) as Uint8Array;
        setCoverUrl(URL.createObjectURL(new Blob([cov as unknown as BlobPart], { type: "image/png" })));
      } catch (e) {
        console.error("[tiktok] portada", e);
        setCoverUrl("");
      }
      await borrar(["out.mp4", "list.txt", "cover.png"]);
      setResultBlob(blob);
      setResultUrl(URL.createObjectURL(blob));
      setPct(100);
    } catch (e) {
      console.error("[tiktok]", e);
      const msg = e instanceof Error ? e.message : "";
      setError(
        msg.startsWith("Falló la diapositiva") || msg.startsWith("No se pudo cargar el motor")
          ? msg
          : "No se pudo generar el vídeo. Prueba en el PC o con menos diapositivas."
      );
    } finally {
      setGenerando(false);
      setFase("");
    }
  }

  function descargar() {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download = `tiktok-${article.slug}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  async function compartir() {
    if (!resultBlob) return;
    const file = new File([resultBlob], `tiktok-${article.slug}.mp4`, { type: "video/mp4" });
    const nav = navigator as Navigator & { canShare?: (d?: unknown) => boolean };
    if (nav.canShare && nav.canShare({ files: [file] })) {
      try { await nav.share({ files: [file] } as ShareData); } catch { /* cancelado */ }
    } else descargar();
  }
  function descargarPortada() {
    if (!coverUrl) return;
    const a = document.createElement("a");
    a.href = coverUrl;
    a.download = `portada-${article.slug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  async function guardarVideo() {
    if (!resultBlob) return;
    setGuardando(true);
    setError("");
    try {
      const res = await fetch("/api/admin/articulos/tiktok-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: article.slug, guardar: true }),
      });
      const info = await res.json();
      if (!res.ok) throw new Error(info.error || "Error preparando el guardado");
      const { createClient } = await import("@supabase/supabase-js");
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const { error: upErr } = await sb.storage
        .from(info.bucket)
        .uploadToSignedUrl(info.path, info.token, resultBlob, { contentType: "video/mp4" });
      if (upErr) throw upErr;
      setGuardado({ url: `${info.publicUrl}?v=${Date.now()}`, fecha: new Date().toISOString() });
    } catch (e) {
      setError("No se pudo guardar el vídeo: " + (e instanceof Error ? e.message : "error"));
    } finally {
      setGuardando(false);
    }
  }
  async function hacerQR() {
    if (!resultBlob) return;
    setQrBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/articulos/tiktok-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: article.slug }),
      });
      const info = await res.json();
      if (!res.ok) throw new Error(info.error || "Error preparando la subida");
      const { createClient } = await import("@supabase/supabase-js");
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const { error: upErr } = await sb.storage
        .from(info.bucket)
        .uploadToSignedUrl(info.path, info.token, resultBlob, { contentType: "video/mp4" });
      if (upErr) throw upErr;
      const QRCode = (await import("qrcode")).default;
      const dataUrl = await QRCode.toDataURL(info.publicUrl, { width: 240, margin: 1 });
      setQrUrl(info.publicUrl);
      setQrData(dataUrl);
    } catch (e) {
      setError("No se pudo crear el QR: " + (e instanceof Error ? e.message : "error"));
    } finally {
      setQrBusy(false);
    }
  }

  async function copiar(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiado(label);
      setTimeout(() => setCopiado(""), 1500);
    } catch { /* noop */ }
  }

  const captionCompleto = `${caption}\n\n${hashtags.join(" ")}`;

  return (
    <div className="articulos-preview-modal" onClick={onClose}>
      <div className="articulos-preview-modal-inner" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="articulos-preview-close" onClick={onClose}>Cerrar ✕</button>
        <div style={{ padding: 20, fontFamily: "Inter, Arial, sans-serif" }}>
          <h3 style={{ margin: "0 0 4px", fontSize: 18 }}>🎵 TikTok del artículo</h3>
          <p style={{ margin: "0 0 10px", fontSize: 13, color: "#6b7280" }}>{article.h1}</p>
          <label style={{ fontSize: 12, color: "#6b7280", fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 14 }}>
            Tipo de artículo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as "trafico" | "afiliado")} style={{ padding: 6, borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13, background: "#fff" }}>
              <option value="trafico">Tráfico (guía útil)</option>
              <option value="afiliado">Afiliado (recomendación)</option>
            </select>
          </label>
          <label style={{ fontSize: 12, color: "#6b7280", fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 14, marginLeft: 12 }}>
            Idioma del guion
            <select value={lang} onChange={(e) => setLang(e.target.value as "auto" | "es" | "en")} style={{ padding: 6, borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13, background: "#fff" }}>
              <option value="auto">Auto (según el artículo)</option>
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
          </label>

          {guardado && !resultUrl && (
            <div style={{ background: "#ecfdf5", border: "1px solid #6ee7b7", borderRadius: 8, padding: "8px 10px", marginBottom: 12, fontSize: 12, color: "#065f46", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <span>💾 Este artículo ya tiene vídeo guardado{guardado.fecha ? ` (${new Date(guardado.fecha).toLocaleDateString("es-ES")})` : ""}.</span>
              <a href={guardado.url} target="_blank" rel="noopener" style={{ color: "#047857", fontWeight: 600 }}>Ver / descargar</a>
              <button type="button" className="btn-ghost btn-mini" onClick={() => copiar("vurl", guardado.url)}>
                {copiado === "vurl" ? "Copiado ✓" : "Copiar enlace"}
              </button>
            </div>
          )}

          {!slides ? (
            <button type="button" className="btn-primary" onClick={generarGuion} disabled={loadingScript}>
              {loadingScript ? "Generando guion…" : "1. Generar guion + copy"}
            </button>
          ) : (
            <>
              <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 10, padding: 14, marginBottom: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#6b7280", marginBottom: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span>Diapositivas — edita la letra y elige foto del artículo o clip de fondo</span>
                  <button type="button" className="btn-ghost btn-mini" onClick={() => ponerTodas("foto")}>🖼 Todas con foto</button>
                  <button type="button" className="btn-ghost btn-mini" onClick={() => ponerTodas("clip")} disabled={buscandoClips}>🎬 Todas con clip</button>
                </div>
                {avisos.length > 0 && (
                  <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 8, padding: "8px 10px", margin: "0 0 8px", fontSize: 12, color: "#92400e" }}>
                    Revisa antes de publicar: {avisos.join("; ")}.
                  </div>
                )}
                {slides.map((s, i) => {
                  const clip = s.idx >= 0 ? s.candidates[s.idx] : null;
                  return (
                    <div key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderTop: i ? "1px solid #eee" : "none" }}>
                      <div style={{ flex: "0 0 90px" }}>
                        {clip ? (
                          <video
                            key={clip}
                            src={proxy(clip)}
                            muted
                            loop
                            autoPlay
                            playsInline
                            style={{ width: 90, height: 160, objectFit: "cover", borderRadius: 8, background: "#000", display: "block" }}
                          />
                        ) : (
                          fotoUrl(s.foto) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={fotoUrl(s.foto)!} alt="" style={{ width: 90, height: 160, objectFit: "cover", borderRadius: 8, display: "block", background: "#000" }} />
                          ) : (
                            <div style={{ width: 90, height: 160, borderRadius: 8, background: "linear-gradient(135deg,#1f2937,#ea6a12)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 11, textAlign: "center", padding: 6 }}>
                              Sin foto
                            </div>
                          )
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 11, color: "#9ca3af" }}>Diapositiva {i + 1}</span>
                        <textarea
                          value={s.text}
                          onChange={(e) => setSlideText(i, e.target.value)}
                          rows={2}
                          style={{ display: "block", width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #d1d5db", fontSize: 14, fontWeight: 600, resize: "vertical" }}
                        />
                        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
                          {s.candidates.length > 0 ? (
                            <>
                              <button type="button" className="btn-ghost btn-mini" onClick={() => otroClip(i)}>
                                ↻ Otro clip{clip ? ` (${s.idx + 1}/${s.candidates.length})` : ""}
                              </button>
                              {clip ? (
                                <button type="button" className="btn-ghost btn-mini" onClick={() => usarFoto(i)}>🖼 Usar foto</button>
                              ) : (
                                <button type="button" className="btn-ghost btn-mini" onClick={() => otroClip(i)}>🎬 Usar vídeo</button>
                              )}
                            </>
                          ) : (
                            <span style={{ fontSize: 11, color: "#9ca3af" }}>{buscandoClips ? "Buscando clips…" : "Sin clip · usará foto"}</span>
                          )}
                          {s.broll && <span style={{ fontSize: 11, color: "#cbd5e1" }}>🎬 {s.broll}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div style={{ fontSize: 12, fontWeight: 600, color: "#6b7280", margin: "12px 0 6px" }}>Copy + hashtags</div>
                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={2}
                  style={{ display: "block", width: "100%", padding: 6, borderRadius: 6, border: "1px solid #d1d5db", fontSize: 14, resize: "vertical" }}
                />
                <p style={{ margin: "6px 0 10px", fontSize: 13, color: "#2563eb" }}>{hashtags.join(" ")}</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn-ghost btn-mini" onClick={() => copiar("copy", captionCompleto)}>
                    {copiado === "copy" ? "Copiado ✓" : "Copiar copy + hashtags"}
                  </button>
                  <button type="button" className="btn-ghost btn-mini" onClick={() => copiar("url", url)}>
                    {copiado === "url" ? "Copiado ✓" : "Copiar enlace del blog"}
                  </button>
                  <button type="button" className="btn-ghost btn-mini" onClick={generarGuion} disabled={loadingScript}>
                    {loadingScript ? "…" : "↻ Regenerar guion"}
                  </button>
                </div>
              </div>

              {!resultUrl && (
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
                  <label style={{ fontSize: 12, color: "#6b7280", fontWeight: 500 }}>
                    Duración por diapositiva
                    <select value={segDur} onChange={(e) => setSegDur(Number(e.target.value))} disabled={generando} style={{ display: "block", marginTop: 4, padding: 8, borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13, background: "#fff" }}>
                      <option value={2}>2 s (ágil)</option>
                      <option value={3}>3 s</option>
                      <option value={4}>4 s</option>
                      <option value={5}>5 s (pausado)</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: "#6b7280", fontWeight: 500 }}>
                    Tamaño de letra
                    <select value={escala} onChange={(e) => setEscala(Number(e.target.value))} disabled={generando} style={{ display: "block", marginTop: 4, padding: 8, borderRadius: 6, border: "1px solid #d1d5db", fontSize: 13, background: "#fff" }}>
                      <option value={0.85}>Pequeña</option>
                      <option value={1}>Mediana</option>
                      <option value={1.2}>Grande</option>
                      <option value={1.4}>Enorme</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: "#374151", fontWeight: 500, display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={animar} onChange={(e) => setAnimar(e.target.checked)} disabled={generando} />
                    Animar la letra (aparece en cada cambio)
                  </label>
                  <label style={{ fontSize: 12, color: "#374151", fontWeight: 500, display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={zoom} onChange={(e) => setZoom(e.target.checked)} disabled={generando} />
                    Zoom lento en las fotos
                  </label>
                  <span style={{ fontSize: 11, color: "#9ca3af" }}>
                    Total ≈ {slides.length * segDur}s
                  </span>
                </div>
              )}
              {!resultUrl && (
                <button type="button" className="btn-primary" onClick={generarVideo} disabled={generando || buscandoClips}>
                  {generando ? `${fase || "Generando…"} ${pct}%` : buscandoClips ? "Buscando clips…" : "2. Generar vídeo 9:16"}
                </button>
              )}
              {generando && (
                <p style={{ fontSize: 11, color: "#9ca3af", marginTop: 8 }}>
                  La primera vez descarga el motor de vídeo (~30 MB) y procesa cada clip. Puede tardar 1-2 min; no cierres esta ventana.
                </p>
              )}
            </>
          )}

          {error && <p style={{ fontSize: 13, color: "#b91c1c", background: "#fef2f2", padding: 10, borderRadius: 8, marginTop: 12 }}>{error}</p>}

          {resultUrl && (
            <div style={{ marginTop: 16 }}>
              <video src={resultUrl} controls playsInline style={{ width: "100%", maxWidth: 240, borderRadius: 10, display: "block", background: "#000" }} />
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button type="button" className="btn-primary" onClick={compartir}>📲 Compartir a TikTok</button>
                <button type="button" className="btn-ghost" onClick={descargar}>⬇️ Descargar</button>
                <button type="button" className="btn-ghost" onClick={guardarVideo} disabled={guardando}>
                  {guardando ? "Guardando…" : guardado ? "💾 Guardar de nuevo" : "💾 Guardar en el artículo"}
                </button>
                {coverUrl && <button type="button" className="btn-ghost" onClick={descargarPortada}>🖼 Portada (PNG)</button>}
                <button type="button" className="btn-ghost" onClick={hacerQR} disabled={qrBusy}>
                  {qrBusy ? "Subiendo…" : "📱 QR para el móvil"}
                </button>
                <button type="button" className="btn-ghost" onClick={() => { setResultUrl(""); setResultBlob(null); setQrData(""); setQrUrl(""); }}>✎ Editar y rehacer</button>
              </div>

              {qrData && (
                <div style={{ marginTop: 12, padding: 14, background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 10, textAlign: "center" }}>
                  <img src={qrData} alt="QR del vídeo" style={{ width: 200, height: 200 }} />
                  <p style={{ fontSize: 12, color: "#374151", margin: "8px 0 4px", fontWeight: 600 }}>
                    Escanéalo con la cámara del móvil
                  </p>
                  <p style={{ fontSize: 11, color: "#6b7280", margin: 0 }}>
                    Se abre el vídeo → mantén pulsado para guardarlo en la galería → súbelo a TikTok con el audio en tendencia.
                  </p>
                  <a href={qrUrl} target="_blank" rel="noopener" style={{ fontSize: 11, color: "#2563eb", wordBreak: "break-all" }}>{qrUrl}</a>
                </div>
              )}

              {notas.length > 0 && (
                <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 8, padding: "8px 10px", marginTop: 10, fontSize: 12, color: "#92400e" }}>
                  Incidencias del montaje: {notas.join("; ")}.
                </div>
              )}
              {guardado && (
                <p style={{ fontSize: 12, color: "#065f46", margin: "10px 0 0" }}>
                  💾 Guardado para este artículo: <a href={guardado.url} target="_blank" rel="noopener" style={{ color: "#047857", fontWeight: 600 }}>ver / descargar</a>
                </p>
              )}
              <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 10, padding: 12, marginTop: 12, fontSize: 12, color: "#374151" }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>Para publicar (TikTok / Instagram Reels)</div>
                <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                  <li>Sube el vídeo (compartir, descargar o QR). Sale sin audio a propósito.</li>
                  <li>Elige la portada: la primera diapositiva ya lleva el gancho; también tienes el PNG.</li>
                  <li>Añade el audio en tendencia y pega el copy + hashtags (botón de arriba).</li>
                  <li>Pon el enlace del blog en tu bio.</li>
                </ol>
                {tipo === "afiliado" && (
                  <p style={{ margin: "8px 0 0", color: "#92400e" }}>
                    Artículo de afiliado: activa también el interruptor de contenido promocional de la plataforma además del #publi.
                  </p>
                )}
                <p style={{ margin: "8px 0 0", color: "#6b7280" }}>
                  La publicación directa desde aquí necesita aprobación de TikTok y Meta para su API; por ahora es manual.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
