import { WHATSAPP_NUMBER } from "../../../lib/whatsapp";
import { IcoCarpeta, IcoCasa, IcoFactura, IcoResumen, IcoWhatsapp } from "./Iconos";

type Seccion = "resumen" | "facturas" | "documentos";

// Estructura común del portal: lateral oscuro con la marca (en móvil pasa a
// barra horizontal) y el contenido a la derecha.
export default function PortalShell({
  activo,
  badges,
  children,
}: {
  activo: Seccion;
  badges?: { facturas?: number; documentos?: number };
  children: React.ReactNode;
}) {
  const item = (seccion: Seccion, href: string, label: string, icono: React.ReactNode, badge?: number) => (
    <a href={href} className={activo === seccion ? "activo" : undefined} aria-current={activo === seccion ? "page" : undefined}>
      {icono}
      {label}
      {badge ? <span className="pp-badge">{badge}</span> : null}
    </a>
  );

  return (
    <div className="pp">
      <aside className="pp-aside">
        <div className="pp-logo">Inter<span>Room</span> <span style={{ color: "#f3f1ee", fontWeight: 600, opacity: 0.8 }}>Murcia</span></div>
        <nav className="pp-nav" aria-label="Secciones del panel">
          {item("resumen", "/propietario", "Resumen", <IcoResumen />)}
          <a href="/propietario#pisos"><IcoCasa />Mis pisos</a>
          {item("facturas", "/propietario/facturas", "Facturas", <IcoFactura />, badges?.facturas)}
          {item("documentos", "/propietario/documentos", "Documentos", <IcoCarpeta />, badges?.documentos)}
        </nav>
        <div className="pp-aside-foot">
          <b>¿Necesitas algo?</b>
          <p>Tu equipo de InterRoom te responde por WhatsApp.</p>
          <a className="pp-btn" style={{ background: "#25d366", borderColor: "#25d366", color: "#fff" }} href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer">
            <IcoWhatsapp /> Escríbenos
          </a>
        </div>
        <form action="/propietario/salir" method="post">
          <button className="pp-salir" type="submit">Cerrar sesión</button>
        </form>
      </aside>
      <main className="pp-main">
        <div className="pp-wrap">{children}</div>
      </main>
    </div>
  );
}
