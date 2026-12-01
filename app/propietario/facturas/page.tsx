import { redirect } from "next/navigation";
import { getSesionPropietario } from "../../../lib/propietario/sesion";
import { getDatosPropietario } from "../../../lib/propietario/datos";
import PortalShell from "../_components/PortalShell";
import SinVincular from "../_components/SinVincular";
import { eur, fechaCorta } from "../_components/formato";
import { IcoDescargar } from "../_components/Iconos";

export const dynamic = "force-dynamic";

export default async function FacturasPropietario() {
  const sesion = await getSesionPropietario();
  if (sesion.estado === "sin_sesion") redirect("/propietario/entrar?next=/propietario/facturas");
  if (sesion.estado === "sin_vincular") return <SinVincular email={sesion.email} />;

  const d = await getDatosPropietario(sesion.clienteId);
  const anio = new Date().getFullYear();
  const delAnio = d.facturas.filter((f) => new Date(f.fecha).getFullYear() === anio);
  const total = delAnio.reduce((s, f) => s + f.total, 0);
  const iva = delAnio.reduce((s, f) => s + f.iva_importe, 0);
  const irpf = delAnio.reduce((s, f) => s + f.irpf_importe, 0);
  const pendientesDocs = d.pendientes.filter((p) => p.tipo !== "factura" && p.tipo !== "firmar").length;

  return (
    <PortalShell activo="facturas" badges={{ documentos: pendientesDocs }}>
      <header className="pp-head">
        <div>
          <h1 className="pp-h1">Facturas</h1>
          <p className="pp-sub">
            Te facturamos cada mes la comisión de gestión ({d.comisionPct} % + IVA de lo que generan tus habitaciones).
            Aparecen aquí solas en cuanto se emiten y te avisamos por WhatsApp.
          </p>
        </div>
      </header>

      <section className="pp-grid" aria-label={`Totales ${anio}`} style={{ marginBottom: 24, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <div className="pp-kpi">
          <div className="pp-kpi-label">Facturado en {anio}</div>
          <div className="pp-kpi-valor" style={{ fontSize: 24 }}>{eur(total)}</div>
        </div>
        <div className="pp-kpi">
          <div className="pp-kpi-label">De ello, IVA</div>
          <div className="pp-kpi-valor" style={{ fontSize: 24 }}>{eur(iva)}</div>
        </div>
        {irpf > 0 && (
          <div className="pp-kpi">
            <div className="pp-kpi-label">IRPF retenido</div>
            <div className="pp-kpi-valor" style={{ fontSize: 24 }}>{eur(irpf)}</div>
          </div>
        )}
        <div className="pp-kpi">
          <div className="pp-kpi-label">Facturas emitidas</div>
          <div className="pp-kpi-valor" style={{ fontSize: 24 }}>{delAnio.length}</div>
        </div>
        <div className="pp-kpi" style={{ background: "var(--ink)", color: "#fff" }}>
          <div className="pp-kpi-label" style={{ color: "#b3aea7" }}>Próxima factura</div>
          <div className="pp-kpi-valor" style={{ fontSize: 24 }}>Del 5 al 7</div>
          <div className="pp-kpi-sub" style={{ color: "#b3aea7" }}>de cada mes, una vez revisada</div>
        </div>
      </section>

      <section className="pp-card" aria-labelledby="lista-t">
        <div className="pp-section-head"><h2 id="lista-t" className="pp-h2">Todas tus facturas</h2></div>
        {d.facturas.length === 0 ? (
          <div className="pp-vacio">Aún no tienes facturas. La primera aparecerá aquí sola cuando la emitamos.</div>
        ) : (
          <div className="pp-tabla-scroll">
            <table className="pp-tabla">
              <thead>
                <tr><th>Factura</th><th>Concepto</th><th className="num">Base</th><th className="num">IVA</th><th className="num">Total</th><th /></tr>
              </thead>
              <tbody>
                {d.facturas.map((f, i) => (
                  <tr key={f.id}>
                    <td>
                      <b>{f.numero}</b> {i === 0 && <span className="pp-chip aviso" style={{ marginLeft: 6 }}>Última</span>}
                      <div style={{ fontSize: 12.5, color: "#5c5c5c", marginTop: 2 }}>{fechaCorta(f.fecha)}</div>
                    </td>
                    <td>{f.concepto}</td>
                    <td className="num">{eur(f.base)}</td>
                    <td className="num">{eur(f.iva_importe)}</td>
                    <td className="num" style={{ fontWeight: 800 }}>{eur(f.total)}</td>
                    <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                      <a className="pp-btn" style={{ padding: "8px 14px", marginRight: 6 }} href={`/api/propietario/facturas/${f.id}/pdf`} target="_blank" rel="noopener noreferrer">Ver</a>
                      <a className="pp-icono-btn" href={`/api/propietario/facturas/${f.id}/pdf?descargar`} aria-label={`Descargar factura ${f.numero}`}><IcoDescargar /></a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="pp-nota">Conservamos tus facturas durante 6 años. Descárgalas cuando las necesites para tu declaración.</p>
    </PortalShell>
  );
}
