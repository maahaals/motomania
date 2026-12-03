import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { carregarOS } from "@/lib/osServer";
import { COBRANCAS, STATUS_OS } from "@/lib/os";
import { FORMAS } from "@/lib/vendas";
import { dinheiro, quantidade } from "@/lib/utils";
import type { FormaPagamento } from "@/lib/types";
import { ImprimirAuto } from "@/components/ImprimirAuto";
import { Assinaturas, CabecalhoLoja, DadosClienteVeiculo, dataBR, dataHoraBR, ESTILO_A4, type Loja } from "@/components/os/ImpressaoOS";

export const metadata = { title: "Imprimir O.S." };

/** O.S. completa em A4: dados, mão de obra, peças, laudo, resumo financeiro e assinaturas. */
export default async function ImprimirOS({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const d = await carregarOS(Number(id));
  if (!d) notFound();
  const { os, servicos, pecas, cliente, pagamentos } = d;
  const sb = await supabaseServer();
  const [{ data: loja }, { data: tecs }] = await Promise.all([
    sb.from("configuracoes").select("*").eq("id", 1).single<Loja>(),
    sb.from("tecnicos").select("id, nome"),
  ]);
  const tecnico = (tid: number | null) => (tecs ?? []).find((t) => t.id === tid)?.nome ?? "";
  const descontos = Number(os.desconto_itens) + Number(os.desconto);
  const restante = Number(os.total) - Number(os.adiantamento);
  const linhaResumo = (rot: string, v: number, forte = false) => (
    <tr style={forte ? { fontWeight: 700, fontSize: "13px" } : undefined}><td>{rot}</td><td className="n">{dinheiro(v)}</td></tr>
  );

  return (
    <div className="imp">
      <style>{ESTILO_A4}</style>
      <ImprimirAuto />
      <CabecalhoLoja loja={loja} titulo="Ordem de Serviço" numero={os.numero} extra={<div style={{ fontWeight: 700 }}>{STATUS_OS[os.status].rotulo}</div>} />

      <table style={{ marginTop: "6px" }}>
        <tbody>
          <tr>
            <td><div className="rot">Entrada</div>{dataHoraBR(os.entrada_em)}</td>
            <td><div className="rot">{os.pronto_em ? "Pronta em" : "Previsão"}</div>{dataHoraBR(os.pronto_em ?? os.pronto_previsao)}</td>
            <td><div className="rot">Saída</div>{dataHoraBR(os.saida_em)}</td>
            <td><div className="rot">Garantia até</div>{dataBR(os.garantia_ate)}</td>
            <td><div className="rot">Técnico responsável</div>{tecnico(os.tecnico_id)}</td>
          </tr>
        </tbody>
      </table>

      <DadosClienteVeiculo os={os} cliente={cliente} />

      <h2>Defeito / reclamação</h2>
      <div className="caixa">{os.defeito}</div>

      {servicos.length > 0 && (
        <>
          <h2>Mão de obra</h2>
          <table>
            <thead><tr><th>Serviço</th><th>Data</th><th>Cobrança</th><th className="n">Qtd/h</th><th className="n">Valor</th><th className="n">Desc.</th><th>Técnico</th><th className="n">Total</th></tr></thead>
            <tbody>
              {servicos.map((s) => (
                <tr key={s.id}>
                  <td>{s.descricao}</td><td>{dataBR(s.data)}</td><td>{COBRANCAS[s.cobranca]}</td>
                  <td className="n">{quantidade(s.quantidade)}</td><td className="n">{dinheiro(s.valor_unitario)}</td>
                  <td className="n">{Number(s.desconto) ? dinheiro(s.desconto) : ""}</td><td>{tecnico(s.tecnico_id)}</td><td className="n">{dinheiro(s.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {pecas.length > 0 && (
        <>
          <h2>Peças</h2>
          <table>
            <thead><tr><th>Nº peça</th><th>Descrição</th><th className="n">Qtd</th><th className="n">Unitário</th><th className="n">Desc.</th><th className="n">Total</th></tr></thead>
            <tbody>
              {pecas.map((p) => (
                <tr key={p.id}>
                  <td>{p.numero_fabricante || p.codigo_barras}</td><td>{p.descricao}</td>
                  <td className="n">{quantidade(p.quantidade)} {p.unidade}</td><td className="n">{dinheiro(p.preco_unitario)}</td>
                  <td className="n">{Number(p.desconto) ? dinheiro(p.desconto) : ""}</td><td className="n">{dinheiro(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
        <div style={{ flex: 1 }}>
          <h2>Laudo técnico</h2>
          <div className="caixa" style={{ minHeight: "60px" }}>{os.laudo}</div>
          {os.observacoes && (<><h2>Observações</h2><div className="caixa">{os.observacoes}</div></>)}
          {pagamentos.length > 0 && (
            <>
              <h2>Pagamentos</h2>
              <table>
                <tbody>
                  {pagamentos.map((p) => (
                    <tr key={p.id}>
                      <td>{dataBR(p.created_at)} · {FORMAS[p.forma as FormaPagamento]}{p.parcelas > 1 ? ` ${p.parcelas}x` : ""}{p.adiantamento ? " (adiantamento)" : ""}</td>
                      <td className="n">{dinheiro(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
        <div style={{ width: "65mm" }}>
          <h2>Resumo</h2>
          <table>
            <tbody>
              {linhaResumo("Mão de obra", Number(os.total_mao_obra))}
              {linhaResumo("Peças", Number(os.total_pecas))}
              {Number(os.deslocamento) > 0 && linhaResumo("Deslocamento", Number(os.deslocamento))}
              {Number(os.guincho) > 0 && linhaResumo("Guincho", Number(os.guincho))}
              {Number(os.outros) > 0 && linhaResumo("Outros", Number(os.outros))}
              {descontos > 0 && linhaResumo("Descontos", -descontos)}
              {linhaResumo("Valor total", Number(os.total), true)}
              {Number(os.adiantamento) > 0 && linhaResumo("Adiantamento", -Number(os.adiantamento))}
              {os.status !== "entregue" && os.status !== "cancelada" && linhaResumo("Restante", restante, true)}
            </tbody>
          </table>
        </div>
      </div>

      <p style={{ marginTop: "10px", fontSize: "10px" }}>
        Garantia dos serviços e peças conforme o Código de Defesa do Consumidor, contada a partir da entrega do veículo, não cobrindo mau uso, acidentes ou
        intervenção de terceiros. Declaro estar de acordo com os serviços e valores acima.
      </p>
      <Assinaturas esquerda={`${cliente.nome} (cliente)`} direita={loja?.nome_fantasia ?? "Loja"} />
    </div>
  );
}
