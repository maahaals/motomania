import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Cobranca, StatusOS } from "@/lib/os";

export interface OSPublica {
  loja: {
    nome_fantasia: string; razao_social: string; cnpj: string | null; endereco: string | null; numero: string | null;
    bairro: string | null; cidade: string | null; uf: string | null; telefone: string | null; whatsapp: string | null; email: string | null;
  };
  os: {
    numero: number; status: StatusOS; entrada_em: string; pronto_previsao: string | null; saida_em: string | null; garantia_ate: string | null;
    cliente: string; veiculo: string; placa: string | null; km: number | null; defeito: string | null; laudo: string | null;
    total_mao_obra: number; total_pecas: number; deslocamento: number; guincho: number; outros: number; descontos: number;
    adiantamento: number; total: number;
  };
  servicos: { descricao: string; cobranca: Cobranca; quantidade: number; valor_unitario: number; desconto: number; total: number }[];
  pecas: { descricao: string; numero_fabricante: string | null; unidade: string; quantidade: number; preco_unitario: number; desconto: number; total: number }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O.S. pelo token do link enviado ao cliente (sem login; só o que o cliente pode ver). */
export async function buscarOSPublica(token: string): Promise<OSPublica | null> {
  if (!UUID.test(token)) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.rpc("os_publica", { p_token: token });
  if (error || !data) return null;
  return data as OSPublica;
}
