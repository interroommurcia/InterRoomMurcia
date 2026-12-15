// Banco de fotos REALES para la portada automática de los artículos.
// Viven en Supabase Storage: blog-imagenes/banco/<nombre>.webp (miniatura en banco/thumb/).
// El NOMBRE del archivo decide cuándo se usa: «murcia» o «cartagena», y
// «ayuntamiento» (trámites) o «paisaje» (el resto).
import type { SupabaseClient } from "@supabase/supabase-js";

export const BUCKET = "blog-imagenes";
export const CARPETA = "banco";

export type FotoBanco = { nombre: string; url: string; thumb: string };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function nombreDeFoto(original: string): string {
  return norm(original.replace(/\.[^.]+$/, "")).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "foto";
}

export async function listarBanco(db: SupabaseClient): Promise<FotoBanco[]> {
  const { data, error } = await db.storage.from(BUCKET).list(CARPETA, { limit: 500, sortBy: { column: "name", order: "asc" } });
  if (error) throw new Error(error.message);
  const url = (p: string) => db.storage.from(BUCKET).getPublicUrl(p).data.publicUrl;
  return (data ?? [])
    .filter((f) => f.name.endsWith(".webp"))
    .map((f) => ({ nombre: f.name, url: url(`${CARPETA}/${f.name}`), thumb: url(`${CARPETA}/thumb/${f.name}`) }));
}

type Texto = { slug: string; keyword?: string | null; h1?: string | null; intro?: string | null };

const TRAMITE = /empadron|padron|ayuntamiento|tramite|\bnie\b|\btie\b|extranjer|registro|impuesto|hacienda|beca|ayuda|subvencion|certificado/;

// Puntúa cada foto contra el artículo y, a igualdad, elige la menos usada.
export function elegirFoto(fotos: FotoBanco[], art: Texto, usos: Map<string, number>): FotoBanco | null {
  if (!fotos.length) return null;
  const titulo = norm(`${art.keyword ?? ""} ${art.h1 ?? ""}`);
  const todo = `${titulo} ${norm(art.intro ?? "")}`;
  const ciudad = /cartagena|upct/.test(titulo) ? "cartagena" : "murcia";
  // Solo título y keyword: en la intro «ayuda» sale siempre («InterRoom ayuda a…»).
  const tipo = TRAMITE.test(titulo) ? "ayuntamiento" : "paisaje";

  const semilla = [...art.slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const orden = fotos
    .map((f, i) => {
      const n = f.nombre;
      let puntos = 0;
      if (n.includes(ciudad)) puntos += 4;
      else if (n.includes("murcia") || n.includes("cartagena")) puntos -= 4;
      if (n.includes(tipo)) puntos += 2;
      return { f, puntos, usos: usos.get(f.url) ?? 0, azar: (semilla + i * 2654435761) >>> 0 };
    })
    .sort((a, b) => b.puntos - a.puntos || a.usos - b.usos || a.azar - b.azar);

  // Entre las del mismo nivel de ciudad, mejor una sin repetir aunque no sea del tipo.
  const mejor = orden[0];
  if (mejor.usos > 0) {
    const libre = orden.find((c) => c.usos === 0 && c.puntos > 0);
    if (libre) return libre.f;
  }
  return mejor.f;
}

export async function usosDePortadas(db: SupabaseClient): Promise<Map<string, number>> {
  const { data } = await db.from("articulos").select("hero_image").not("hero_image", "is", null);
  const usos = new Map<string, number>();
  for (const r of (data ?? []) as Array<{ hero_image: string }>) usos.set(r.hero_image, (usos.get(r.hero_image) ?? 0) + 1);
  return usos;
}
