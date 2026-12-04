// Fuente unica de la URL publica del sitio (metadataBase, sitemap, robots,
// canonical). Host canonico: www.interroommurcia.com. El dominio sin www
// redirige (308) a www, así que el sitemap NUNCA debe declarar el dominio sin
// www: Google lo marca como "página con redirección". Para cambiarlo basta
// NEXT_PUBLIC_SITE_URL en Vercel.
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.interroommurcia.com";
