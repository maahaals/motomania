import { NextResponse } from "next/server";
import { lerNFe } from "@/lib/nfeXml";
import { provedorFiscal } from "@/lib/fiscal/provedor";
import { respostaErro, sessaoComPapel } from "@/lib/fiscal/servidor";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Registra a ciência da operação (se preciso), baixa o XML completo e prepara a conferência. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, negado } = await sessaoComPapel("admin", "gerente", "balcao");
  if (negado) return negado;
  try {
    const { data: nota } = await sb.from("notas_entrada").select("id, chave, manifestacao, status").eq("id", Number(id)).maybeSingle();
    if (!nota) return NextResponse.json({ erro: "Nota não encontrada." }, { status: 404 });
    if (nota.status === "importada") return NextResponse.json({ erro: "Esta nota já foi importada." }, { status: 400 });
    const provedor = provedorFiscal();
    if (!nota.manifestacao) await provedor.manifestarCiencia(nota.chave);
    const xml = await provedor.baixarXmlRecebida(nota.chave);
    const lida = lerNFe(xml, "sefaz");
    const { error } = await sb.rpc("registrar_nota_entrada", { p_nota: { ...lida.nota, manifestacao: nota.manifestacao ?? "ciencia" }, p_itens: lida.itens });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
