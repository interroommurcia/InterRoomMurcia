/**
 * Catálogo de la "oficina virtual": qué agentes de IA tiene InterRoom,
 * dónde vive cada uno y qué sabe hacer. Fuente única de verdad para
 * /admin/oficina. Al añadir un agente nuevo al código, añádelo aquí.
 */

export type Estado = "activo" | "manual" | "pendiente";

export type Agente = {
  nombre: string;
  emoji: string;
  puesto: string;
  modelo: string;
  estado: Estado;
  /** Dónde se activa (texto humano) */
  activacion: string;
  /** Ruta del admin donde se ve su trabajo, si existe */
  enlace?: string;
  /** Fichero que lo implementa */
  codigo: string;
  /** Qué sabe hacer, en frases cortas */
  hace: string[];
  /** Límite o aviso real que conviene tener presente */
  ojo?: string;
};

export type Departamento = {
  nombre: string;
  emoji: string;
  resumen: string;
  agentes: Agente[];
};

export const DEPARTAMENTOS: Departamento[] = [
  {
    nombre: "Atención al cliente",
    emoji: "💬",
    resumen: "Lo único que habla con gente de fuera.",
    agentes: [
      {
        nombre: "Roomi",
        emoji: "🤖",
        puesto: "Chatbot de la web",
        modelo: "claude-haiku-5-5",
        estado: "activo",
        activacion: "Automático: cualquier visitante abre «Habla con Roomi» en la web.",
        enlace: "/admin/chats",
        codigo: "app/api/chat/route.ts",
        hace: [
          "Responde con el catálogo de habitaciones en vivo",
          "Usa la base de conocimiento que le subes en PDF/Word",
          "Pide nombre y contacto cuando hay interés real",
          "Escala a humano y avisa cuando no sabe o le piden una persona",
        ],
        ojo: "Tope de 30 mensajes por IP. Las conversaciones escaladas sin leer salen en el Home del backoffice.",
      },
    ],
  },
  {
    nombre: "Dirección y administración",
    emoji: "🗂️",
    resumen: "Tu mano derecha interna: solo responde por Telegram.",
    agentes: [
      {
        nombre: "Gladis",
        emoji: "👩‍💼",
        puesto: "Asistente de dirección (Telegram)",
        modelo: "claude-sonnet-5-5",
        estado: "activo",
        activacion: "Le escribes por Telegram. Ella decide qué herramientas usar.",
        codigo: "lib/gladis.ts + app/api/telegram",
        hace: [
          "Contabilidad: balance, ingresos del mes, operaciones, detalle de cliente",
          "Facturas: lista pagos facturables y genera la factura",
          "Agenda: anota y consulta tareas, y tareas por trabajador",
          "Clientes: crea, actualiza y busca contactos",
          "Documentos y fotos: los busca y los envía",
          "Contratos: crea el contrato de exclusiva",
          "Informe de rentabilidad y habitaciones libres",
          "Puede preguntarle a Roomi por ti",
        ],
        ojo: "23 herramientas conectadas a Supabase: lo que hace es real, no un borrador. Distingue si le escribes tú (dueño) o un trabajador.",
      },
    ],
  },
  {
    nombre: "Marketing y contenido",
    emoji: "📣",
    resumen: "Cadena completa: texto, nota, arreglo, imágenes, guion y montaje del vídeo.",
    agentes: [
      {
        nombre: "Redactor",
        emoji: "✍️",
        puesto: "Escribe y critica los artículos",
        modelo: "claude-opus-5-5",
        estado: "manual",
        activacion: "Botón «Generar» del admin (sin internet) o Claude Code: «escríbeme un artículo sobre X» (con internet).",
        enlace: "/admin/articulos",
        codigo: "lib/redactor.ts",
        hace: [
          "Un solo agente, una sola voz: escritor de oficio con mano de posicionamiento (Google y buscadores de IA)",
          "Una reflexión de decisión por artículo, sin falsa urgencia",
          "Modo botón: artículo JSON de golpe. Modo Claude Code: contrasta datos en webs oficiales, critica y elige keyword",
        ],
        ojo: "En el botón NO verifica precios ni plazos (marca [verificar]). Para datos que cambian, pídeselo desde Claude Code. La voz se edita solo en lib/redactor.ts.",
      },
      {
        nombre: "Auditor",
        emoji: "🔍",
        puesto: "Pone nota al artículo",
        modelo: "claude-sonnet-5-5",
        estado: "manual",
        activacion: "Botón «Revisar» sobre un artículo ya escrito.",
        enlace: "/admin/articulos",
        codigo: "app/api/admin/articulos/revisar/route.ts",
        hace: [
          "Juzga con la misma vara que escribe el Redactor (lee lib/redactor.ts): si cambias la voz allí, cambia el listón aquí",
          "Manda el GEO: si una IA citaría el artículo y recomendaría a InterRoom. Son los puntos de más peso",
          "Comprueba una lista FIJA de puntos (sí/no) en ocho criterios; la nota es cuántos se cumplen, así que sube al arreglarlos. 10 solo si no falla ninguno",
          "Mide en código lo medible (meta, keyword, nº de secciones y FAQ, palabras, párrafos largos, marca, tics de IA, «[verificar]» sin resolver, datos sin fuente) y no deja que la IA lo opine",
          "La nota la calcula el código; con un fallo importante no pasa de 8,9. Separa lo que arregla la IA de lo que necesita un dato tuyo",
          "Cada fallo cita la frase o sección y dice cómo arreglarlo",
        ],
        ojo: "No navega: no puede confirmar un dato en la web, solo si está respaldado por las fuentes citadas. Para datos que cambian, verifícalos desde Claude Code con el Redactor.",
      },
      {
        nombre: "Corrector",
        emoji: "🩹",
        puesto: "Reescribe para subir la nota",
        modelo: "claude-sonnet-5-5",
        estado: "manual",
        activacion: "Botón «Corregir» después de auditar.",
        enlace: "/admin/articulos",
        codigo: "app/api/admin/articulos/corregir/route.ts",
        hace: [
          "Reescribe con la voz del Redactor y solo lo que falla; lo que ya cumple se queda igual",
          "Conserva los datos verificados (cifras, plazos, direcciones) y la sección «en la práctica»; nunca añade datos nuevos, porque no tiene internet",
          "Mantiene 4 secciones en el mismo orden (las imágenes van ligadas a cada posición); si no lo consigue, no aplica nada",
          "Repite solo revisar y corregir (hasta 5 vueltas, varios minutos) y se queda con la versión de mejor nota",
        ],
        ojo: "Cambia el texto en el editor, no guarda: revisa la vista previa y pulsa «Guardar cambios». Conserva slug, keyword, fuentes e imágenes.",
      },
      {
        nombre: "Guionista TikTok",
        emoji: "🎬",
        puesto: "Convierte artículo en guion",
        modelo: "claude-sonnet-5-5",
        estado: "manual",
        activacion: "Botón de TikTok sobre un artículo publicado.",
        enlace: "/admin/articulos",
        codigo: "app/api/admin/articulos/tiktok/route.ts",
        hace: [
          "Lee el artículo entero (secciones, datos destacados, FAQ, fuentes), no solo el título",
          "4-6 ganchos de máximo 8 palabras; el primero para el scroll y el último invita a leer",
          "Distingue artículo de tráfico y de afiliado (el de afiliado avisa de la publicidad con #publi)",
          "Comparte con el Redactor la lista de tics de IA y la prohibición de urgencia inventada",
          "Valida los límites (palabras, copy, hashtags), reintenta una vez y avisa si algo no cumple",
          "Escribe como nativo en el idioma que le pidas",
        ],
        ojo: "Nunca usa datos marcados [verificar]. Escribe el vídeo en el idioma del artículo (auto), y también en inglés si el artículo está redactado en inglés.",
      },
      {
        nombre: "Ilustrador",
        emoji: "🖼️",
        puesto: "Imágenes del artículo",
        modelo: "FLUX.1-schnell-Free (Together AI)",
        estado: "manual",
        activacion: "Botón de generar imágenes dentro del artículo.",
        enlace: "/admin/articulos",
        codigo: "app/api/admin/articulos/generate-images/route.ts",
        hace: [
          "Portada automática sin IA: al guardar un artículo sin imagen le pone una foto REAL del banco (según ciudad y si es un trámite, repartiendo las menos usadas)",
          "Con el botón, crea con IA la foto de portada y las de las 4 secciones",
          "Estilo fijo: Murcia, luz dorada, terracota, sin texto ni logos",
          "Las convierte a WebP 1280×720 (y miniatura) y las sube a Supabase Storage",
        ],
        ojo: "El único que NO es de Anthropic. Hoy va por Together AI (FLUX gratis, IMAGENES_PROVEEDOR=together en Vercel) con respaldo en Pollinations, avisando en el panel. Gemini (gemini-3.1-flash-lite-image) queda apagado porque su API de imágenes es de pago: se reactiva dejando IMAGENES_PROVEEDOR vacío.",
      },
      {
        nombre: "Montador",
        emoji: "🎞️",
        puesto: "Monta el vídeo del TikTok",
        modelo: "sin IA · ffmpeg.wasm",
        estado: "manual",
        activacion: "Botón de TikTok, después del guion.",
        enlace: "/admin/articulos",
        codigo: "app/admin/articulos/GenerarTikTok.tsx",
        hace: [
          "Usa por defecto la foto del artículo que encaja con cada gancho, con zoom lento; el clip de Pixabay es opcional (por diapositiva o todas a la vez)",
          "Pinta los textos dentro de la zona segura de TikTok y concatena el vídeo 9:16 en tu propio navegador",
          "La primera diapositiva lleva el gancho desde el primer fotograma y se puede descargar como portada",
          "Si una diapositiva falla, lo dice y al reintentar solo rehace las que faltan",
          "Guarda un vídeo por artículo (bucket permanente) y lo recuerda al volver a abrirlo; también da un QR temporal para el móvil",
        ],
        ojo: "El vídeo sale MUDO a propósito (el audio en tendencia lo pones tú al subirlo) y la publicación es manual: la API de TikTok/Meta exige aprobar la app. El QR dura 7 días; el vídeo guardado no caduca.",
      },
    ],
  },
  {
    nombre: "Propiedades",
    emoji: "🏠",
    resumen: "Redacta las fichas por ti, incluso mirando las fotos.",
    agentes: [
      {
        nombre: "Descriptor de fotos",
        emoji: "📸",
        puesto: "Descripción a partir de imágenes",
        modelo: "claude-sonnet-5-5",
        estado: "manual",
        activacion: "Al dar de alta/editar un piso del catálogo con fotos.",
        enlace: "/admin/pisos",
        codigo: "app/api/admin/generar-descripcion/route.ts",
        hace: [
          "Mira hasta 8 fotos y escribe la descripción comercial en un párrafo",
          "Sigue las reglas comunes de lib/descripcion-voz.ts: nada que no esté en los datos o las fotos",
        ],
        ojo: "La descripción admite 2000 caracteres; si pegas un texto más largo se corta.",
      },
      {
        nombre: "Descriptor de ficha",
        emoji: "🗒️",
        puesto: "Descripción desde los datos",
        modelo: "claude-sonnet-5-5",
        estado: "manual",
        activacion: "Botón de descripción IA dentro de la propiedad.",
        enlace: "/admin/propiedades",
        codigo: "app/api/admin/propiedades/[id]/descripcion-ia/route.ts",
        hace: [
          "Usa los datos de la propiedad y hasta 8 fotos, en bloques con emojis",
          "Al publicar una habitación mira sus fotos y usa su precio; en «Por habitaciones» no pone precio",
          "Sigue las reglas comunes de lib/descripcion-voz.ts",
        ],
        ojo: "Revisa la ubicación antes de publicar: usa la dirección que haya en la ficha.",
      },
    ],
  },
  {
    nombre: "Conocimiento",
    emoji: "🧠",
    resumen: "Lo que sabe Roomi lo carga este.",
    agentes: [
      {
        nombre: "Lector de documentos",
        emoji: "📄",
        puesto: "PDF/Word → base de conocimiento",
        modelo: "claude-sonnet-4-6",
        estado: "manual",
        activacion: "Subiendo un PDF o Word en la sección de chats.",
        enlace: "/admin/chats",
        codigo: "app/api/admin/chat-pdf/route.ts",
        hace: ["Extrae el texto y lo deja listo como conocimiento de Roomi"],
        ojo: "Máximo 4 MB por archivo. Solo PDF y .docx.",
      },
    ],
  },
];

/** Tareas automáticas que corren solas y NO gastan IA. */
export const AUTOMATISMOS = [
  { path: "/api/cron/refresh-articulos", cuando: "día 1 de cada mes, 09:00", que: "Refresca los artículos del blog" },
  { path: "/api/cron/generar-mensualidades", cuando: "día 1 de cada mes, 06:00", que: "Crea las mensualidades de alquiler" },
  { path: "/api/cron/generar-facturas-borrador", cuando: "días 5 a 7, 08:00", que: "Prepara los borradores de factura del mes" },
  { path: "/api/cron/cleanup-chats", cuando: "cada día, 03:00", que: "Limpia conversaciones viejas de Roomi" },
  { path: "/api/cron/cleanup-leads", cuando: "cada día, 05:00", que: "Limpia leads caducados" },
  { path: "/api/cron/cleanup-contratos", cuando: "cada día, 04:00", que: "Purga la papelera de contratos (90 días)" },
  { path: "/api/cron/cleanup-tiktok-videos", cuando: "cada día, 02:00", que: "Borra vídeos de TikTok temporales" },
  { path: "/api/cron/cleanup-facturas", cuando: "2 de enero, 03:00", que: "Archiva facturas fuera del plazo de conservación" },
];

/** Trabajo que hoy no hace ningún agente: lo haces tú a mano. */
export const SIN_CUBRIR = [
  "Contactar leads (llamada o WhatsApp): ningún agente lo hace.",
  "Publicar en redes: el guion se genera, pero subir el vídeo es manual.",
  "Captación de casas: la hoja de ruta es tuya, sin IA detrás.",
  "Revisar/categorizar la contabilidad: solo consultas vía Gladis.",
];

export function totalAgentes() {
  return DEPARTAMENTOS.reduce((n, d) => n + d.agentes.length, 0);
}

export function modelosUsados() {
  const s = new Set<string>();
  for (const d of DEPARTAMENTOS) for (const a of d.agentes) s.add(a.modelo);
  return [...s];
}
