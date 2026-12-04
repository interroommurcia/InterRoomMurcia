/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Chromium y puppeteer-core deben resolverse en runtime en el serverless
  // de Vercel. Si Next los mete en el bundle, el binario no se encuentra y
  // la generación del PDF del contrato falla.
  // Usamos @sparticuz/chromium-min, que descarga el pack (binario + shared
  // libs) desde GitHub Releases en runtime, así que ya NO necesitamos
  // bundelar bin/*.br via outputFileTracingIncludes.
  experimental: {
    serverComponentsExternalPackages: ["@sparticuz/chromium-min", "puppeteer-core"],
    // @react-pdf/renderer carga las fuentes estándar de pdfkit (Helvetica, etc.)
    // con un require dinámico que el file-tracing de Next no detecta, así que en
    // el serverless de Vercel faltan los .cjs/.afm y la factura peta con
    // "Cannot find module .../pdfkit/js/standard-fonts/Helvetica.cjs".
    // Los forzamos al bundle de todas las funciones de /api.
    outputFileTracingIncludes: {
      "/api/**/*": [
        "./node_modules/pdfkit/js/standard-fonts/**/*",
        "./node_modules/pdfkit/js/data/**/*",
      ],
    },
  },
  // Reverse proxy de PostHog: los eventos salen por nuestro propio dominio
  // (/ingest/*) en vez de eu.i.posthog.com, así los bloqueadores de anuncios
  // (Brave, Safari/Firefox con anti-tracking, uBlock) no pueden cortarlos y
  // no perdemos visitas. EU cloud → assets en eu-assets, resto en eu.i.
  skipTrailingSlashRedirect: true,
  // El dominio *.vercel.app sirve el mismo sitio → contenido duplicado para
  // Google. Lo redirigimos 301 al dominio real para que no compita en SEO.
  // Solo afecta al alias de producción; los previews (…-git-….vercel.app) no.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "inter-room-murcia.vercel.app" }],
        destination: "https://www.interroommurcia.com/:path*",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: "https://eu-assets.i.posthog.com/static/:path*" },
      { source: "/ingest/:path*", destination: "https://eu.i.posthog.com/:path*" },
      { source: "/ingest/flags", destination: "https://eu.i.posthog.com/flags" },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "zdbfgpzympplsufmzwtt.supabase.co",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
 
