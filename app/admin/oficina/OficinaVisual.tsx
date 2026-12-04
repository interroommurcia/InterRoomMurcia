"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DEPARTAMENTOS,
  AUTOMATISMOS,
  SIN_CUBRIR,
  type Agente,
  type Estado,
} from "../../../lib/oficina";

/* ---------------- proyección isométrica ---------------- */
const TW = 28; // media anchura de baldosa
const TH = 14; // media altura de baldosa
const OX = 516;
const OY = 116;

function px(gx: number, gy: number): [number, number] {
  return [OX + (gx - gy) * TW, OY + (gx + gy) * TH];
}
function pt(gx: number, gy: number, z = 0) {
  const [x, y] = px(gx, gy);
  return `${x},${y - z}`;
}

/* ---------------- datos del mundo ---------------- */
const ESTADO_LABEL: Record<Estado, string> = {
  activo: "Trabaja solo",
  manual: "Le das al botón",
  pendiente: "Sin contratar",
};
const ESTADO_COLOR: Record<Estado, string> = {
  activo: "#22c55e",
  manual: "#f59e0b",
  pendiente: "#64748b",
};

type Sala = {
  nombre: string;
  emoji: string;
  gx: number;
  gy: number;
  w: number;
  h: number;
  suelo: [string, string];
};

const SALAS: Sala[] = [
  { nombre: "Recepción", emoji: "💬", gx: 0, gy: 0, w: 8, h: 6, suelo: ["#c98a5e", "#bd7e53"] },
  { nombre: "Dirección", emoji: "🗂️", gx: 8, gy: 0, w: 8, h: 6, suelo: ["#8c7cb4", "#8072a8"] },
  { nombre: "Marketing", emoji: "📣", gx: 16, gy: 0, w: 8, h: 10, suelo: ["#4f9e87", "#45917b"] },
  { nombre: "Propiedades", emoji: "🏠", gx: 0, gy: 6, w: 8, h: 6, suelo: ["#b08a53", "#a37e49"] },
  { nombre: "Conocimiento", emoji: "🧠", gx: 8, gy: 6, w: 8, h: 6, suelo: ["#5d84b0", "#5379a4"] },
  { nombre: "Sala de máquinas", emoji: "⏰", gx: 16, gy: 10, w: 8, h: 8, suelo: ["#55616f", "#4c5765"] },
  { nombre: "Mesas vacías", emoji: "🪑", gx: 0, gy: 12, w: 8, h: 6, suelo: ["#64707d", "#5b6673"] },
  { nombre: "Tu mesa", emoji: "🧑‍💻", gx: 8, gy: 12, w: 8, h: 6, suelo: ["#a08b63", "#947f59"] },
];

/** mesa (origen 2x1) y casilla donde se planta el muñeco */
const PUESTOS: Record<string, { mesa: [number, number]; yo: [number, number]; pelo: string }> = {
  Roomi: { mesa: [2.4, 2], yo: [3, 3.5], pelo: "#f97316" },
  Gladis: { mesa: [10.4, 2], yo: [11, 3.5], pelo: "#7c3aed" },
  Redactor: { mesa: [16.5, 0.4], yo: [17.1, 1.9], pelo: "#0ea5e9" },
  Auditor: { mesa: [20.5, 0.4], yo: [21.1, 1.9], pelo: "#eab308" },
  Corrector: { mesa: [16.5, 3.2], yo: [17.1, 4.7], pelo: "#ef4444" },
  "Guionista TikTok": { mesa: [20.5, 3.2], yo: [21.1, 4.7], pelo: "#ec4899" },
  Ilustrador: { mesa: [16.5, 6], yo: [17.1, 7.5], pelo: "#a855f7" },
  Montador: { mesa: [20.5, 6], yo: [21.1, 7.5], pelo: "#f43f5e" },
  "redactor-articulos": { mesa: [18.5, 8.4], yo: [19.1, 9.9], pelo: "#14b8a6" },
  "Descriptor de fotos": { mesa: [1.2, 8], yo: [1.8, 9.5], pelo: "#8b5cf6" },
  "Descriptor de ficha": { mesa: [4.8, 8], yo: [5.4, 9.5], pelo: "#f59e0b" },
  "Lector de documentos": { mesa: [10.4, 8], yo: [11, 9.5], pelo: "#38bdf8" },
};

/** tabiques: [gx1, gy1, gx2, gy2] */
const TABIQUES: [number, number, number, number][] = [
  [8, 0, 8, 2.4], [8, 3.6, 8, 6],
  [16, 0, 16, 2.4], [16, 3.6, 16, 10],
  [0, 6, 2.4, 6], [3.6, 6, 8, 6],
  [8, 6, 10.4, 6], [11.6, 6, 16, 6],
  [8, 6, 8, 8.4], [8, 9.6, 8, 12],
  [0, 12, 2.4, 12], [3.6, 12, 8, 12],
  [8, 12, 10.4, 12], [11.6, 12, 16, 12],
  [8, 12, 8, 18],
  [16, 10, 24, 10],
  [16, 10, 16, 18],
];

type Seleccion =
  | { tipo: "agente"; agente: Agente; dep: string }
  | { tipo: "crons" }
  | { tipo: "vacantes" }
  | { tipo: "humano" }
  | null;

/** oscurece un hex (#rrggbb) multiplicando sus canales */
function oscuro(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}

function modeloCorto(m: string) {
  return m.replace(/^claude-/, "");
}

/* ---------------- piezas 3D ---------------- */
function Caja({
  gx,
  gy,
  sx,
  sy,
  h,
  z = 0,
  color,
}: {
  gx: number;
  gy: number;
  sx: number;
  sy: number;
  h: number;
  z?: number;
  color: [string, string, string];
}) {
  const top = z + h;
  return (
    <g>
      <polygon
        points={`${pt(gx, gy + sy, z)} ${pt(gx + sx, gy + sy, z)} ${pt(gx + sx, gy + sy, top)} ${pt(gx, gy + sy, top)}`}
        fill={color[1]}
      />
      <polygon
        points={`${pt(gx + sx, gy, z)} ${pt(gx + sx, gy + sy, z)} ${pt(gx + sx, gy + sy, top)} ${pt(gx + sx, gy, top)}`}
        fill={color[2]}
      />
      <polygon
        points={`${pt(gx, gy, top)} ${pt(gx + sx, gy, top)} ${pt(gx + sx, gy + sy, top)} ${pt(gx, gy + sy, top)}`}
        fill={color[0]}
      />
    </g>
  );
}

function Muneco({
  gx,
  gy,
  pelo,
  emoji,
  nombre,
  estado,
  sel,
  traje = true,
}: {
  gx: number;
  gy: number;
  pelo: string;
  emoji: string;
  nombre: string;
  estado: Estado;
  sel: boolean;
  traje?: boolean;
}) {
  const [x, y] = px(gx, gy);
  const ancho = Math.max(nombre.length * 6.1 + 26, 64);
  return (
    <g transform={`translate(${x},${y})`} className={`of-mun${sel ? " is-sel" : ""}`}>
      <ellipse cx={0} cy={0} rx={14} ry={7} fill="rgba(0,0,0,0.3)" />
      {/* piernas */}
      <rect x={-7} y={-13} width={6} height={13} rx={2} fill="#2f3b52" />
      <rect x={1} y={-13} width={6} height={13} rx={2} fill="#2f3b52" />
      {/* cuerpo */}
      {traje ? (
        <>
          <path d="M-10,-13 q0,-18 10,-18 q10,0 10,18 z" fill={oscuro(pelo, 0.46)} />
          <path d="M-4.2,-29.5 L4.2,-29.5 L0,-13.5 z" fill="#eef2f7" />
          <path d="M-4.2,-29.5 L-0.8,-21 L-7,-17.5 z" fill={oscuro(pelo, 0.34)} />
          <path d="M4.2,-29.5 L0.8,-21 L7,-17.5 z" fill={oscuro(pelo, 0.34)} />
          <path d="M0,-28 L-1.9,-25.4 L0,-15 L1.9,-25.4 z" fill={pelo} />
          <rect x={-3.4} y={-31.2} width={6.8} height={2.8} rx={1.2} fill="#f8fafc" />
        </>
      ) : (
        <path d="M-10,-13 q0,-18 10,-18 q10,0 10,18 z" fill={pelo} />
      )}
      <path d="M-10,-13 q0,-18 10,-18 q10,0 10,18 z" fill="rgba(0,0,0,0.16)" clipPath="url(#of-media)" />
      {/* cuello y cabeza */}
      <rect x={-3} y={-34} width={6} height={5} fill="#e8b48c" />
      <circle cx={0} cy={-42} r={10} fill="#f3c9a3" />
      <path d="M-10,-44 a10,10 0 0 1 20,0 q-10,-6 -20,0 z" fill={pelo} />
      <circle cx={-3.4} cy={-42} r={1.5} fill="#1f2937" />
      <circle cx={3.4} cy={-42} r={1.5} fill="#1f2937" />
      <path d="M-3,-38 q3,2.4 6,0" stroke="#1f2937" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      {/* cartel */}
      <g transform="translate(0,-66)">
        <rect x={-ancho / 2} y={-13} width={ancho} height={20} rx={9} fill="#0f172a" opacity={0.92} />
        <rect
          x={-ancho / 2}
          y={-13}
          width={ancho}
          height={20}
          rx={9}
          fill="none"
          stroke={sel ? "#ea6a12" : "rgba(148,163,184,0.45)"}
          strokeWidth={sel ? 2 : 1}
        />
        <circle cx={-ancho / 2 + 11} cy={-3} r={4} fill={ESTADO_COLOR[estado]}>
          {estado === "activo" && (
            <animate attributeName="opacity" values="1;0.25;1" dur="2.2s" repeatCount="indefinite" />
          )}
        </circle>
        <text x={9 - ancho / 2 + 11} y={1} className="of-plate">
          {nombre}
        </text>
        <polygon points={`-5,7 5,7 0,13`} fill="#0f172a" opacity={0.92} />
      </g>
      <text x={0} y={-83} textAnchor="middle" fontSize={15}>
        {emoji}
      </text>
    </g>
  );
}

function Mesa({ gx, gy, color }: { gx: number; gy: number; color: [string, string, string] }) {
  return (
    <g>
      <Caja gx={gx} gy={gy} sx={2} sy={1} h={13} color={color} />
      {/* monitor */}
      <Caja gx={gx + 0.25} gy={gy + 0.3} sx={0.12} sy={0.5} h={14} z={13} color={["#475569", "#334155", "#1e293b"]} />
      <Caja gx={gx + 1.2} gy={gy + 0.35} sx={0.5} sy={0.35} h={3} z={13} color={["#cbd5e1", "#94a3b8", "#64748b"]} />
    </g>
  );
}

/* ---------------- escena ---------------- */
export function OficinaVisual() {
  const [sel, setSel] = useState<Seleccion>(null);

  const agentes = useMemo(
    () => DEPARTAMENTOS.flatMap((d) => d.agentes.map((a) => ({ a, dep: d.nombre }))),
    []
  );
  const autonomos = agentes.filter(({ a }) => a.estado === "activo").length;
  const selNombre = sel?.tipo === "agente" ? sel.agente.nombre : null;

  /* entidades ordenadas por profundidad (pintor) */
  const entidades: { key: string; depth: number; node: JSX.Element }[] = [];

  for (const { a, dep } of agentes) {
    const p = PUESTOS[a.nombre];
    if (!p) continue;
    const [mx, my] = p.mesa;
    const [yx, yy] = p.yo;
    entidades.push({
      key: a.nombre,
      depth: mx + my,
      node: (
        <g
          className={`of-click${selNombre === a.nombre ? " is-sel" : ""}`}
          onClick={() => setSel({ tipo: "agente", agente: a, dep })}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") setSel({ tipo: "agente", agente: a, dep });
          }}
        >
          <polygon
            className="of-hit"
            points={`${pt(mx - 0.4, my - 0.4)} ${pt(mx + 2.4, my - 0.4)} ${pt(mx + 2.4, my + 2.2)} ${pt(mx - 0.4, my + 2.2)}`}
          />
          <Mesa gx={mx} gy={my} color={["#c99a63", "#9c7345", "#7d5a35"]} />
          <Muneco
            gx={yx}
            gy={yy}
            pelo={p.pelo}
            emoji={a.emoji}
            nombre={a.nombre}
            estado={a.estado}
            sel={selNombre === a.nombre}
          />
        </g>
      ),
    });
  }

  // racks de la sala de máquinas
  const racks = AUTOMATISMOS.map((c, i) => ({
    gx: 17 + (i % 4) * 1.5,
    gy: 11.6 + Math.floor(i / 4) * 2.6,
  }));
  entidades.push({
    key: "crons",
    depth: 17 + 11.6,
    node: (
      <g
        className={`of-click${sel?.tipo === "crons" ? " is-sel" : ""}`}
        onClick={() => setSel({ tipo: "crons" })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setSel({ tipo: "crons" });
        }}
      >
        <polygon
          className="of-hit"
          points={`${pt(16.6, 11.2)} ${pt(23.4, 11.2)} ${pt(23.4, 15.4)} ${pt(16.6, 15.4)}`}
        />
        {racks.map((r, i) => (
          <g key={i}>
            <Caja gx={r.gx} gy={r.gy} sx={1} sy={1} h={38} color={["#334155", "#1e293b", "#172033"]} />
            <circle {...(() => {
              const [x, y] = px(r.gx + 0.5, r.gy + 0.5);
              return { cx: x, cy: y - 34 };
            })()} r={3.4} fill="#22c55e">
              <animate
                attributeName="opacity"
                values="1;0.2;1"
                dur={`${1.5 + i * 0.25}s`}
                repeatCount="indefinite"
              />
            </circle>
          </g>
        ))}
      </g>
    ),
  });

  // mesas vacías
  const vacias: [number, number][] = [
    [1.2, 13.4],
    [4.6, 13.4],
    [1.2, 15.8],
    [4.6, 15.8],
  ];
  entidades.push({
    key: "vacantes",
    depth: 1.2 + 13.4,
    node: (
      <g
        className={`of-click${sel?.tipo === "vacantes" ? " is-sel" : ""}`}
        onClick={() => setSel({ tipo: "vacantes" })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setSel({ tipo: "vacantes" });
        }}
      >
        <polygon
          className="of-hit"
          points={`${pt(0.6, 13)} ${pt(7.2, 13)} ${pt(7.2, 17.4)} ${pt(0.6, 17.4)}`}
        />
        {vacias.map(([gx, gy], i) => (
          <g key={i} opacity={0.6}>
            <Caja gx={gx} gy={gy} sx={1.6} sy={1} h={11} color={["#6b7684", "#56606d", "#454e59"]} />
            <text
              {...(() => {
                const [x, y] = px(gx + 0.8, gy + 0.5);
                return { x, y: y - 24 };
              })()}
              textAnchor="middle"
              fontSize={16}
              opacity={0.7}
            >
              ❓
            </text>
          </g>
        ))}
      </g>
    ),
  });

  // tu mesa
  entidades.push({
    key: "humano",
    depth: 10.4 + 14,
    node: (
      <g
        className={`of-click${sel?.tipo === "humano" ? " is-sel" : ""}`}
        onClick={() => setSel({ tipo: "humano" })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setSel({ tipo: "humano" });
        }}
      >
        <polygon
          className="of-hit"
          points={`${pt(10, 13.6)} ${pt(12.8, 13.6)} ${pt(12.8, 16.2)} ${pt(10, 16.2)}`}
        />
        <Mesa gx={10.4} gy={14} color={["#c99a63", "#9c7345", "#7d5a35"]} />
        <Muneco
          gx={11}
          gy={15.5}
          pelo="#ea6a12"
          emoji="🧑‍💻"
          nombre="Tú"
          estado="manual"
          traje={false}
          sel={sel?.tipo === "humano"}
        />
      </g>
    ),
  });

  entidades.sort((a, b) => a.depth - b.depth);

  const WALL_H = 86;

  return (
    <div className="of-layout">
      <div className="of-plano">
        <svg viewBox="0 0 1200 762" role="img" aria-label="Oficina isométrica de agentes de IA">
          <defs>
            <clipPath id="of-media">
              <rect x={-10} y={-13} width={10} height={20} />
            </clipPath>
            <linearGradient id="of-cielo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#101a2e" />
              <stop offset="100%" stopColor="#0a0f1a" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="1200" height="762" rx="18" fill="url(#of-cielo)" />
          <text x="26" y="36" className="of-titulo">
            INTERROOM · PLANTA IA
          </text>
          <text x="1174" y="36" textAnchor="end" className="of-titulo-sub">
            {agentes.length} agentes · {autonomos} sin supervisión
          </text>

          {/* paredes del fondo */}
          <polygon
            points={`${pt(0, 0)} ${pt(24, 0)} ${pt(24, 0, WALL_H)} ${pt(0, 0, WALL_H)}`}
            fill="#273349"
          />
          <polygon
            points={`${pt(0, 0)} ${pt(0, 18)} ${pt(0, 18, WALL_H)} ${pt(0, 0, WALL_H)}`}
            fill="#1e2838"
          />
          {/* ventanas */}
          {[3, 9, 15, 21].map((g) => (
            <polygon
              key={`v${g}`}
              points={`${pt(g, 0, 30)} ${pt(g + 2.4, 0, 30)} ${pt(g + 2.4, 0, 68)} ${pt(g, 0, 68)}`}
              fill="#4b6a93"
              opacity={0.75}
            />
          ))}
          {[3, 9, 15].map((g) => (
            <polygon
              key={`w${g}`}
              points={`${pt(0, g, 30)} ${pt(0, g + 2.4, 30)} ${pt(0, g + 2.4, 68)} ${pt(0, g, 68)}`}
              fill="#3c5878"
              opacity={0.7}
            />
          ))}

          {/* suelos */}
          {SALAS.map((s) => (
            <g key={s.nombre}>
              {Array.from({ length: s.w }).map((_, i) =>
                Array.from({ length: s.h }).map((_, j) => {
                  const gx = s.gx + i;
                  const gy = s.gy + j;
                  return (
                    <polygon
                      key={`${gx}-${gy}`}
                      points={`${pt(gx, gy)} ${pt(gx + 1, gy)} ${pt(gx + 1, gy + 1)} ${pt(gx, gy + 1)}`}
                      fill={s.suelo[(gx + gy) % 2]}
                    />
                  );
                })
              )}
            </g>
          ))}

          {/* tabiques */}
          {TABIQUES.map(([ax, ay, bx, by], i) => (
            <g key={i}>
              <polygon
                points={`${pt(ax, ay)} ${pt(bx, by)} ${pt(bx, by, 26)} ${pt(ax, ay, 26)}`}
                fill={ax === bx ? "#8ea0b8" : "#a6b6cb"}
              />
              <polygon
                points={`${pt(ax, ay, 26)} ${pt(bx, by, 26)} ${pt(bx, by, 29)} ${pt(ax, ay, 29)}`}
                fill="#c3d0e0"
              />
            </g>
          ))}

          {/* carteles de sala */}
          {SALAS.map((s) => {
            const [x, y] = px(s.gx + s.w / 2, s.gy + 0.4);
            const ancho = s.nombre.length * 6.4 + 34;
            return (
              <g key={`t-${s.nombre}`}>
                <rect x={x - ancho / 2} y={y - 25} width={ancho} height={18} rx={9} fill="#0b1220" opacity={0.72} />
                <text x={x} y={y - 12} textAnchor="middle" className="of-sala">
                  {s.emoji} {s.nombre.toUpperCase()}
                </text>
              </g>
            );
          })}

          {/* muebles y personajes, por profundidad */}
          {entidades.map((e) => (
            <g key={e.key}>{e.node}</g>
          ))}
        </svg>

        <div className="of-leyenda">
          <span>
            <i style={{ background: ESTADO_COLOR.activo }} /> Trabaja solo
          </span>
          <span>
            <i style={{ background: ESTADO_COLOR.manual }} /> Le das al botón
          </span>
          <span className="of-leyenda-hint">Pincha en cualquier muñeco</span>
        </div>
      </div>

      <aside className="of-panel">
        {sel === null && (
          <>
            <h3>Tu plantilla de IA</h3>
            <p className="of-panel-intro">
              {agentes.length} agentes repartidos en {DEPARTAMENTOS.length} departamentos. Solo{" "}
              <strong>{autonomos}</strong> trabajan sin que tú hagas nada: Roomi atiende la web y Gladis
              responde por Telegram. El resto son botones que aprietas tú.
            </p>
            <div className="of-panel-lista">
              {DEPARTAMENTOS.map((d) => (
                <div key={d.nombre} className="of-panel-row">
                  <span>
                    {d.emoji} {d.nombre}
                  </span>
                  <span>{d.agentes.length}</span>
                </div>
              ))}
            </div>
            <p className="of-panel-foot">
              Casi todos van por <code>ANTHROPIC_API_KEY</code> (Haiku barato, Sonnet equilibrado, Opus
              el que mejor escribe). El Ilustrador tira de <code>GEMINI_API_KEY</code> y el Montador no
              gasta IA: monta el vídeo en tu navegador.
            </p>
          </>
        )}

        {sel?.tipo === "agente" && (
          <>
            <div className="of-panel-head">
              <span className="of-panel-avatar">{sel.agente.emoji}</span>
              <div>
                <h3>{sel.agente.nombre}</h3>
                <p>{sel.agente.puesto}</p>
              </div>
            </div>
            <div className="of-chips">
              <span
                className="of-chip"
                style={{
                  background: ESTADO_COLOR[sel.agente.estado] + "22",
                  color: ESTADO_COLOR[sel.agente.estado],
                }}
              >
                {ESTADO_LABEL[sel.agente.estado]}
              </span>
              <span className="of-chip">{modeloCorto(sel.agente.modelo)}</span>
              <span className="of-chip">{sel.dep}</span>
            </div>
            <ul className="of-hace">
              {sel.agente.hace.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            <div className="of-bloque">
              <strong>Cómo se le pide</strong>
              {sel.agente.activacion}
            </div>
            {sel.agente.ojo && (
              <div className="of-bloque of-bloque-ojo">
                <strong>Ojo</strong>
                {sel.agente.ojo}
              </div>
            )}
            {sel.agente.enlace && (
              <Link href={sel.agente.enlace} className="of-cta">
                Ver su trabajo en {sel.agente.enlace} →
              </Link>
            )}
            <code className="of-codigo">{sel.agente.codigo}</code>
          </>
        )}

        {sel?.tipo === "crons" && (
          <>
            <h3>⏰ Sala de máquinas</h3>
            <p className="of-panel-intro">
              Tareas programadas en Vercel. Corren solas, no gastan IA y nadie las supervisa.
            </p>
            <div className="of-panel-lista">
              {AUTOMATISMOS.map((c) => (
                <div key={c.path} className="of-panel-row of-panel-row-col">
                  <span>
                    <strong>{c.que}</strong>
                    <br />
                    <code>{c.path}</code>
                  </span>
                  <span>{c.cuando}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {sel?.tipo === "vacantes" && (
          <>
            <h3>🪑 Mesas vacías</h3>
            <p className="of-panel-intro">
              Trabajo que hoy no toca ningún agente. Sirve para decidir qué merece la pena automatizar
              después.
            </p>
            <ul className="of-hace">
              {SIN_CUBRIR.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </>
        )}

        {sel?.tipo === "humano" && (
          <>
            <h3>🧑‍💻 Tu mesa</h3>
            <p className="of-panel-intro">
              De {agentes.length} agentes, {agentes.length - autonomos} no se mueven hasta que tú
              aprietas un botón en el backoffice o escribes por Telegram. Los otros {autonomos} atienden
              solos: Roomi en la web y Gladis cuando le hablas.
            </p>
            <p className="of-panel-foot">
              Esa es la foto pragmática: la oficina no funciona sin ti, pero te quita la redacción, las
              descripciones, la primera respuesta al cliente y la contabilidad de consulta.
            </p>
          </>
        )}

        {sel !== null && (
          <button type="button" className="of-cerrar" onClick={() => setSel(null)}>
            ← Volver al resumen
          </button>
        )}
      </aside>
    </div>
  );
}
