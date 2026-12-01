"use client";

import { useState } from "react";

type Avisos = { factura: boolean; liquidacion: boolean; habitacion: boolean; documento: boolean };

const ETIQUETAS: [keyof Avisos, string][] = [
  ["factura", "Nueva factura disponible"],
  ["liquidacion", "Liquidación transferida"],
  ["habitacion", "Habitación libre o alquilada"],
  ["documento", "Documento a punto de caducar"],
];

export default function AvisosToggles({ inicial }: { inicial: Avisos }) {
  const [avisos, setAvisos] = useState(inicial);
  const [error, setError] = useState("");

  async function cambiar(k: keyof Avisos) {
    const antes = avisos;
    const despues = { ...avisos, [k]: !avisos[k] };
    setAvisos(despues);
    setError("");
    const r = await fetch("/api/propietario/avisos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [k]: despues[k] }),
    }).catch(() => null);
    if (!r?.ok) {
      setAvisos(antes);
      setError("No se pudo guardar. Inténtalo de nuevo.");
    }
  }

  return (
    <div>
      {ETIQUETAS.map(([k, label]) => (
        <button key={k} type="button" className="pp-switch-fila" aria-pressed={avisos[k]} onClick={() => cambiar(k)}>
          <span>{label}</span>
          <span className="pp-switch" />
        </button>
      ))}
      {error && <p className="pp-error" style={{ color: "#fca5a5", marginTop: 8 }}>{error}</p>}
    </div>
  );
}
