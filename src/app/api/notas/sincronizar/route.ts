import { NextResponse } from "next/server";
import { provedorConfigurado, provedorFiscal } from "@/lib/fiscal/provedor";
import { respostaErro, sessaoComPapel, soDigitos } from "@/lib/fiscal/servidor";

export const runtime = "nodejs";
export const maxDuration = 60;

const CHAVE = "nfe_recebidas_versao";

/** Busca na SEFAZ (via provedor) as NF-e emitidas contra o CNPJ da loja e registra os resumos. */
export async function POST() {
  const { sb, negado } = await sessaoComPapel("admin", "gerente", "balcao");
  if (negado) return negado;
  const cfg = provedorConfigurado();
  if (!cfg.pronto) return NextResponse.json({ erro: `${cfg.falta} A busca automática será ativada na implantação do provedor fiscal; enquanto isso, importe o arquivo XML.` }, { status: 400 });
  try {
    const { data: loja } = await sb.from("configuracoes").select("cnpj").eq("id", 1).single();
    const cnpj = soDigitos(loja?.cnpj);
    if (cnpj.length !== 14) return NextResponse.json({ erro: "Preencha o CNPJ da loja em Configurações." }, { status: 400 });
    const { data: sinc } = await sb.from("sincronizacoes").select("valor").eq("chave", CHAVE).maybeSingle();
    const provedor = provedorFiscal();
    let versao = Number(sinc?.valor ?? 0) || 0;
    let novas = 0;
    let encontradas = 0;
    for (let pagina = 0; pagina < 10; pagina++) {
      const r = await provedor.listarRecebidas(cnpj, versao);
      encontradas += r.notas.length;
      if (r.notas.length) {
        const { data, error } = await sb.rpc("registrar_resumos_nfe", { p_notas: r.notas });
        if (error) throw error;
        novas += Number(data ?? 0);
      }
      const avancou = r.versao > versao;
      versao = r.versao;
      if (!avancou || r.notas.length < 100) break;
    }
    await sb.rpc("salvar_sincronizacao", { p_chave: CHAVE, p_valor: String(versao) });
    return NextResponse.json({ novas, encontradas });
  } catch (e) {
    return respostaErro(e);
  }
}
