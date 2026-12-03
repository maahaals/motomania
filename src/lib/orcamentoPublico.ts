import "server-only";
import { createClient } from "@supabase/supabase-js";

export interface OrcamentoPublico {
  loja: {
    nome_fantasia: string; razao_social: string; cnpj: string | null; endereco: string | null; numero: string | null;
    bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; telefone: string | null;
    whatsapp: string | null; email: string | null;
  };
  orcamento: {
    numero: number; status: string; data: string; validade: string | null; subtotal: number; desconto_itens: number;
    desconto: number; total: number; observacoes: string | null; cliente: string | null; cliente_telefone: string | null;
    cliente_documento: string | null;
  };
  itens: { descricao: string; numero_fabricante: string | null; unidade: string; quantidade: number; preco_unitario: number; desconto: number; total: number }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Busca o orçamento pelo token do link (sem login; só o que o cliente pode ver). */
export async function buscarOrcamentoPublico(token: string): Promise<OrcamentoPublico | null> {
  if (!UUID.test(token)) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.rpc("orcamento_publico", { p_token: token });
  if (error || !data) return null;
  return data as OrcamentoPublico;
}
