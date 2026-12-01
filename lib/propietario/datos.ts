import "server-only";
import { getSupabaseAdmin } from "../supabaseAdmin";
import { listarFacturas } from "../factura/facturas";
import type { Factura } from "../factura/tipos";

// Todo lo que ve un propietario, siempre filtrado por SU cliente_id.

const IVA = 0.21;
const r2 = (n: number) => Math.round(n * 100) / 100;
const DIAS_AVISO_VENCIMIENTO = 45;

export type Habitacion = { id: string; nombre: string; precio: number; ocupada: boolean };

export type Piso = {
  id: string;
  nombre: string;
  direccion: string | null;
  habitaciones: Habitacion[];
  ocupadas: number;
  generado: number;       // rentas de las habitaciones ocupadas ahora
  comision: number;       // con IVA
  neto: number;
  rentabilidad: number | null; // % anual estimado sobre valor de compra
};

export type Mensualidad = { id: string; mes: string; bruto: number; comision: number; neto: number; cobrado: boolean };

export type CategoriaDocPropietario = "seguro" | "escritura" | "otro";

export type DocumentoPropietario = {
  id: string;
  nombre: string;
  categoria: string;
  propiedad_id: string | null;
  vence_el: string | null;
  subido_por: string;
  created_at: string;
};

export type ContratoPropietario = {
  id: string;
  estado: string;
  inmueble: string;
  modalidad: string | null;
  comision_pct: number | null;
  firmado_at: string | null;
  signing_token: string | null;
};

export type EstadoDoc = "ok" | "vence_pronto" | "caducado" | "falta";

export type EstadoDocsPiso = {
  piso: Piso;
  seguro: { estado: EstadoDoc; doc: DocumentoPropietario | null };
  escritura: { estado: EstadoDoc; doc: DocumentoPropietario | null };
};

export type Pendiente = {
  tipo: "firmar" | "subir_seguro" | "renovar_seguro" | "subir_escritura" | "factura";
  titulo: string;
  detalle: string;
  href: string;
  accion: string;
};

export type DatosPropietario = {
  comisionPct: number;
  pisos: Piso[];
  mensualidades: Mensualidad[];
  facturas: Factura[];
  documentos: DocumentoPropietario[];
  contratos: ContratoPropietario[];
  estadoDocs: EstadoDocsPiso[];
  pendientes: Pendiente[];
};

function diasHasta(fecha: string): number {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Math.round((new Date(fecha).getTime() - hoy.getTime()) / 86_400_000);
}

function estadoSeguro(doc: DocumentoPropietario | null): EstadoDoc {
  if (!doc) return "falta";
  if (!doc.vence_el) return "ok";
  const d = diasHasta(doc.vence_el);
  if (d < 0) return "caducado";
  return d <= DIAS_AVISO_VENCIMIENTO ? "vence_pronto" : "ok";
}

// El documento más reciente de una categoría para un piso. Los subidos sin piso
// (p. ej. desde el backoffice) cuentan si el propietario solo tiene un piso.
function ultimoDoc(docs: DocumentoPropietario[], categoria: string, pisoId: string, unSoloPiso: boolean) {
  return docs.find((d) => d.categoria === categoria && (d.propiedad_id === pisoId || (!d.propiedad_id && unSoloPiso))) ?? null;
}

export async function getDatosPropietario(clienteId: string): Promise<DatosPropietario> {
  const admin = getSupabaseAdmin();

  const [clienteRes, propsRes, ingresosRes, docsRes, contratosRes, facturas] = await Promise.all([
    admin.from("clientes").select("comision_pct_alquiler").eq("id", clienteId).maybeSingle(),
    admin.from("propiedades").select("id, nombre, direccion, valor_compra").eq("propietario_id", clienteId).order("nombre"),
    admin
      .from("cliente_ingresos")
      .select("id, mes, ingreso_bruto, comision_calculada, cobrado")
      .eq("cliente_id", clienteId)
      .order("mes", { ascending: false })
      .limit(12),
    admin.from("cliente_documentos").select("*").eq("cliente_id", clienteId).order("created_at", { ascending: false }),
    admin
      .from("contratos")
      .select("*")
      .eq("cliente_id", clienteId)
      .eq("tipo", "gestion_alquiler")
      .order("created_at", { ascending: false }),
    listarFacturas(clienteId),
  ]);

  const comisionPct = Number(clienteRes.data?.comision_pct_alquiler ?? 15);
  const props = propsRes.data ?? [];

  const { data: habs } = props.length
    ? await admin
        .from("propiedad_habitaciones")
        .select("id, propiedad_id, nombre, precio, cliente_id, orden")
        .in("propiedad_id", props.map((p) => p.id as string))
        .order("orden")
    : { data: [] as Record<string, unknown>[] };

  const pisos: Piso[] = props.map((p) => {
    const habitaciones: Habitacion[] = (habs ?? [])
      .filter((h) => h.propiedad_id === p.id)
      .map((h) => ({ id: h.id as string, nombre: h.nombre as string, precio: Number(h.precio ?? 0), ocupada: Boolean(h.cliente_id) }));
    const generado = habitaciones.filter((h) => h.ocupada).reduce((s, h) => s + h.precio, 0);
    const comision = r2(generado * (comisionPct / 100) * (1 + IVA));
    const neto = r2(generado - comision);
    const valor = Number(p.valor_compra ?? 0);
    return {
      id: p.id as string,
      nombre: p.nombre as string,
      direccion: (p.direccion as string | null) ?? null,
      habitaciones,
      ocupadas: habitaciones.filter((h) => h.ocupada).length,
      generado,
      comision,
      neto,
      rentabilidad: valor > 0 ? r2((neto * 12 * 100) / valor) : null,
    };
  });

  const mensualidades: Mensualidad[] = (ingresosRes.data ?? []).map((r) => {
    const bruto = Number(r.ingreso_bruto);
    const comision = Number(r.comision_calculada);
    return { id: r.id as string, mes: String(r.mes).slice(0, 10), bruto, comision, neto: r2(bruto - comision), cobrado: Boolean(r.cobrado) };
  });

  // Los documentos que el admin marcó "solo Contabilidad" no se enseñan.
  const documentos: DocumentoPropietario[] = (docsRes.data ?? [])
    .filter((d) => !d.solo_contabilidad)
    .map((d) => ({
      id: d.id as string,
      nombre: d.nombre as string,
      categoria: d.categoria as string,
      propiedad_id: (d.propiedad_id as string | null) ?? null,
      vence_el: (d.vence_el as string | null) ?? null,
      subido_por: (d.subido_por as string | null) ?? "admin",
      created_at: d.created_at as string,
    }));

  const contratos: ContratoPropietario[] = (contratosRes.data ?? [])
    .filter((c) => !c.deleted_at && c.estado !== "cancelado" && c.estado !== "borrador")
    .map((c) => {
      const datos = (c.datos ?? {}) as { inmueble?: { direccion?: string }; modalidad_alquiler?: string; comision_pct?: number };
      return {
        id: c.id as string,
        estado: c.estado as string,
        inmueble: datos.inmueble?.direccion || "Inmueble",
        modalidad: datos.modalidad_alquiler ?? null,
        comision_pct: datos.comision_pct ?? null,
        firmado_at: (c.firmado_at as string | null) ?? null,
        signing_token: (c.signing_token as string | null) ?? null,
      };
    });

  const unSoloPiso = pisos.length === 1;
  const estadoDocs: EstadoDocsPiso[] = pisos.map((piso) => {
    const seguro = ultimoDoc(documentos, "seguro", piso.id, unSoloPiso);
    const escritura = ultimoDoc(documentos, "escritura", piso.id, unSoloPiso);
    return {
      piso,
      seguro: { estado: estadoSeguro(seguro), doc: seguro },
      escritura: { estado: escritura ? "ok" : "falta", doc: escritura },
    };
  });

  const pendientes: Pendiente[] = [];
  for (const c of contratos) {
    if (c.estado !== "firmado" && c.estado !== "firmado_propietario" && c.signing_token) {
      pendientes.push({ tipo: "firmar", titulo: "Firma tu contrato de gestión", detalle: c.inmueble, href: `/firmar/${c.signing_token}`, accion: "Firmar ahora" });
    }
  }
  for (const e of estadoDocs) {
    if (e.escritura.estado === "falta") {
      pendientes.push({ tipo: "subir_escritura", titulo: "Sube la escritura", detalle: `${e.piso.nombre}. Basta con una foto clara.`, href: `/propietario/documentos?subir=escritura&piso=${e.piso.id}`, accion: "Subir ahora" });
    }
    if (e.seguro.estado === "falta") {
      pendientes.push({ tipo: "subir_seguro", titulo: "Falta el seguro del hogar", detalle: `${e.piso.nombre}. Sube la póliza en PDF o foto.`, href: `/propietario/documentos?subir=seguro&piso=${e.piso.id}`, accion: "Subir póliza" });
    } else if (e.seguro.estado === "vence_pronto" || e.seguro.estado === "caducado") {
      const fecha = new Date(e.seguro.doc!.vence_el!).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
      pendientes.push({
        tipo: "renovar_seguro",
        titulo: e.seguro.estado === "caducado" ? "Tu seguro ha caducado" : `Tu seguro vence el ${fecha}`,
        detalle: `${e.piso.nombre}. Sube la renovación cuando la tengas.`,
        href: `/propietario/documentos?subir=seguro&piso=${e.piso.id}`,
        accion: "Subir renovación",
      });
    }
  }
  const reciente = facturas.find((f) => diasHasta(f.fecha) >= -15);
  if (reciente) {
    pendientes.push({ tipo: "factura", titulo: "Nueva factura disponible", detalle: `${reciente.numero} · ${reciente.concepto.split("— ")[1] ?? reciente.concepto}`, href: "/propietario/facturas", accion: "Ver factura" });
  }

  return { comisionPct, pisos, mensualidades, facturas, documentos, contratos, estadoDocs, pendientes };
}

// Comprobaciones de propiedad para descargas y subidas.
export async function propiedadEsDelPropietario(propiedadId: string, clienteId: string): Promise<boolean> {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from("propiedades").select("id").eq("id", propiedadId).eq("propietario_id", clienteId).maybeSingle();
  return Boolean(data);
}
