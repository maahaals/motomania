import { NextResponse } from "next/server";
import { provedorFiscal, type Rota } from "@/lib/fiscal/provedor";
import { respostaErro, sessaoComPapel } from "@/lib/fiscal/servidor";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Cancela o documento no provedor (prazos: NFC-e 30 min; NF-e 24 h; NFS-e conforme o município). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { sb, negado } = await sessaoComPapel("admin", "gerente");
  if (negado) return negado;
  try {
    const { id } = await ctx.params;
    const { motivo } = ((await req.json().catch(() => ({}))) ?? {}) as { motivo?: string };
    const justificativa = String(motivo ?? "").trim();
    if (justificativa.length < 15 || justificativa.length > 255) return NextResponse.json({ erro: "O motivo deve ter entre 15 e 255 caracteres." }, { status: 400 });
    const { data: doc } = await sb.from("documentos_fiscais").select("id, rota, referencia, status, ambiente").eq("id", Number(id)).single();
    if (!doc) return NextResponse.json({ erro: "Documento não encontrado." }, { status: 404 });
    if (doc.status !== "autorizado") {
      // nota rejeitada nunca valeu: só registra o cancelamento interno
      if (doc.status === "erro") {
        const { data, error } = await sb.rpc("atualizar_documento_fiscal", { p_id: doc.id, p_dados: { status: "cancelado", motivo_cancelamento: justificativa } });
        if (error) throw error;
        return NextResponse.json({ documento: data });
      }
      return NextResponse.json({ erro: "Só é possível cancelar documento autorizado." }, { status: 400 });
    }
    const provedor = provedorFiscal();
    if (provedor.ambiente !== doc.ambiente) return NextResponse.json({ erro: `Documento do ambiente "${doc.ambiente}", diferente do configurado agora.` }, { status: 400 });
    const r = await provedor.cancelar(doc.rota as Rota, doc.referencia, justificativa);
    const { data, error } = await sb.rpc("atualizar_documento_fiscal", {
      p_id: doc.id, p_dados: { status: "cancelado", motivo_cancelamento: justificativa, mensagem: r.mensagem ?? null, ...(r.url_xml ? { url_xml: r.url_xml } : {}) },
    });
    if (error) throw error;
    return NextResponse.json({ documento: data });
  } catch (e) {
    return respostaErro(e);
  }
}
