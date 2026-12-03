import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { OrcamentoPublico } from "@/lib/orcamentoPublico";
import { formatarDocumento, formatarTelefone } from "@/lib/vendas";

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v));
const qtd = (v: number) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const data = (v: string | null) => (v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

const C = { carvao: "#1c1c1c", chama: "#e85d00", sangue: "#9a0000", cinza: "#71717a", linha: "#e4e4e7", fundo: "#fafafa" };

const s = StyleSheet.create({
  pagina: { padding: 36, fontSize: 9.5, fontFamily: "Helvetica", color: C.carvao },
  topo: { flexDirection: "row", alignItems: "center", borderBottomWidth: 3, borderBottomColor: C.chama, paddingBottom: 12, marginBottom: 14 },
  logo: { width: 70, height: 70, marginRight: 14 },
  loja: { flex: 1 },
  lojaNome: { fontSize: 18, fontFamily: "Helvetica-Bold", color: C.sangue },
  doc: { alignItems: "flex-end" },
  docTitulo: { fontSize: 15, fontFamily: "Helvetica-Bold" },
  cinza: { color: C.cinza },
  bloco: { backgroundColor: C.fundo, borderRadius: 4, padding: 10, marginBottom: 14 },
  rotulo: { fontSize: 7.5, color: C.cinza, textTransform: "uppercase", marginBottom: 2 },
  tabCab: { flexDirection: "row", backgroundColor: C.carvao, color: "#fff", paddingVertical: 5, paddingHorizontal: 6, fontFamily: "Helvetica-Bold", fontSize: 8.5 },
  tabLinha: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: C.linha },
  cDesc: { flex: 1 },
  cQtd: { width: 50, textAlign: "right" },
  cUnit: { width: 70, textAlign: "right" },
  cDescV: { width: 60, textAlign: "right" },
  cTot: { width: 75, textAlign: "right" },
  totais: { marginTop: 10, alignSelf: "flex-end", width: 220 },
  totLinha: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  total: { flexDirection: "row", justifyContent: "space-between", backgroundColor: C.carvao, color: "#ffe81a", padding: 8, marginTop: 4, borderRadius: 3, fontSize: 13, fontFamily: "Helvetica-Bold" },
  obs: { marginTop: 16 },
  rodape: { position: "absolute", bottom: 24, left: 36, right: 36, fontSize: 7.5, color: C.cinza, textAlign: "center", borderTopWidth: 0.5, borderTopColor: C.linha, paddingTop: 6 },
});

export function OrcamentoPdf({ d, logo }: { d: OrcamentoPublico; logo?: Buffer | null }) {
  const { loja, orcamento: o, itens } = d;
  const end = [loja.endereco && `${loja.endereco}${loja.numero ? `, ${loja.numero}` : ""}`, loja.bairro, loja.cidade && `${loja.cidade}/${loja.uf ?? ""}`]
    .filter(Boolean).join(" - ");
  const contato = [loja.whatsapp && `WhatsApp ${formatarTelefone(loja.whatsapp)}`, loja.telefone && formatarTelefone(loja.telefone), loja.email].filter(Boolean).join("  ·  ");
  const descontos = Number(o.desconto_itens) + Number(o.desconto);

  return (
    <Document title={`Orçamento ${o.numero} - ${loja.nome_fantasia}`} author={loja.nome_fantasia}>
      <Page size="A4" style={s.pagina}>
        <View style={s.topo}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          {logo && <Image src={{ data: logo, format: "png" }} style={s.logo} />}
          <View style={s.loja}>
            <Text style={s.lojaNome}>{loja.nome_fantasia}</Text>
            {loja.cnpj && <Text style={s.cinza}>CNPJ {formatarDocumento(loja.cnpj)}</Text>}
            {end && <Text style={s.cinza}>{end}</Text>}
            {contato && <Text style={s.cinza}>{contato}</Text>}
          </View>
          <View style={s.doc}>
            <Text style={s.docTitulo}>ORÇAMENTO</Text>
            <Text style={{ fontSize: 13, fontFamily: "Helvetica-Bold", color: C.chama }}>Nº {o.numero}</Text>
            <Text style={s.cinza}>Emissão: {data(o.data)}</Text>
            {o.validade && <Text style={s.cinza}>Válido até: {data(o.validade)}</Text>}
          </View>
        </View>

        <View style={s.bloco}>
          <Text style={s.rotulo}>Cliente</Text>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 11 }}>{o.cliente || "Consumidor"}</Text>
          <Text style={s.cinza}>
            {[o.cliente_documento && formatarDocumento(o.cliente_documento), o.cliente_telefone && formatarTelefone(o.cliente_telefone)].filter(Boolean).join("  ·  ")}
          </Text>
        </View>

        <View style={s.tabCab} fixed>
          <Text style={s.cDesc}>Descrição</Text>
          <Text style={s.cQtd}>Qtd.</Text>
          <Text style={s.cUnit}>Unitário</Text>
          <Text style={s.cDescV}>Desconto</Text>
          <Text style={s.cTot}>Total</Text>
        </View>
        {itens.map((i, k) => (
          <View key={k} style={s.tabLinha} wrap={false}>
            <View style={s.cDesc}>
              <Text>{i.descricao}</Text>
              {i.numero_fabricante && <Text style={{ fontSize: 7.5, color: C.cinza }}>Ref. {i.numero_fabricante}</Text>}
            </View>
            <Text style={s.cQtd}>{qtd(i.quantidade)} {i.unidade}</Text>
            <Text style={s.cUnit}>{brl(i.preco_unitario)}</Text>
            <Text style={s.cDescV}>{Number(i.desconto) ? brl(i.desconto) : "-"}</Text>
            <Text style={[s.cTot, { fontFamily: "Helvetica-Bold" }]}>{brl(i.total)}</Text>
          </View>
        ))}

        <View style={s.totais} wrap={false}>
          <View style={s.totLinha}><Text>Subtotal</Text><Text>{brl(o.subtotal)}</Text></View>
          {descontos > 0 && <View style={s.totLinha}><Text>Descontos</Text><Text>- {brl(descontos)}</Text></View>}
          <View style={s.total}><Text>TOTAL</Text><Text>{brl(o.total)}</Text></View>
        </View>

        {o.observacoes && (
          <View style={s.obs} wrap={false}>
            <Text style={s.rotulo}>Observações</Text>
            <Text>{o.observacoes}</Text>
          </View>
        )}

        <Text style={s.rodape} fixed>
          Orçamento sujeito à disponibilidade de estoque na data da aprovação. Valores válidos até a data indicada.
          {"\n"}{loja.razao_social}
        </Text>
      </Page>
    </Document>
  );
}
