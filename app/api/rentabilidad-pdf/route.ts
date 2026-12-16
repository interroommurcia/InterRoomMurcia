import { NextRequest, NextResponse } from "next/server";
import { renderComparativaPdf } from "../../../lib/rentabilidad/pdf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Cuerpo inválido" }, { status: 400 });
  const n = (v: unknown, max: number) => Math.min(max, Math.max(0, Number(v) || 0));

  const buffer = await renderComparativaPdf({
    N: n(body.N, 30), Oc: n(body.Oc, 30), Mt: n(body.Mt, 12), Mh: n(body.Mh, 12),
    Rv: n(body.Rv, 100000), Rh: n(body.Rh, 10000), Gf: n(body.Gf, 10000), Cw: n(body.Cw, 10000), Cl: n(body.Cl, 10000),
  });
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="rentabilidad-interroom.pdf"',
    },
  });
}
