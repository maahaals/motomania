import { NextResponse } from "next/server";
import { provedorConfigurado } from "@/lib/fiscal/provedor";
import { respostaErro, sessaoComPapel } from "@/lib/fiscal/servidor";
import { carregarLoja, carregarOrigem, lerPedido, montar } from "@/lib/fiscal/emissao";

export const runtime = "nodejs";

/** Confere os dados antes de emitir: valor, problemas que impedem e avisos. */
export async function POST(req: Request) {
  const { sb, negado } = await sessaoComPapel("admin", "gerente", "balcao");
  if (negado) return negado;
  try {
    const p = lerPedido(await req.json().catch(() => null));
    const [loja, origem] = await Promise.all([carregarLoja(sb), carregarOrigem(sb, p.origem_tipo, p.origem_id)]);
    const r = montar(origem, loja, p.tipo);
    const cfg = provedorConfigurado();
    return NextResponse.json({
      valor: r.valor, rota: r.rota, problemas: r.problemas, avisos: r.avisos, payload: r.payload,
      provedor: { pronto: cfg.pronto, ambiente: cfg.ambiente, provedor: cfg.provedor, falta: cfg.falta ?? null },
    });
  } catch (e) {
    return respostaErro(e);
  }
}
