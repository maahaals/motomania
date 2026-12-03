import type { ReactNode } from "react";
import type { Cliente } from "@/lib/types";
import { formatarDocumento, formatarTelefone } from "@/lib/vendas";
import { formatarPlaca, type OrdemServico } from "@/lib/os";

export interface Loja {
  nome_fantasia: string;
  razao_social: string;
  cnpj: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
}

export const ESTILO_A4 = `
  @page { size: A4; margin: 10mm; }
  body { background: #fff; }
  .imp { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #000; }
  .imp table { width: 100%; border-collapse: collapse; }
  .imp th, .imp td { border: 1px solid #999; padding: 3px 5px; text-align: left; vertical-align: top; }
  .imp th { background: #eee; font-size: 10px; text-transform: uppercase; }
  .imp .n { text-align: right; white-space: nowrap; }
  .imp h2 { font-size: 11px; text-transform: uppercase; margin: 8px 0 3px; background: #222; color: #fff; padding: 2px 6px; }
  .imp .caixa { border: 1px solid #999; padding: 4px 6px; min-height: 18px; white-space: pre-wrap; }
  .imp .rot { font-size: 9px; text-transform: uppercase; color: #555; }
  @media screen { .imp { max-width: 190mm; margin: 10mm auto; } }
`;

export const dataBR = (v: string | null | undefined) =>
  v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
export const dataHoraBR = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";

export function CabecalhoLoja({ loja, titulo, numero, extra }: { loja: Loja | null; titulo: string; numero: number; extra?: ReactNode }) {
  const end = [loja?.endereco && `${loja.endereco}${loja.numero ? `, ${loja.numero}` : ""}`, loja?.bairro, loja?.cidade && `${loja.cidade}/${loja.uf ?? ""}`]
    .filter(Boolean).join(" - ");
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", borderBottom: "2px solid #000", paddingBottom: "6px" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/motomania-logo.svg" alt="" style={{ width: "20mm", height: "20mm" }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: "15px", fontWeight: 700 }}>{loja?.nome_fantasia}</div>
        {loja?.razao_social && loja.razao_social !== loja.nome_fantasia && <div>{loja.razao_social}</div>}
        {loja?.cnpj && <div>CNPJ {formatarDocumento(loja.cnpj)}</div>}
        {end && <div>{end}</div>}
        <div>{[loja?.whatsapp || loja?.telefone, loja?.email].filter(Boolean).join(" · ")}</div>
      </div>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontSize: "10px", textTransform: "uppercase" }}>{titulo}</div>
        <div style={{ fontSize: "20px", fontWeight: 700 }}>Nº {numero}</div>
        {extra}
      </div>
    </div>
  );
}

export function DadosClienteVeiculo({ os, cliente }: { os: OrdemServico; cliente: Cliente }) {
  const end = [cliente.endereco && `${cliente.endereco}${cliente.numero ? `, ${cliente.numero}` : ""}`, cliente.complemento, cliente.bairro, cliente.cidade && `${cliente.cidade}/${cliente.uf ?? ""}`]
    .filter(Boolean).join(" - ");
  const c = (rot: string, val: ReactNode, span = 1) => (
    <td colSpan={span}><div className="rot">{rot}</div><div>{val || " "}</div></td>
  );
  return (
    <>
      <h2>Cliente</h2>
      <table>
        <tbody>
          <tr>{c("Nome", cliente.nome, 2)}{c(cliente.tipo_pessoa === "J" ? "CNPJ" : "CPF", formatarDocumento(cliente.cpf_cnpj))}{c("Telefone", formatarTelefone(cliente.celular || cliente.telefone))}</tr>
          <tr>{c("Endereço", end, 3)}{c("E-mail", cliente.email)}</tr>
        </tbody>
      </table>
      <h2>Veículo</h2>
      <table>
        <tbody>
          <tr>{c("Modelo", os.veiculo_modelo, 2)}{c("Ano", os.veiculo_ano)}{c("Marca", os.veiculo_marca)}</tr>
          <tr>{c("Placa", formatarPlaca(os.veiculo_placa))}{c("Km", os.veiculo_km != null ? Number(os.veiculo_km).toLocaleString("pt-BR") : "")}{c("Cor", os.veiculo_cor)}{c("Chassi", os.veiculo_chassi)}</tr>
          <tr>{c("Acessórios deixados com a moto", os.acessorios, 4)}</tr>
        </tbody>
      </table>
    </>
  );
}

export function Assinaturas({ esquerda, direita }: { esquerda: string; direita: string }) {
  const linha = (t: string) => (
    <div style={{ flex: 1, textAlign: "center" }}>
      <div style={{ borderTop: "1px solid #000", marginTop: "28px", paddingTop: "2px" }}>{t}</div>
    </div>
  );
  return <div style={{ display: "flex", gap: "30px" }}>{linha(esquerda)}{linha(direita)}</div>;
}
