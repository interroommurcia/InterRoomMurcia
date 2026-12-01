import { redirect } from "next/navigation";
import { getSupabaseAuthServer } from "../../../lib/propietario/supabaseServer";
import RegistroForm from "./RegistroForm";
import { BotonesSociales } from "../entrar/EntrarForm";

export const dynamic = "force-dynamic";

export default async function RegistroPropietario() {
  const { data: { user } } = await getSupabaseAuthServer().auth.getUser();
  if (user) redirect("/propietario");

  return (
    <div className="pp-acceso">
      <div className="pp-acceso-card">
        <div className="pp-eyebrow">Panel del propietario</div>
        <h1>Crea tu cuenta</h1>
        <p className="pp-sub" style={{ fontSize: 14 }}>Usa el mismo email que nos diste: así enlazamos tu cuenta con tus pisos automáticamente.</p>
        <BotonesSociales next="/propietario" />
        <div className="pp-separador">o con tu email</div>
        <RegistroForm />
        <p className="pp-nota" style={{ textAlign: "center", marginTop: 20 }}>
          ¿Ya tienes cuenta? <a className="pp-enlace" href="/propietario/entrar">Entra</a>
        </p>
      </div>
    </div>
  );
}
