import { getSupabaseAdmin } from "../supabaseAdmin";
import { EMISOR, IVA_PCT } from "./emisor";
import { calcularTotales } from "./calculo";
import { renderFacturaPdf } from "./pdf";
import { setUltimoNumero } from "./numeracion";
import type { Factura, NuevaFacturaInput } from "./tipos";

const BUCKET = "facturas";

function sanitize(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
}

// Nombre de archivo pedido: mes-año y DNI del cliente. Se añade el número de
// factura saneado para que dos facturas del mismo cliente y mes no colisionen.
function nombreArchivo(input: { fecha: string; cliente_nif?: string | null; numero: string }): string {
  const d = new Date(input.fecha);
  const mesAnio = `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
  const dni = sanitize(input.cliente_nif || "sin-dni");
  const num = sanitize(input.numero);
  return `${mesAnio}_${dni}_${num}.pdf`;
}

export function rowToFactura(r: Record<string, unknown>): Factura {
  return {
    ...(r as Factura),
    numero: (r.numero as string | null) ?? "",
    estado: r.estado === "borrador" ? "borrador" : "emitida",
    emitida_at: (r.emitida_at as string | null) ?? null,
    notificada_at: (r.notificada_at as string | null) ?? null,
    base: Number(r.base),
    iva_pct: Number(r.iva_pct),
    iva_importe: Number(r.iva_importe),
    irpf_pct: Number(r.irpf_pct),
    irpf_importe: Number(r.irpf_importe),
    total: Number(r.total),
    lineas: (r.lineas as Factura["lineas"]) ?? [],
    cobrada: Boolean(r.cobrada),
    cobrada_fecha: (r.cobrada_fecha as string | null) ?? null,
  };
}

export async function crearFactura(input: NuevaFacturaInput): Promise<Factura> {
  const admin = getSupabaseAdmin();
  const ivaPct = input.iva_pct ?? IVA_PCT;
  const irpfPct = input.irpf_pct ?? (input.es_empresa ? 15 : 0);
  const { base, iva_importe, irpf_importe, total } = calcularTotales(input.lineas, ivaPct, irpfPct);

  const { data, error } = await admin
    .from("facturas")
    .insert({
      numero: input.numero,
      cliente_id: input.cliente_id ?? null,
      origen: input.origen ?? "manual",
      origen_id: input.origen_id ?? null,
      fecha: input.fecha,
      concepto: input.concepto,
      emisor_nombre: EMISOR.nombre,
      emisor_nif: EMISOR.nif,
      cliente_nombre: input.cliente_nombre,
      cliente_nif: input.cliente_nif ?? null,
      cliente_direccion: input.cliente_direccion ?? null,
      cliente_cp_ciudad: input.cliente_cp_ciudad ?? null,
      cliente_telefono: input.cliente_telefono ?? null,
      es_empresa: input.es_empresa,
      base,
      iva_pct: ivaPct,
      iva_importe,
      irpf_pct: irpfPct,
      irpf_importe,
      total,
      lineas: input.lineas,
    })
    .select()
    .single();
  if (error) throw error;
  const factura = rowToFactura(data);

  await guardarPdfFactura(factura);
  await setUltimoNumero(input.numero);
  return factura;
}

// Render + guardado del PDF. Si algo falla aquí la factura queda registrada
// sin PDF (se regenera al descargarla), pero no perdemos el asiento.
export async function guardarPdfFactura(factura: Factura): Promise<void> {
  const admin = getSupabaseAdmin();
  const pdf = await renderFacturaPdf(factura);
  const path = `${factura.cliente_id ?? "sin-cliente"}/${nombreArchivo(factura)}`;
  const { error: upErr } = await admin.storage.from(BUCKET).upload(path, pdf, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (!upErr) {
    await admin.from("facturas").update({ storage_path: path }).eq("id", factura.id);
    factura.storage_path = path;
  } else {
    console.warn("[factura/upload]", upErr.message);
  }
}

// Solo emitidas: los borradores tienen su propio panel (lib/factura/borradores).
// Se filtra en JS y no con .eq("estado") para no romper antes de correr
// migration_portal_propietario.sql (sin la columna, todo cuenta como emitida).
export async function listarFacturas(clienteId?: string): Promise<Factura[]> {
  const admin = getSupabaseAdmin();
  let q = admin.from("facturas").select("*").order("created_at", { ascending: false });
  if (clienteId) q = q.eq("cliente_id", clienteId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(rowToFactura).filter((f) => f.estado === "emitida");
}

export async function getFactura(id: string): Promise<Factura | null> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from("facturas").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? rowToFactura(data) : null;
}

// Descarga el PDF: lo baja del bucket si existe, o lo regenera al vuelo.
export async function descargarFacturaPdf(id: string): Promise<{ nombre: string; buffer: Buffer } | null> {
  const admin = getSupabaseAdmin();
  const factura = await getFactura(id);
  if (!factura) return null;
  const nombre = `Factura-${sanitize(factura.numero)}.pdf`;
  if (factura.storage_path) {
    const { data } = await admin.storage.from(BUCKET).download(factura.storage_path);
    if (data) return { nombre, buffer: Buffer.from(await data.arrayBuffer()) };
  }
  return { nombre, buffer: await renderFacturaPdf(factura) };
}

// Tabla de contabilidad que respalda cada origen de factura. Al marcar la
// factura como cobrada se propaga el cobro a su pago de origen (y viceversa),
// para no tener que marcarlo dos veces.
const TABLA_POR_ORIGEN: Record<string, string> = {
  ingreso: "cliente_ingresos",
  compraventa: "operaciones_compraventa",
  alquiler_comision: "operaciones_alquiler_comision",
  credito: "operaciones_creditos",
};

// Marca/desmarca una factura como cobrada. Al marcarla se guarda la fecha de
// cobro (hoy); al desmarcarla se limpia. Esto es lo que la hace entrar en la
// ficha del cliente y en el archivo trimestral. Además sincroniza el estado de
// cobro del pago de origen en contabilidad.
export async function marcarCobrada(id: string, cobrada: boolean): Promise<Factura | null> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("facturas")
    .update({ cobrada, cobrada_fecha: cobrada ? new Date().toISOString().slice(0, 10) : null })
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const factura = rowToFactura(data);

  // Propaga el cobro a contabilidad (el origen manual/subido no tiene tabla).
  const tabla = TABLA_POR_ORIGEN[factura.origen];
  if (tabla && factura.origen_id) {
    try {
      await admin.from(tabla).update({ cobrado: cobrada }).eq("id", factura.origen_id);
    } catch {
      // No bloquea el marcado de la factura si el origen ya no existe.
    }
  }
  return factura;
}

export async function eliminarFactura(id: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const factura = await getFactura(id);
  if (factura?.storage_path) {
    await admin.storage.from(BUCKET).remove([factura.storage_path]).catch(() => {});
  }
  const { error } = await admin.from("facturas").delete().eq("id", id);
  if (error) throw error;
}

// Conservación: 6 años (plazo del Código de Comercio, que cubre los 4 de
// Hacienda). Se cuentan años naturales completos desde el cierre del año de la
// factura: en 2033 se borran las de 2026 y anteriores. Afecta a las emitidas y
// a las subidas a mano (facturas_subidas), con sus PDF.
export const ANIOS_CONSERVACION = 6;

function fechaLimiteConservacion(): string {
  return `${new Date().getUTCFullYear() - ANIOS_CONSERVACION}-01-01`;
}

async function borrarFilasYArchivos(tabla: "facturas" | "facturas_subidas", limite: string): Promise<number> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from(tabla).select("id, storage_path").lt("fecha", limite);
  if (error) throw error;
  const filas = (data ?? []) as { id: string; storage_path: string | null }[];
  if (filas.length === 0) return 0;
  const paths = filas.map((f) => f.storage_path).filter((p): p is string => !!p);
  if (paths.length) await admin.storage.from(BUCKET).remove(paths).catch(() => {});
  const { error: delErr } = await admin.from(tabla).delete().in("id", filas.map((f) => f.id));
  if (delErr) throw delErr;
  return filas.length;
}

export async function limpiarFacturasAntiguas(): Promise<number> {
  const limite = fechaLimiteConservacion();
  const emitidas = await borrarFilasYArchivos("facturas", limite);
  const subidas = await borrarFilasYArchivos("facturas_subidas", limite);
  return emitidas + subidas;
}
