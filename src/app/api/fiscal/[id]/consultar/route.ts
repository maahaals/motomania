import { NextResponse } from "next/server";
import { provedorFiscal, type Rota } from "@/lib/fiscal/provedor";
import { respostaErro, sessaoComPapel } from "@/lib/fiscal/servidor";
import { dadosResposta } from "@/lib/fiscal/emissao";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Atualiza a situação do documento no provedor (NF-e e NFS-e são assíncronas). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { sb, negado } = await sessaoComPapel("admin", "gerente", "balcao");
  if (negado) return negado;
  try {
    const { id } = await ctx.params;
    const { data: doc } = await sb.from("documentos_fiscais").select("id, rota, referencia, status, ambiente").eq("id", Number(id)).single();
    if (!doc) return NextResponse.json({ erro: "Documento não encontrado." }, { status: 404 });
    if (doc.status === "cancelado") return NextResponse.json({ documento: doc });
    const provedor = provedorFiscal();
    if (provedor.ambiente !== doc.ambiente) return NextResponse.json({ erro: `Documento do ambiente "${doc.ambiente}", diferente do configurado agora (${provedor.ambiente}).` }, { status: 400 });
    const r = await provedor.consultar(doc.rota as Rota, doc.referencia);
    // não rebaixa um documento autorizado por falha de consulta
    if (doc.status === "autorizado" && r.status === "erro") return NextResponse.json({ documento: doc });
    const { data: atual, error } = await sb.rpc("atualizar_documento_fiscal", { p_id: doc.id, p_dados: dadosResposta(r) });
    if (error) throw error;
    return NextResponse.json({ documento: atual });
  } catch (e) {
    return respostaErro(e);
  }
}
