"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseAuthBrowser } from "../../../lib/propietario/supabaseBrowser";

// Se llega desde el email de recuperación (el callback ya dejó la sesión abierta).
export default function NuevaContrasena() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (password !== repetir) return setError("Las contraseñas no coinciden.");
    setEnviando(true);
    const { error: err } = await getSupabaseAuthBrowser().auth.updateUser({ password });
    setEnviando(false);
    if (err) return setError("El enlace ha caducado. Pide otro desde la pantalla de acceso.");
    router.replace("/propietario");
    router.refresh();
  }

  return (
    <div className="pp-acceso">
      <div className="pp-acceso-card">
        <div className="pp-eyebrow">Panel del propietario</div>
        <h1>Nueva contraseña</h1>
        <form className="pp-form" onSubmit={guardar} style={{ gap: 14, marginTop: 18 }}>
          <div>
            <label htmlFor="n-pass" className="pp-label">Contraseña nueva</label>
            <input id="n-pass" className="pp-input" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label htmlFor="n-pass2" className="pp-label">Repítela</label>
            <input id="n-pass2" className="pp-input" type="password" autoComplete="new-password" minLength={8} required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
          </div>
          {error && <p className="pp-error">{error}</p>}
          <button type="submit" className="pp-btn primario ancho" disabled={enviando}>{enviando ? "Guardando…" : "Guardar y entrar"}</button>
        </form>
      </div>
    </div>
  );
}
