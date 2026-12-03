import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buscarOSPublica } from "@/lib/osPublica";
import { formatarPlaca, STATUS_OS } from "@/lib/os";
import { linkWhatsApp } from "@/lib/vendas";
import { dinheiro, quantidade } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ordem de Serviço", robots: { index: false, follow: false } };

const data = (v: string | null) =>
  v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";

export default async function OSPublicaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await buscarOSPublica(token);
  if (!d) notFound();
  const { loja, os: o, servicos, pecas } = d;
  const zap = loja.whatsapp || loja.telefone;
  const end = [loja.endereco && `${loja.endereco}${loja.numero ? `, ${loja.numero}` : ""}`, loja.bairro, loja.cidade && `${loja.cidade}/${loja.uf ?? ""}`]
    .filter(Boolean).join(" - ");
  const extras: [string, number][] = [["Deslocamento", o.deslocamento], ["Guincho", o.guincho], ["Outros", o.outros]];
  const restante = Number(o.total) - Number(o.adiantamento);
  const aberta = !["entregue", "cancelada"].includes(o.status);

  return (
    <main className="min-h-screen bg-zinc-100 px-3 py-6">
      <div className="mx-auto max-w-3xl overflow-hidden rounded-xl bg-white shadow-sm">
        <header className="flex items-center gap-4 bg-carvao-900 p-5 text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/motomania-logo.svg" alt="" className="h-16 w-16 shrink-0" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold">{loja.nome_fantasia}</h1>
            {end && <p className="text-sm text-zinc-300">{end}</p>}
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-zinc-400">Ordem de Serviço</p>
            <p className="text-2xl font-bold text-ouro-400">Nº {o.numero}</p>
          </div>
        </header>

        <section className="grid gap-3 border-b p-5 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase text-zinc-500">Cliente</p>
            <p className="font-semibold">{o.cliente}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-zinc-500">Moto</p>
            <p className="font-semibold">{o.veiculo || "-"}</p>
            {o.placa && <p className="text-zinc-500">Placa {formatarPlaca(o.placa)}</p>}
          </div>
          <div>
            <p className="text-xs uppercase text-zinc-500">Situação</p>
            <p className="font-semibold text-chama-700">{STATUS_OS[o.status].rotulo}</p>
            <p className="text-zinc-500">Entrada {data(o.entrada_em)}</p>
            {aberta && o.pronto_previsao && <p className="text-zinc-500">Previsão {data(o.pronto_previsao)}</p>}
            {o.saida_em && <p className="text-zinc-500">Entregue {data(o.saida_em)}</p>}
            {o.garantia_ate && <p className="text-zinc-500">Garantia até {data(o.garantia_ate)}</p>}
          </div>
        </section>

        <section className="flex flex-col gap-5 p-5">
          {o.defeito && (
            <div className="text-sm">
              <p className="mb-1 text-xs uppercase text-zinc-500">Defeito informado</p>
              <p className="whitespace-pre-line">{o.defeito}</p>
            </div>
          )}

          {servicos.length > 0 && (
            <div>
              <h2 className="mb-1 text-sm font-semibold uppercase text-zinc-600">Mão de obra</h2>
              <ul className="divide-y">
                {servicos.map((s, k) => (
                  <li key={k} className="flex items-start justify-between gap-4 py-2">
                    <div>
                      <p className="font-medium">{s.descricao}</p>
                      {(s.cobranca === "hora" || Number(s.quantidade) !== 1) && (
                        <p className="text-xs text-zinc-500">{quantidade(s.quantidade)}{s.cobranca === "hora" ? " h" : "x"} × {dinheiro(s.valor_unitario)}</p>
                      )}
                    </div>
                    <p className="whitespace-nowrap font-semibold">{dinheiro(s.total)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {pecas.length > 0 && (
            <div>
              <h2 className="mb-1 text-sm font-semibold uppercase text-zinc-600">Peças</h2>
              <ul className="divide-y">
                {pecas.map((p, k) => (
                  <li key={k} className="flex items-start justify-between gap-4 py-2">
                    <div>
                      <p className="font-medium">{p.descricao}</p>
                      <p className="text-xs text-zinc-500">
                        {quantidade(p.quantidade)} {p.unidade} × {dinheiro(p.preco_unitario)}{p.numero_fabricante && ` · Ref. ${p.numero_fabricante}`}
                      </p>
                    </div>
                    <p className="whitespace-nowrap font-semibold">{dinheiro(p.total)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
            {extras.filter(([, v]) => Number(v) > 0).map(([r, v]) => (
              <div key={r} className="flex justify-between"><span>{r}</span><span>{dinheiro(v)}</span></div>
            ))}
            {Number(o.descontos) > 0 && <div className="flex justify-between text-green-700"><span>Descontos</span><span>− {dinheiro(o.descontos)}</span></div>}
            <div className="flex justify-between rounded-lg bg-carvao-900 px-3 py-2 text-lg font-bold text-ouro-400">
              <span>Total</span><span>{dinheiro(o.total)}</span>
            </div>
            {Number(o.adiantamento) > 0 && aberta && (
              <>
                <div className="flex justify-between"><span>Adiantamento</span><span>− {dinheiro(o.adiantamento)}</span></div>
                <div className="flex justify-between font-semibold"><span>Restante</span><span>{dinheiro(restante)}</span></div>
              </>
            )}
          </div>

          {o.laudo && (
            <div className="rounded-lg bg-zinc-50 p-3 text-sm">
              <p className="mb-1 text-xs uppercase text-zinc-500">Laudo técnico</p>
              <p className="whitespace-pre-line">{o.laudo}</p>
            </div>
          )}
        </section>

        {zap && (
          <footer className="flex flex-wrap gap-2 border-t bg-zinc-50 p-5">
            <a href={linkWhatsApp(zap, o.status === "aguardando_autorizacao"
                ? `Olá! Autorizo o serviço da O.S. nº ${o.numero}.`
                : `Olá! Sobre a O.S. nº ${o.numero}:`)}
              target="_blank" rel="noopener noreferrer"
              className="rounded-lg bg-green-600 px-4 py-2 font-semibold text-white hover:opacity-90">
              {o.status === "aguardando_autorizacao" ? "Autorizar pelo WhatsApp" : "Falar com a loja no WhatsApp"}
            </a>
          </footer>
        )}
      </div>
    </main>
  );
}
