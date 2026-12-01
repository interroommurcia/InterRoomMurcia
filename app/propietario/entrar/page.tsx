import { redirect } from "next/navigation";
import { getSupabaseAuthServer } from "../../../lib/propietario/supabaseServer";
import EntrarForm from "./EntrarForm";

export const dynamic = "force-dynamic";

export default async function EntrarPropietario({ searchParams }: { searchParams: { next?: string; error?: string } }) {
  const next = searchParams.next?.startsWith("/propietario") ? searchParams.next : "/propietario";
  const { data: { user } } = await getSupabaseAuthServer().auth.getUser();
  if (user) redirect(next);

  return (
    <div className="pp-acceso">
      <div className="pp-acceso-card">
        <div className="pp-eyebrow">Panel del propietario</div>
        <h1>Entra en tu panel</h1>
        <p className="pp-sub" style={{ fontSize: 14 }}>Tus pisos, tus facturas y tus documentos de InterRoom, siempre a mano.</p>
        <EntrarForm next={next} errorInicial={searchParams.error ?? null} />
        <p className="pp-nota" style={{ textAlign: "center", marginTop: 20 }}>
          ¿Primera vez? <a className="pp-enlace" href="/propietario/registro">Crea tu cuenta</a>
        </p>
      </div>
    </div>
  );
}
