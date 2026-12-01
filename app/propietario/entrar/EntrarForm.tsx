"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseAuthBrowser } from "../../../lib/propietario/supabaseBrowser";

type Proveedor = "google" | "apple";

export function BotonesSociales({ next }: { next: string }) {
  const [error, setError] = useState("");

  async function entrarCon(provider: Proveedor) {
    setError("");
    const { error: e } = await getSupabaseAuthBrowser().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/propietario/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (e) setError("Ese método de acceso aún no está disponible. Usa tu email.");
  }

  return (
    <div className="pp-social">
      <button type="button" className="pp-btn" onClick={() => entrarCon("google")}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Continuar con Google
      </button>
      <button type="button" className="pp-btn oscuro" onClick={() => entrarCon("apple")}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M16.4 12.6c0-2.5 2-3.7 2.1-3.7-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.5-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.3.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.8-1.1-2.8-4.2zM14 5.2c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z"/></svg>
        Continuar con Apple
      </button>
      {error && <p className="pp-error">{error}</p>}
    </div>
  );
}

export default function EntrarForm({ next, errorInicial }: { next: string; errorInicial: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(errorInicial ?? "");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    const { error: err } = await getSupabaseAuthBrowser().auth.signInWithPassword({ email: email.trim(), password });
    setEnviando(false);
    if (err) {
      setError(/confirm/i.test(err.message)
        ? "Aún no has verificado tu email. Revisa tu correo y pulsa el enlace."
        : "Email o contraseña incorrectos.");
      return;
    }
    router.replace(next);
    router.refresh();
  }

  async function recuperar() {
    setError("");
    setAviso("");
    if (!email.trim()) return setError("Escribe tu email y vuelve a pulsar «¿Olvidaste tu contraseña?».");
    await getSupabaseAuthBrowser().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/propietario/auth/callback?next=/propietario/nueva-contrasena`,
    });
    // Mismo mensaje exista o no la cuenta, para no revelar qué emails están dados de alta.
    setAviso("Si hay una cuenta con ese email, te hemos enviado un enlace para crear una contraseña nueva.");
  }

  return (
    <>
      <BotonesSociales next={next} />
      <div className="pp-separador">o con tu email</div>
      <form className="pp-form" onSubmit={entrar} style={{ gap: 14 }}>
        <div>
          <label htmlFor="email" className="pp-label">Email</label>
          <input id="email" className="pp-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="pp-label">Contraseña</label>
          <input id="password" className="pp-input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="pp-error">{error}</p>}
        {aviso && <p className="pp-ok-msg">{aviso}</p>}
        <button type="submit" className="pp-btn primario ancho" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
        <button type="button" className="pp-enlace" onClick={recuperar} style={{ alignSelf: "center" }}>¿Olvidaste tu contraseña?</button>
      </form>
    </>
  );
}
