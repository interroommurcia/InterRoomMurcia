const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// Intl en es-ES no agrupa los miles de números de 4 cifras (3030,25): lo forzamos.
export function eur(n: number, decimales = 2): string {
  const [ent, dec] = Math.abs(n).toFixed(decimales).split(".");
  const conPuntos = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "−" : ""}${conPuntos}${dec ? `,${dec}` : ""} €`;
}

export function pct(n: number, decimales = 1): string {
  return `${n.toFixed(decimales).replace(".", ",")} %`;
}

export function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function nombreMes(iso: string): string {
  const d = new Date(iso);
  return `${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function hoyLargo(): string {
  const s = new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Madrid" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
