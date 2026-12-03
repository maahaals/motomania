import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { carregarOS } from "@/lib/osServer";
import { ImprimirAuto } from "@/components/ImprimirAuto";
import { Assinaturas, CabecalhoLoja, DadosClienteVeiculo, dataHoraBR, ESTILO_A4, type Loja } from "@/components/os/ImpressaoOS";

export const metadata = { title: "Recibo de entrada" };

/** Recibo de entrada do veículo, em duas vias (loja e cliente) numa folha A4. */
export default async function ReciboEntrada({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const d = await carregarOS(Number(id));
  if (!d) notFound();
  const { os, cliente } = d;
  const sb = await supabaseServer();
  const { data: loja } = await sb.from("configuracoes").select("*").eq("id", 1).single<Loja>();

  const via = (nome: string) => (
    <div style={{ height: "134mm", overflow: "hidden" }}>
      <CabecalhoLoja loja={loja} titulo="Recibo de entrada de veículo" numero={os.numero} extra={<div style={{ fontSize: "10px" }}>{nome}</div>} />
      <table style={{ marginTop: "6px" }}>
        <tbody>
          <tr>
            <td><div className="rot">Entrada</div>{dataHoraBR(os.entrada_em)}</td>
            <td><div className="rot">Previsão de pronto</div>{dataHoraBR(os.pronto_previsao) || "a combinar"}</td>
          </tr>
        </tbody>
      </table>
      <DadosClienteVeiculo os={os} cliente={cliente} />
      <h2>Defeito / reclamação</h2>
      <div className="caixa" style={{ maxHeight: "18mm", overflow: "hidden" }}>{os.defeito}</div>
      <p style={{ fontSize: "9px", marginTop: "5px" }}>
        O veículo foi recebido nas condições acima para avaliação e orçamento. Nenhum serviço será executado sem a autorização do cliente.
        A loja não se responsabiliza por objetos não relacionados acima. Apresente este recibo na retirada.
      </p>
      <Assinaturas esquerda={`${cliente.nome} (cliente)`} direita={`${loja?.nome_fantasia ?? "Loja"} (recebido por)`} />
    </div>
  );

  return (
    <div className="imp">
      <style>{ESTILO_A4}</style>
      <ImprimirAuto />
      {via("Via da loja")}
      <div style={{ borderTop: "1px dashed #000", margin: "4mm 0", textAlign: "center", fontSize: "9px" }}>✂ recortar</div>
      {via("Via do cliente")}
    </div>
  );
}
