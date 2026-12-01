"use client";

import { useEffect, useState } from "react";

type Borrador = {
  id: string;
  cliente_id: string | null;
  cliente_nombre: string;
  cliente_nif: string | null;
  cliente_telefono: string | null;
  concepto: string;
  base: number;
  iva_importe: number;
  irpf_importe: number;
  total: number;
  es_empresa: boolean;
  created_at: string;
};

const euro = (n: number) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + " €";

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e7e2db", borderRadius: 12, padding: 16, marginBottom: 16 };
const btn: React.CSSProperties = { border: "1px solid #d6cfc6", background: "#fff", borderRadius: 8, padding: "7px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer" };
const btnPrimario: React.CSSProperties = { ...btn, background: "#ea6a12", borderColor: "#ea6a12", color: "#fff" };

// Facturas mensuales que el cron prepara del 5 al 7. El propietario no las ve
// hasta que se aprueban aquí: al aprobar reciben número, PDF y aviso WhatsApp.
export default function BorradoresPanel() {
  const [borradores, setBorradores] = useState<Borrador[]>([]);
  const [whatsapp, setWhatsapp] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [numeros, setNumeros] = useState<Record<string, string>>({});

  async function cargar() {
    setCargando(true);
    setError("");
    try {
      const r = await fetch("/api/admin/facturas/borradores", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error al cargar borradores");
      setBorradores(d.borradores);
      setWhatsapp(Boolean(d.whatsapp));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  async function generarAhora() {
    setOcupado(true);
    setAviso("");
    try {
      const r = await fetch("/api/admin/facturas/borradores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "generar" }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setAviso(d.creados ? `${d.creados} borrador(es) nuevos de ${d.mes}.` : `No hay mensualidades de ${d.mes} pendientes de facturar.`);
      await cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(false);
    }
  }

  async function aprobar(b: Borrador) {
    setOcupado(true);
    setAviso("");
    try {
      const r = await fetch(`/api/admin/facturas/borradores/${b.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero: numeros[b.id] || null }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      const wa = d.whatsapp?.enviado ? "Aviso de WhatsApp enviado." : "Sin aviso de WhatsApp (" + (d.whatsapp?.motivo ?? "no enviado") + ").";
      setAviso(`Factura ${d.factura.numero} emitida y visible en el panel de ${b.cliente_nombre}. ${wa}`);
      await cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(false);
    }
  }

  async function aprobarTodas() {
    if (!confirm(`¿Aprobar ${borradores.length} factura(s)? Recibirán números correlativos y las verán los propietarios.`)) return;
    setOcupado(true);
    setAviso("");
    try {
      const r = await fetch("/api/admin/facturas/borradores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "aprobar", ids: borradores.map((b) => b.id) }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setAviso(`${d.aprobadas} factura(s) emitidas.${d.errores?.length ? ` Errores: ${d.errores.join("; ")}` : ""}`);
      await cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(false);
    }
  }

  async function descartar(b: Borrador) {
    if (!confirm(`¿Descartar el borrador de ${b.cliente_nombre}? Podrás volver a generarlo.`)) return;
    setOcupado(true);
    try {
      const r = await fetch(`/api/admin/facturas/borradores/${b.id}`, { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json()).error);
      await cargar();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div style={{ ...card, borderColor: borradores.length ? "#f4c9a4" : "#e7e2db", background: borradores.length ? "#fffaf5" : "#fff" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 17 }}>Borradores del mes {borradores.length > 0 && <span style={{ color: "#c2410c" }}>({borradores.length})</span>}</h3>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#6b6b6b" }}>
            Se preparan solos del 5 al 7 con las mensualidades del mes. Revísalos y apruébalos: entonces reciben número, PDF y aparecen en el panel del propietario.
            {!whatsapp && " El aviso por WhatsApp está preparado pero sin configurar."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={btn} onClick={generarAhora} disabled={ocupado}>Generar ahora</button>
          {borradores.length > 1 && <button style={btnPrimario} onClick={aprobarTodas} disabled={ocupado}>Aprobar todas</button>}
        </div>
      </div>

      {error && <p style={{ color: "#b91c1c", fontSize: 13, margin: "12px 0 0" }}>{error}</p>}
      {aviso && <p style={{ color: "#065f46", fontSize: 13, margin: "12px 0 0" }}>{aviso}</p>}
      {cargando && <p style={{ fontSize: 13, color: "#6b6b6b", margin: "12px 0 0" }}>Cargando…</p>}

      {!cargando && borradores.length > 0 && (
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 720 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#6b6b6b" }}>
                <th style={{ padding: "6px 8px" }}>Propietario</th>
                <th style={{ padding: "6px 8px" }}>Concepto</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Base</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Total</th>
                <th style={{ padding: "6px 8px" }}>Nº (opcional)</th>
                <th style={{ padding: "6px 8px" }} />
              </tr>
            </thead>
            <tbody>
              {borradores.map((b) => (
                <tr key={b.id} style={{ borderTop: "1px solid #eee7de" }}>
                  <td style={{ padding: "8px" }}>
                    <div style={{ fontWeight: 600 }}>{b.cliente_nombre}</div>
                    <div style={{ fontSize: 12, color: b.cliente_nif ? "#6b6b6b" : "#b91c1c" }}>
                      {b.cliente_nif ?? "Falta NIF"}{b.es_empresa ? " · Empresa (IRPF 15 %)" : ""}
                    </div>
                  </td>
                  <td style={{ padding: "8px" }}>{b.concepto}</td>
                  <td style={{ padding: "8px", textAlign: "right" }}>{euro(b.base)}</td>
                  <td style={{ padding: "8px", textAlign: "right", fontWeight: 700 }}>{euro(b.total)}</td>
                  <td style={{ padding: "8px" }}>
                    <input
                      value={numeros[b.id] ?? ""}
                      onChange={(e) => setNumeros({ ...numeros, [b.id]: e.target.value })}
                      placeholder="Automático"
                      style={{ width: 110, padding: "6px 8px", border: "1px solid #d6cfc6", borderRadius: 6 }}
                    />
                  </td>
                  <td style={{ padding: "8px", whiteSpace: "nowrap", textAlign: "right" }}>
                    <button style={{ ...btn, marginRight: 6 }} onClick={() => descartar(b)} disabled={ocupado}>Descartar</button>
                    <button style={btnPrimario} onClick={() => aprobar(b)} disabled={ocupado}>Aprobar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
