"use client";

import { useState } from "react";
import { getSupabaseAuthBrowser } from "../../../lib/propietario/supabaseBrowser";

export default function RegistroForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (password !== repetir) return setError("Las contraseñas no coinciden.");
    setEnviando(true);
    const { error: err } = await getSupabaseAuthBrowser().auth.signUp({
      email: email.trim(),
      password,
      // El email de verificación vuelve aquí y deja la sesión iniciada.
      options: { emailRedirectTo: `${window.location.origin}/propietario/auth/callback` },
    });
    setEnviando(false);
    if (err) return setError(/registered|exists/i.test(err.message) ? "Ya hay una cuenta con ese email. Entra o recupera tu contraseña." : err.message);
    setEnviado(true);
  }

  if (enviado) {
    return (
      <div className="pp-card" style={{ background: "var(--orange-light)", boxShadow: "none" }}>
        <b style={{ fontSize: 15 }}>Revisa tu correo</b>
        <p className="pp-nota" style={{ margin: "6px 0 0" }}>
          Te hemos enviado un email a <b>{email}</b> para verificar tu cuenta. Pulsa el enlace y entrarás directamente a tu panel.
        </p>
      </div>
    );
  }

  return (
    <form className="pp-form" onSubmit={registrar} style={{ gap: 14 }}>
      <div>
        <label htmlFor="r-email" className="pp-label">Email</label>
        <input id="r-email" className="pp-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label htmlFor="r-pass" className="pp-label">Contraseña</label>
        <input id="r-pass" className="pp-input" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div>
        <label htmlFor="r-pass2" className="pp-label">Repite la contraseña</label>
        <input id="r-pass2" className="pp-input" type="password" autoComplete="new-password" minLength={8} required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
      </div>
      {error && <p className="pp-error">{error}</p>}
      <button type="submit" className="pp-btn primario ancho" disabled={enviando}>{enviando ? "Creando cuenta…" : "Crear cuenta"}</button>
    </form>
  );
}
