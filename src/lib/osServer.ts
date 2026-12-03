import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import type { Cliente } from "@/lib/types";
import type { OrdemServico, OsHistorico, OsPagamento, OsPeca, OsServico } from "@/lib/os";

export interface OSCarregada {
  os: OrdemServico;
  servicos: OsServico[];
  pecas: OsPeca[];
  cliente: Cliente;
  pagamentos: OsPagamento[];
  historico: (OsHistorico & { usuario: string | null })[];
}

export async function carregarOS(id: number): Promise<OSCarregada | null> {
  const sb = await supabaseServer();
  const { data: os } = await sb.from("ordens_servico").select("*").eq("id", id).maybeSingle<OrdemServico>();
  if (!os) return null;
  const [s, p, c, pg, h, perfis] = await Promise.all([
    sb.from("os_servicos").select("*").eq("os_id", id).order("ordem"),
    sb.from("os_pecas").select("*").eq("os_id", id).order("ordem"),
    sb.from("clientes").select("*").eq("id", os.cliente_id).single(),
    sb.from("os_pagamentos").select("*").eq("os_id", id).order("created_at"),
    sb.from("os_historico").select("*").eq("os_id", id).order("id"),
    sb.from("perfis").select("id, nome"),
  ]);
  const nomes = new Map(((perfis.data ?? []) as { id: string; nome: string }[]).map((x) => [x.id, x.nome]));
  return {
    os,
    servicos: (s.data ?? []) as OsServico[],
    pecas: (p.data ?? []) as OsPeca[],
    cliente: c.data as Cliente,
    pagamentos: (pg.data ?? []) as OsPagamento[],
    historico: ((h.data ?? []) as OsHistorico[]).map((x) => ({ ...x, usuario: x.usuario_id ? nomes.get(x.usuario_id) ?? null : null })),
  };
}
