import "server-only";

// Envío automático por WhatsApp Business (Cloud API de Meta).
// PREPARADO: sin WHATSAPP_TOKEN y WHATSAPP_PHONE_NUMBER_ID no envía nada y
// devuelve { enviado: false, motivo: "sin_configurar" }, así el resto del flujo
// (aprobar facturas, subir documentos) funciona igual mientras tanto.
//
// Meta solo deja iniciar conversación con PLANTILLAS aprobadas. Plantilla
// esperada para facturas (categoría "Utility", idioma es), nombre por defecto
// "factura_disponible", con 4 variables de cuerpo:
//   Hola {{1}}, ya tienes disponible tu factura {{2}} de {{3}} ({{4}}).
//   Puedes verla y descargarla en tu panel de InterRoom.

export type ResultadoWhatsapp = { enviado: boolean; motivo?: string; id?: string };

// Deja el número en formato internacional sin "+": 34612345678.
export function normalizarTelefono(tel: string | null | undefined): string | null {
  if (!tel) return null;
  let d = tel.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9 && /^[6789]/.test(d)) d = `34${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

export function whatsappConfigurado(): boolean {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function enviarPlantillaWhatsapp(
  telefono: string | null | undefined,
  plantilla: string,
  parametros: string[],
  idioma = "es",
): Promise<ResultadoWhatsapp> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { enviado: false, motivo: "sin_configurar" };
  const to = normalizarTelefono(telefono);
  if (!to) return { enviado: false, motivo: "telefono_invalido" };

  const version = process.env.WHATSAPP_API_VERSION || "v21.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: plantilla,
          language: { code: idioma },
          components: parametros.length
            ? [{ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) }]
            : [],
        },
      }),
    });
    const json = (await res.json().catch(() => null)) as { messages?: { id: string }[]; error?: { message?: string } } | null;
    if (!res.ok) return { enviado: false, motivo: json?.error?.message || `http_${res.status}` };
    return { enviado: true, id: json?.messages?.[0]?.id };
  } catch (e: unknown) {
    return { enviado: false, motivo: e instanceof Error ? e.message : "error_red" };
  }
}

const eur = (n: number) =>
  `${n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })} €`;

export async function avisarFacturaDisponible(input: {
  telefono: string | null;
  nombre: string;
  numero: string;
  periodo: string;
  total: number;
}): Promise<ResultadoWhatsapp> {
  const plantilla = process.env.WHATSAPP_PLANTILLA_FACTURA || "factura_disponible";
  const nombre = input.nombre.split(" ")[0] || input.nombre;
  return enviarPlantillaWhatsapp(input.telefono, plantilla, [nombre, input.numero, input.periodo, eur(input.total)]);
}
