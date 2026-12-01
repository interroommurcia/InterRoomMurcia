import { WHATSAPP_NUMBER } from "../../../lib/whatsapp";
import { IcoWhatsapp } from "./Iconos";

// La cuenta existe pero su email no coincide con ninguna ficha de propietario.
export default function SinVincular({ email }: { email: string | null }) {
  const mensaje = encodeURIComponent(`Hola, quiero acceder a mi panel de propietario con el email ${email ?? ""}`);
  return (
    <div className="pp-acceso">
      <div className="pp-acceso-card">
        <div className="pp-eyebrow">Panel del propietario</div>
        <h1>Casi estás dentro</h1>
        <p className="pp-sub">
          Has entrado como <b>{email ?? "usuario sin email"}</b>, pero ese email no coincide con el que tenemos en tu ficha.
          Escríbenos y lo vinculamos en un momento.
        </p>
        <div className="pp-social">
          <a className="pp-btn primario" href={`https://wa.me/${WHATSAPP_NUMBER}?text=${mensaje}`} target="_blank" rel="noopener noreferrer">
            <IcoWhatsapp /> Avisar por WhatsApp
          </a>
          <form action="/propietario/salir" method="post">
            <button className="pp-btn" style={{ width: "100%" }} type="submit">Entrar con otra cuenta</button>
          </form>
        </div>
      </div>
    </div>
  );
}
