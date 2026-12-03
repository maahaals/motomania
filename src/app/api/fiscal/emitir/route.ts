import { NextResponse } from "next/server";
import { ErroProvedor, provedorConfigurado, provedorFiscal } from "@/lib/fiscal/provedor";
import { respostaErro, sessaoComPapel } from "@/lib/fiscal/servidor";
import { carregarLoja, carregarOrigem, dadosResposta, lerPedido, montar } from "@/lib/fiscal/emissao";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Emite a nota de produtos (NF-e/NFC-e) ou de serviços (NFS-e) de uma venda ou O.S. */
export async function POST(req: Request) {
  const { sb, negado } = await sessaoComPapel("admin", "gerente", "balcao");
  if (negado) return negado;
  const cfg = provedorConfigurado();
  if (!cfg.pronto) return NextResponse.json({ erro: `${cfg.falta} A emissão será ativada na implantação do provedor fiscal.` }, { status: 400 });
  try {
    const p = lerPedido(await req.json().catch(() => null));
    const [loja, origem] = await Promise.all([carregarLoja(sb), carregarOrigem(sb, p.origem_tipo, p.origem_id)]);
    const previa = montar(origem, loja, p.tipo);
    if (previa.problemas.length) return NextResponse.json({ erro: "Corrija antes de emitir:", problemas: previa.problemas }, { status: 422 });

    const provedor = provedorFiscal();
    const { data: doc, error } = await sb
      .rpc("iniciar_documento_fiscal", {
        p_tipo: p.tipo, p_rota: previa.rota, p_origem_tipo: p.origem_tipo, p_origem_id: p.origem_id,
        p_valor: previa.valor, p_ambiente: provedor.ambiente, p_provedor: provedor.nome,
      })
      .single<{ id: number; referencia: string; numero_dps: number | null }>();
    if (error || !doc) throw error ?? new Error("Não foi possível registrar o documento.");

    const final = montar(origem, loja, p.tipo, doc.numero_dps);
    let dados: Record<string, unknown>;
    try {
      dados = dadosResposta(await provedor.emitir(final.rota, doc.referencia, final.payload));
    } catch (e) {
      // Erro do provedor (rejeição/HTTP): marca erro. Falha de rede/tempo: fica "processando" para consultar depois.
      dados = e instanceof ErroProvedor
        ? { status: "erro", mensagem: e.message, resposta: (e.detalhes as object) ?? null }
        : { status: "processando", mensagem: "Sem resposta do provedor. Use “Consultar” em instantes." };
    }
    const { data: atual, error: e2 } = await sb.rpc("atualizar_documento_fiscal", { p_id: doc.id, p_dados: { ...dados, payload: final.payload } });
    if (e2) throw e2;
    return NextResponse.json({ documento: atual });
  } catch (e) {
    return respostaErro(e);
  }
}
