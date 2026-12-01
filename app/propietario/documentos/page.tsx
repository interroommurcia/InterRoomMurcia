import { redirect } from "next/navigation";
import { getSesionPropietario } from "../../../lib/propietario/sesion";
import { getDatosPropietario, type EstadoDoc } from "../../../lib/propietario/datos";
import PortalShell from "../_components/PortalShell";
import SinVincular from "../_components/SinVincular";
import SubirDocumento from "./SubirDocumento";
import { fechaCorta } from "../_components/formato";
import { IcoCheck, IcoDescargar } from "../_components/Iconos";

export const dynamic = "force-dynamic";

const CATEGORIA: Record<string, string> = {
  seguro: "Seguro del hogar",
  escritura: "Escritura",
  contrato: "Contrato",
  factura: "Factura",
  dni: "DNI / NIE",
  otro: "Documento",
};

function Celda({ estado, detalle, subir }: { estado: EstadoDoc; detalle: string; subir?: string }) {
  const chip = { ok: ["ok", "Al día"], vence_pronto: ["aviso", "Vence pronto"], caducado: ["falta", "Caducado"], falta: ["falta", "Falta"] }[estado];
  return (
    <div className="pp-celda">
      <span className={`pp-chip ${chip[0]}`}>{chip[1]}</span>
      <small>{detalle}</small>
      {subir && estado !== "ok" && <a href={subir}>{estado === "falta" ? "Subir" : "Renovar"} →</a>}
    </div>
  );
}

export default async function DocumentosPropietario({ searchParams }: { searchParams: { subir?: string; piso?: string } }) {
  const sesion = await getSesionPropietario();
  if (sesion.estado === "sin_sesion") redirect("/propietario/entrar?next=/propietario/documentos");
  if (sesion.estado === "sin_vincular") return <SinVincular email={sesion.email} />;

  const d = await getDatosPropietario(sesion.clienteId);
  const nombrePiso = new Map(d.pisos.map((p) => [p.id, p.nombre]));
  const tipoInicial = searchParams.subir === "seguro" || searchParams.subir === "otro" ? searchParams.subir : "escritura";
  const pisoInicial = searchParams.piso && nombrePiso.has(searchParams.piso) ? searchParams.piso : null;
  const firmados = d.contratos.filter((c) => c.estado === "firmado");
  const tieneFactura = d.pendientes.some((p) => p.tipo === "factura");

  return (
    <PortalShell activo="documentos" badges={{ facturas: tieneFactura ? 1 : 0 }}>
      <header className="pp-head">
        <div>
          <h1 className="pp-h1">Documentos</h1>
          <p className="pp-sub">Todo lo de tus pisos en un sitio. El contrato aparece solo cuando lo firmas; el seguro y la escritura los subes tú.</p>
        </div>
      </header>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>

          {d.estadoDocs.length > 0 && (
            <section className="pp-card" aria-labelledby="est-t">
              <div className="pp-section-head"><h2 id="est-t" className="pp-h2">Estado por piso</h2></div>
              <div className="pp-tabla-scroll">
                <div className="pp-matriz">
                  <div className="pp-matriz-fila cab"><span>Piso</span><span>Contrato de gestión</span><span>Seguro del hogar</span><span>Escritura</span></div>
                  {d.estadoDocs.map((e) => (
                    <div key={e.piso.id} className="pp-matriz-fila">
                      <b style={{ fontSize: 14 }}>{e.piso.nombre}</b>
                      <Celda
                        estado={firmados.length ? "ok" : "falta"}
                        detalle={firmados.length ? `Firmado · automático` : "Pendiente de firma"}
                      />
                      <Celda
                        estado={e.seguro.estado}
                        detalle={e.seguro.doc ? (e.seguro.doc.vence_el ? `Vence ${fechaCorta(e.seguro.doc.vence_el)}` : `Subido ${fechaCorta(e.seguro.doc.created_at)}`) : "Sube la póliza"}
                        subir={`?subir=seguro&piso=${e.piso.id}#subir`}
                      />
                      <Celda
                        estado={e.escritura.estado}
                        detalle={e.escritura.doc ? `Subida ${fechaCorta(e.escritura.doc.created_at)}` : "Sube una foto"}
                        subir={`?subir=escritura&piso=${e.piso.id}#subir`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <section className="pp-card" aria-labelledby="all-t">
            <div className="pp-section-head"><h2 id="all-t" className="pp-h2">Todos los documentos</h2></div>
            {firmados.length === 0 && d.documentos.length === 0 ? (
              <div className="pp-vacio">Todavía no hay documentos. Sube el seguro y la escritura desde el formulario.</div>
            ) : (
              <div>
                {firmados.map((c) => (
                  <div key={c.id} className="pp-fila">
                    <span className="pp-tile">PDF</span>
                    <div className="pp-fila-info">
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                        <b>Contrato de gestión</b><span className="pp-chip auto">Automático</span>
                      </div>
                      <p>{c.inmueble}{c.firmado_at ? ` · firmado el ${fechaCorta(c.firmado_at)}` : ""}{c.comision_pct ? ` · ${c.comision_pct} % + IVA` : ""}</p>
                    </div>
                    <a className="pp-btn" style={{ padding: "8px 14px" }} href={`/api/propietario/contratos/${c.id}/pdf`} target="_blank" rel="noopener noreferrer">Ver</a>
                    <a className="pp-icono-btn" href={`/api/propietario/contratos/${c.id}/pdf?descargar`} aria-label="Descargar contrato"><IcoDescargar /></a>
                  </div>
                ))}
                {d.documentos.map((doc) => {
                  const esImagen = /\.(jpe?g|png|webp|heic|heif)$/i.test(doc.nombre);
                  return (
                    <div key={doc.id} className="pp-fila">
                      <span className={`pp-tile${esImagen ? " img" : ""}`}>{esImagen ? "IMG" : "PDF"}</span>
                      <div className="pp-fila-info">
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                          <b>{CATEGORIA[doc.categoria] ?? doc.nombre}</b>
                          <span className={`pp-chip ${doc.subido_por === "propietario" ? "tuyo" : "auto"}`}>{doc.subido_por === "propietario" ? "Subido por ti" : "InterRoom"}</span>
                        </div>
                        <p>
                          {doc.propiedad_id ? `${nombrePiso.get(doc.propiedad_id) ?? "Piso"} · ` : ""}
                          {doc.vence_el ? `vence el ${fechaCorta(doc.vence_el)}` : `subido el ${fechaCorta(doc.created_at)}`}
                        </p>
                      </div>
                      <a className="pp-btn" style={{ padding: "8px 14px" }} href={`/api/propietario/documentos/${doc.id}`} target="_blank" rel="noopener noreferrer">Ver</a>
                      <a className="pp-icono-btn" href={`/api/propietario/documentos/${doc.id}?descargar`} aria-label={`Descargar ${doc.nombre}`}><IcoDescargar /></a>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside style={{ flex: "1 1 340px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="pp-card oscura" style={{ display: "flex", gap: 14, padding: 20 }}>
            <span className="pp-ico" style={{ background: "rgba(255,255,255,0.1)", color: "#fff" }}><IcoCheck /></span>
            <div>
              <b style={{ fontSize: 15, color: "#fff" }}>El contrato no tienes que subirlo</b>
              <p style={{ fontSize: 13, color: "#b3aea7", lineHeight: 1.5, margin: "4px 0 0" }}>Cuando firmas el contrato de gestión desde el enlace, se guarda aquí automáticamente.</p>
            </div>
          </div>
          <SubirDocumento pisos={d.pisos.map((p) => ({ id: p.id, nombre: p.nombre }))} tipoInicial={tipoInicial} pisoInicial={pisoInicial} />
        </aside>
      </div>
    </PortalShell>
  );
}
