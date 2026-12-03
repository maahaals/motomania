import "server-only";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ErroProvedor } from "./provedor";

/** Sessão do usuário com papel permitido (as RPCs conferem de novo no banco). */
export async function sessaoComPapel(...papeis: string[]) {
  const sb = await supabaseServer();
  const { data: papel } = await sb.rpc("papel_atual");
  if (!papel || !papeis.includes(papel as string)) return { sb, negado: NextResponse.json({ erro: "Permissão negada." }, { status: 403 }) };
  return { sb, negado: null };
}

export function respostaErro(e: unknown) {
  const msg = e instanceof ErroProvedor || e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  return NextResponse.json({ erro: msg }, { status: e instanceof ErroProvedor && e.status === 401 ? 502 : 400 });
}

export const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
