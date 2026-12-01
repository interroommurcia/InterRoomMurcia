import { redirect } from "next/navigation";
import { getSesionPropietario } from "../../lib/propietario/sesion";
import { getDatosPropietario, type Pendiente } from "../../lib/propietario/datos";
import PortalShell from "./_components/PortalShell";
import SinVincular from "./_components/SinVincular";
import AvisosToggles from "./_components/AvisosToggles";
import { eur, fechaCorta, hoyLargo, nombreMes, pct } from "./_components/formato";
import { IcoCalendario, IcoEscudo, IcoFactura, IcoFirma, IcoSubir, IcoWhatsapp } from "./_components/Iconos";

export const dynamic = "force-dynamic";

const ICONO: Record<Pendiente["tipo"], React.ReactNode> = {
  firmar: <IcoFirma />,
  subir_seguro: <IcoEscudo />,
  renovar_seguro: <IcoCalendario />,
  subir_escritura: <IcoSubir />,
  factura: <IcoFactura size={20} />,
};

export default async function ResumenPropietario() {
  const sesion = await getSesionPropietario();
  if (sesion.estado === "sin_sesion") redirect("/propietario/entrar");
  if (sesion.estado === "sin_vincular") return <SinVincular email={sesion.email} />;

  const d = await getDatosPropietario(sesion.clienteId);
  const acciones = d.pendientes.filter((p) => p.tipo !== "factura");
  const mes = d.mensualidades[0] ?? null;
  const totalHabs = d.pisos.reduce((s, p) => s + p.habitaciones.length, 0);
  const ocupadas = d.pisos.reduce((s, p) => s + p.ocupadas, 0);
  const ultimaFactura = d.facturas[0] ?? null;
  const docsTotales = d.estadoDocs.length * 2;
  const docsAlDia = d.estadoDocs.reduce((s, e) => s + (e.seguro.estado !== "falta" && e.seguro.estado !== "caducado" ? 1 : 0) + (e.escritura.estado === "ok" ? 1 : 0), 0);
  const primerNombre = sesion.nombre.split(" ")[0];

  return (
    <PortalShell activo="resumen" badges={{ facturas: d.pendientes.some((p) => p.tipo === "factura") ? 1 : 0, documentos: acciones.filter((a) => a.tipo !== "firmar").length }}>
      <header className="pp-head">
        <div>
          <div className="pp-eyebrow">{hoyLargo()}</div>
          <h1 className="pp-h1">Hola, {primerNombre}</h1>
          <p className="pp-sub">
            {d.pisos.length
              ? `Así van tus ${d.pisos.length === 1 ? "piso gestionado" : `${d.pisos.length} pisos gestionados`} por InterRoom.`
              : "Bienvenido a tu panel de InterRoom."}
          </p>
        </div>
      </header>

      {d.pendientes.length > 0 && (
        <section className="pp-section" aria-labelledby="pend-t">
          <div className="pp-section-head">
            <h2 id="pend-t" className="pp-h2">
              Pendiente de ti {acciones.length > 0 && <span className="pp-count">{acciones.length}</span>}
            </h2>
          </div>
          <div className="pp-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            {d.pendientes.map((p, i) => (
              <div key={i} className={`pp-pend${p.tipo === "factura" ? " oscura" : ""}`}>
                <span className="pp-ico">{ICONO[p.tipo]}</span>
                <div style={{ minWidth: 0 }}>
                  <b>{p.titulo}</b>
                  <p>{p.detalle}</p>
                  <a href={p.href}>{p.accion} →</a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Cifras del mes" className="pp-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
        <div className="pp-kpi">
          <div className="pp-kpi-label">Generado por tus habitaciones</div>
          <div className="pp-kpi-valor">{mes ? eur(mes.bruto) : "—"}</div>
          <div className="pp-kpi-sub">{mes ? `Rentas de ${nombreMes(mes.mes)}` : "Aún sin mensualidades"}</div>
        </div>
        <div className="pp-kpi">
          <div className="pp-kpi-label">Comisión InterRoom</div>
          <div className="pp-kpi-valor pp-naranja">{mes ? `−${eur(mes.comision)}` : "—"}</div>
          <div className="pp-kpi-sub">{d.comisionPct} % + IVA</div>
        </div>
        <div className="pp-kpi destacada">
          <div className="pp-kpi-label">Tu neto</div>
          <div className="pp-kpi-valor">{mes ? eur(mes.neto) : "—"}</div>
          <div className="pp-kpi-sub">{mes ? (mes.cobrado ? "Cobrado y liquidado" : "Pendiente de cobro") : ""}</div>
        </div>
        <div className="pp-kpi">
          <div className="pp-kpi-label">Habitaciones ocupadas</div>
          <div className="pp-kpi-valor">{ocupadas} <small>de {totalHabs}</small></div>
          <div className="pp-barra"><div style={{ width: totalHabs ? `${Math.round((ocupadas / totalHabs) * 100)}%` : "0%" }} /></div>
        </div>
      </section>
      <p className="pp-nota" style={{ marginBottom: 30 }}>Tu neto es lo generado menos nuestra comisión ({d.comisionPct} % + IVA).</p>

      <section id="pisos" className="pp-section" aria-labelledby="pisos-t">
        <div className="pp-section-head"><h2 id="pisos-t" className="pp-h2">Mis pisos</h2></div>
        {d.pisos.length === 0 ? (
          <div className="pp-card pp-vacio">Todavía no hemos vinculado tus pisos a tu panel. En cuanto lo hagamos verás aquí cada habitación.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {d.pisos.map((p) => {
              const lleno = p.habitaciones.length > 0 && p.ocupadas === p.habitaciones.length;
              return (
                <article key={p.id} className="pp-card">
                  <div className="pp-piso-head">
                    <div>
                      <h3>{p.nombre}</h3>
                      {p.direccion && <p>{p.direccion}</p>}
                    </div>
                    <span className={`pp-chip ${lleno ? "ok" : "aviso"}`} style={{ fontSize: 12.5, padding: "6px 12px" }}>
                      {p.ocupadas}/{p.habitaciones.length} ocupadas
                    </span>
                  </div>
                  <div className="pp-metricas">
                    <div><span>Genera ahora</span><b>{eur(p.generado)}</b></div>
                    <div><span>Comisión</span><b className="pp-naranja">−{eur(p.comision)}</b></div>
                    <div><span>Tu neto</span><b>{eur(p.neto)}</b></div>
                    <div><span>Rentab. anual est.</span><b>{p.rentabilidad != null ? pct(p.rentabilidad) : "—"}</b></div>
                  </div>
                  {p.habitaciones.length > 0 && (
                    <div className="pp-habs">
                      {p.habitaciones.map((h) => (
                        <div key={h.id} className={`pp-hab${h.ocupada ? "" : " libre"}`}>
                          <div className="pp-hab-top">
                            <span>{h.nombre}</span>
                            <span className={`pp-chip ${h.ocupada ? "ok" : "neutro"}`}>{h.ocupada ? "Ocupada" : "Libre"}</span>
                          </div>
                          <div className="pp-hab-precio">{eur(h.precio, 0)}/mes</div>
                          {!h.ocupada && <small style={{ fontSize: 12, color: "#5c5c5c" }}>Buscando inquilino</small>}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {d.mensualidades.length > 0 && (
        <section className="pp-section" aria-labelledby="mens-t">
          <div className="pp-card">
            <div className="pp-section-head"><h2 id="mens-t" className="pp-h2">Mes a mes</h2></div>
            <div className="pp-tabla-scroll">
              <table className="pp-tabla">
                <thead>
                  <tr><th>Mes</th><th className="num">Generado</th><th className="num">Comisión</th><th className="num">Tu neto</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  {d.mensualidades.map((m) => (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 700, textTransform: "capitalize" }}>{nombreMes(m.mes)}</td>
                      <td className="num">{eur(m.bruto)}</td>
                      <td className="num pp-naranja">−{eur(m.comision)}</td>
                      <td className="num" style={{ fontWeight: 800 }}>{eur(m.neto)}</td>
                      <td><span className={`pp-chip ${m.cobrado ? "ok" : "aviso"}`}>{m.cobrado ? "Cobrado" : "Pendiente"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <div className="pp-grid ancha" style={{ marginBottom: 10 }}>
        <section className="pp-card" aria-labelledby="fac-t" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2 id="fac-t" className="pp-h2" style={{ fontSize: 17 }}>Última factura</h2>
          {ultimaFactura ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="pp-tile">PDF</span>
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 14.5 }}>{ultimaFactura.numero}</b>
                  <p className="pp-nota" style={{ margin: "2px 0 0" }}>{ultimaFactura.concepto}</p>
                </div>
                <b style={{ marginLeft: "auto", fontSize: 17 }}>{eur(ultimaFactura.total)}</b>
              </div>
              <p className="pp-nota" style={{ margin: 0 }}>Emitida el {fechaCorta(ultimaFactura.fecha)}.</p>
              <div style={{ display: "flex", gap: 10, marginTop: "auto", flexWrap: "wrap" }}>
                <a className="pp-btn oscuro" style={{ flex: 1 }} href={`/api/propietario/facturas/${ultimaFactura.id}/pdf?descargar`}>Descargar PDF</a>
                <a className="pp-btn" style={{ flex: 1 }} href="/propietario/facturas">Ver todas</a>
              </div>
            </>
          ) : (
            <p className="pp-nota" style={{ margin: 0 }}>Cuando emitamos tu primera factura aparecerá aquí sola, y te avisaremos.</p>
          )}
        </section>

        <section className="pp-card" aria-labelledby="doc-t" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="pp-section-head" style={{ margin: 0 }}>
            <h2 id="doc-t" className="pp-h2" style={{ fontSize: 17 }}>Documentos</h2>
            {docsTotales > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: "#5c5c5c" }}>{docsAlDia} de {docsTotales} al día</span>}
          </div>
          {docsTotales > 0 && (
            <div className="pp-barra" style={{ marginTop: 0 }}><div style={{ width: `${Math.round((docsAlDia / docsTotales) * 100)}%` }} /></div>
          )}
          <p className="pp-nota" style={{ margin: 0 }}>Contrato de gestión, seguro del hogar y escritura de cada piso, en un solo sitio.</p>
          <a className="pp-btn primario" style={{ marginTop: "auto" }} href="/propietario/documentos">Ir a documentos</a>
        </section>

        <section className="pp-card oscura" aria-labelledby="av-t" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <span style={{ width: 38, height: 38, flex: "none", borderRadius: 11, background: "#25d366", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <IcoWhatsapp size={21} />
            </span>
            <div>
              <h2 id="av-t" className="pp-h2" style={{ fontSize: 17, color: "#fff" }}>Avisos por WhatsApp</h2>
              <div style={{ fontSize: 12.5, color: "#b3aea7" }}>Al móvil que tenemos en tu ficha</div>
            </div>
          </div>
          <AvisosToggles inicial={sesion.avisos} />
        </section>
      </div>
    </PortalShell>
  );
}
