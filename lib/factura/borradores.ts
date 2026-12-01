import { getSupabaseAdmin } from "../supabaseAdmin";
import { EMISOR, IVA_PCT } from "./emisor";
import { baseDesdeComisionConIva, calcularTotales } from "./calculo";
import { guardarPdfFactura, rowToFactura } from "./facturas";
import { setUltimoNumero, sugerirNumero } from "./numeracion";
import { avisarFacturaDisponible, type ResultadoWhatsapp } from "../whatsappCloud";
import type { Factura, LineaFactura } from "./tipos";

// ============================================================
// Facturas mensuales de gestión en BORRADOR.
// Del 5 al 7 de cada mes (cron) se crea un borrador por cada mensualidad del
// MES EN CURSO que aún no tenga factura: la renta se paga en los 7 primeros
// días del mes, así que para entonces ya está cobrada. El borrador no tiene
// número ni PDF y el propietario no lo ve. Al aprobarlo desde /admin/facturas
// recibe el siguiente correlativo, fecha de hoy, PDF y aviso por WhatsApp.
// Los días 6 y 7 solo recogen lo que faltara: nunca duplica.
// ============================================================

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const hoyISO = () => new Date().toISOString().slice(0, 10);

function rangoMes(ref = new Date()): { desde: string; hasta: string; nombre: string } {
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return {
    desde: iso(new Date(Date.UTC(y, m, 1))),
    hasta: iso(new Date(Date.UTC(y, m + 1, 1))),
    nombre: `${MESES[m]} ${y}`,
  };
}

export async function generarBorradoresMes(ref = new Date()): Promise<{ creados: number; mes: string }> {
  const admin = getSupabaseAdmin();
  const { desde, hasta, nombre } = rangoMes(ref);

  const [ingresosRes, facturasRes] = await Promise.all([
    admin
      .from("cliente_ingresos")
      .select("id, cliente_id, mes, comision_pct, comision_calculada, comision_manual")
      .gte("mes", desde)
      .lt("mes", hasta)
      .gt("comision_calculada", 0),
    admin.from("facturas").select("origen_id").eq("origen", "ingreso"),
  ]);
  if (ingresosRes.error) throw ingresosRes.error;
  if (facturasRes.error) throw facturasRes.error;

  // Cualquier factura (borrador o emitida) bloquea volver a generar ese pago.
  const yaFacturados = new Set((facturasRes.data ?? []).map((f) => f.origen_id as string));
  const pendientes = (ingresosRes.data ?? []).filter((r) => !yaFacturados.has(r.id as string));
  if (pendientes.length === 0) return { creados: 0, mes: nombre };

  const ids = Array.from(new Set(pendientes.map((r) => r.cliente_id as string)));
  const { data: clientes, error: cErr } = await admin
    .from("clientes")
    .select("id, nombre, apellidos, nif, direccion, cp_ciudad, telefono, es_empresa")
    .in("id", ids);
  if (cErr) throw cErr;
  const porId = new Map((clientes ?? []).map((c) => [c.id as string, c]));

  const filas = [];
  for (const r of pendientes) {
    const c = porId.get(r.cliente_id as string);
    if (!c) continue;
    const pct = Number(r.comision_pct);
    const descripcion = r.comision_manual || !pct
      ? `Comisión de gestión del alquiler — ${nombre}`
      : `Comisión de gestión del alquiler (${pct} %) — ${nombre}`;
    const lineas: LineaFactura[] = [{ descripcion, base: baseDesdeComisionConIva(Number(r.comision_calculada)) }];
    const esEmpresa = Boolean(c.es_empresa);
    const irpfPct = esEmpresa ? 15 : 0;
    const totales = calcularTotales(lineas, IVA_PCT, irpfPct);
    filas.push({
      estado: "borrador",
      numero: null,
      cliente_id: c.id,
      origen: "ingreso",
      origen_id: r.id,
      fecha: hoyISO(),
      concepto: `Comisión gestión alquiler — ${nombre}`,
      emisor_nombre: EMISOR.nombre,
      emisor_nif: EMISOR.nif,
      cliente_nombre: `${c.nombre} ${c.apellidos ?? ""}`.trim(),
      cliente_nif: c.nif ?? null,
      cliente_direccion: c.direccion ?? null,
      cliente_cp_ciudad: c.cp_ciudad ?? null,
      cliente_telefono: c.telefono ?? null,
      es_empresa: esEmpresa,
      iva_pct: IVA_PCT,
      irpf_pct: irpfPct,
      ...totales,
      lineas,
    });
  }
  if (filas.length === 0) return { creados: 0, mes: nombre };
  const { error } = await admin.from("facturas").insert(filas);
  if (error) throw error;
  return { creados: filas.length, mes: nombre };
}

export async function listarBorradores(): Promise<Factura[]> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("facturas")
    .select("*")
    .eq("estado", "borrador")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(rowToFactura);
}

export type ResultadoAprobacion = { factura: Factura; whatsapp: ResultadoWhatsapp };

export async function aprobarBorrador(id: string, numeroManual?: string | null): Promise<ResultadoAprobacion> {
  const admin = getSupabaseAdmin();
  const numero = numeroManual?.trim() || (await sugerirNumero());

  // El filtro por estado evita aprobar dos veces el mismo borrador.
  const { data, error } = await admin
    .from("facturas")
    .update({ estado: "emitida", numero, fecha: hoyISO(), emitida_at: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "borrador")
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("El borrador no existe o ya se aprobó");

  const factura = rowToFactura(data);
  await setUltimoNumero(numero);
  await guardarPdfFactura(factura);
  const whatsapp = await notificarFactura(factura);
  return { factura, whatsapp };
}

// Aprueba en orden para que los correlativos salgan seguidos.
export async function aprobarBorradores(ids: string[]): Promise<{ aprobadas: number; errores: string[] }> {
  let aprobadas = 0;
  const errores: string[] = [];
  for (const id of ids) {
    try {
      await aprobarBorrador(id);
      aprobadas++;
    } catch (e: unknown) {
      errores.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { aprobadas, errores };
}

export async function descartarBorrador(id: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from("facturas").delete().eq("id", id).eq("estado", "borrador");
  if (error) throw error;
}

// Aviso por WhatsApp si el propietario no lo ha desactivado en su panel.
async function notificarFactura(f: Factura): Promise<ResultadoWhatsapp> {
  if (!f.cliente_id) return { enviado: false, motivo: "sin_cliente" };
  const admin = getSupabaseAdmin();
  const [{ data: cliente }, { data: cuenta }] = await Promise.all([
    admin.from("clientes").select("telefono").eq("id", f.cliente_id).maybeSingle(),
    admin.from("propietario_cuentas").select("avisos").eq("cliente_id", f.cliente_id).maybeSingle(),
  ]);
  const avisos = (cuenta?.avisos ?? null) as { factura?: boolean } | null;
  if (avisos && avisos.factura === false) return { enviado: false, motivo: "aviso_desactivado" };

  const resultado = await avisarFacturaDisponible({
    telefono: (cliente?.telefono as string | null) ?? f.cliente_telefono,
    nombre: f.cliente_nombre,
    numero: f.numero,
    periodo: f.concepto.split("— ")[1] ?? f.concepto,
    total: f.total,
  });
  if (resultado.enviado) {
    await admin.from("facturas").update({ notificada_at: new Date().toISOString() }).eq("id", f.id);
  }
  return resultado;
}
