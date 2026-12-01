import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAuthServer } from "../../../lib/propietario/supabaseServer";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  await getSupabaseAuthServer().auth.signOut();
  return NextResponse.redirect(new URL("/propietario/entrar", req.url), { status: 303 });
}
