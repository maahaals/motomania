"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, ExternalLink, FileText, Loader2, RefreshCw } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dataHora, dinheiro } from "@/lib/utils";
import { Aviso, Botao, Campo, Cartao, Entrada, Modal, Selo } from "@/components/ui";
import { usePerfil } from "@/components/shell/PerfilContext";
import { AMBIENTES, chamarApi, STATUS_DOC, TIPOS_DOC, type DocumentoFiscal, type TipoDoc } from "@/lib/fiscal/tipos";

interface Previa {
  valor: number;
  rota: string;
  problemas: string[];
  avisos: string[];
  provedor: { pronto: boolean; ambiente: string; provedor: string | null; falta: string | null };
}

/**
 * Notas fiscais de uma venda ou O.S.: nota de produtos (NFC-e ou NF-e) e, na O.S., a NFS-e dos serviços.
 */
export function NotasFiscais({ origemTipo, origemId, liberado, temProdutos, temServicos, motivoBloqueio }: {
  origemTipo: "venda" | "os";
  origemId: number;
  liberado: boolean;
  temProdutos: boolean;
  temServicos: boolean;
  motivoBloqueio?: string;
}) {
  const { pode } = usePerfil();
  const [docs, setDocs] = useState<DocumentoFiscal[] | null>(null);
  const [tipo, setTipo] = useState<TipoDoc | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erro, setErro] = useState("");
  const [problemas, setProblemas] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [cancelando, setCancelando] = useState<DocumentoFiscal | null>(null);
  const [motivo, setMotivo] = useState("");
  const tentativas = useRef(0);

  const carregar = useCallback(async () => {
    const { data } = await supabaseBrowser()
      .from("documentos_fiscais")
      .select("*")
      .eq("origem_tipo", origemTipo)
      .eq("origem_id", origemId)
      .order("id", { ascending: false });
    setDocs((data ?? []) as DocumentoFiscal[]);
  }, [origemTipo, origemId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const consultar = useCallback(async (id: number, silencioso = false) => {
    try {
      await chamarApi(`/api/fiscal/${id}/consultar`);
      await carregar();
    } catch (e) {
      if (!silencioso) setErro((e as Error).message);
    }
  }, [carregar]);

  // NF-e/NFS-e são assíncronas: consulta sozinho enquanto houver documento processando
  useEffect(() => {
    const pend = docs?.filter((d) => d.status === "processando") ?? [];
    if (!pend.length || tentativas.current >= 10) return;
    const t = setTimeout(() => {
      tentativas.current++;
      pend.forEach((d) => consultar(d.id, true));
    }, 4000);
    return () => clearTimeout(t);
  }, [docs, consultar]);

  async function abrir(t: TipoDoc) {
    setTipo(t);
    setPrevia(null);
    setErro("");
    setProblemas([]);
    try {
      setPrevia(await chamarApi<Previa>("/api/fiscal/previa", { origem_tipo: origemTipo, origem_id: origemId, tipo: t }));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function emitir() {
    if (!tipo) return;
    setOcupado(true);
    setErro("");
    try {
      const r = await chamarApi<{ documento: DocumentoFiscal }>("/api/fiscal/emitir", { origem_tipo: origemTipo, origem_id: origemId, tipo });
      tentativas.current = 0;
      await carregar();
      if (r.documento.status === "erro") setErro(`Rejeitada: ${r.documento.mensagem ?? "sem detalhes"}`);
      else setTipo(null);
    } catch (e) {
      setErro((e as Error).message);
      setProblemas((e as { problemas?: string[] }).problemas ?? []);
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelando) return;
    setOcupado(true);
    setErro("");
    try {
      await chamarApi(`/api/fiscal/${cancelando.id}/cancelar`, { motivo });
      setCancelando(null);
      setMotivo("");
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  const ativo = (servico: boolean) => docs?.some((d) => (d.tipo === "nfse") === servico && ["processando", "autorizado"].includes(d.status));
  const podeEmitir = pode("admin", "gerente", "balcao");

  return (
    <Cartao titulo={<span className="flex items-center gap-2"><FileText size={16} /> Notas fiscais</span>}>
      {docs === null ? (
        <p className="text-sm text-zinc-500">Carregando…</p>
      ) : (
        <div className="flex flex-col gap-2">
          {docs.length === 0 && <p className="text-sm text-zinc-500">Nenhuma nota emitida.</p>}
          {docs.map((d) => (
            <div key={d.id} className="rounded-lg border p-2 text-sm" data-testid="documento-fiscal">
              <div className="flex flex-wrap items-center gap-2">
                <b>{TIPOS_DOC[d.tipo].rotulo}</b>
                {d.numero && <span>nº {d.numero}{d.serie ? `/${d.serie}` : ""}</span>}
                <Selo cor={STATUS_DOC[d.status].cor}>{STATUS_DOC[d.status].rotulo}</Selo>
                <span className="ml-auto font-semibold">{dinheiro(d.valor)}</span>
              </div>
              {d.ambiente !== "producao" && <div className="text-[11px] font-medium text-amber-700">{AMBIENTES[d.ambiente]}</div>}
              <div className="text-xs text-zinc-500">{dataHora(d.created_at)}</div>
              {d.mensagem && d.status !== "autorizado" && <div className="mt-1 text-xs text-red-700">{d.mensagem}</div>}
              {d.motivo_cancelamento && <div className="mt-1 text-xs text-zinc-600">Cancelada: {d.motivo_cancelamento}</div>}
              <div className="mt-1 flex flex-wrap gap-2">
                {d.url_danfe && <a className="inline-flex items-center gap-1 text-xs underline" href={d.url_danfe} target="_blank" rel="noreferrer"><ExternalLink size={12} /> {d.tipo === "nfse" ? "DANFSe" : "DANFE"}</a>}
                {d.url_xml && <a className="inline-flex items-center gap-1 text-xs underline" href={d.url_xml} target="_blank" rel="noreferrer"><ExternalLink size={12} /> XML</a>}
                {d.status === "processando" && (
                  <button className="inline-flex items-center gap-1 text-xs underline" onClick={() => consultar(d.id)}><RefreshCw size={12} /> Consultar</button>
                )}
                {(d.status === "autorizado" || d.status === "erro") && pode("admin", "gerente") && (
                  <button className="inline-flex items-center gap-1 text-xs text-red-700 underline" onClick={() => { setCancelando(d); setErro(""); }}>
                    <Ban size={12} /> {d.status === "erro" ? "Descartar" : "Cancelar"}
                  </button>
                )}
              </div>
            </div>
          ))}

          {podeEmitir && !liberado && motivoBloqueio && <p className="text-xs text-zinc-500">{motivoBloqueio}</p>}
          {podeEmitir && liberado && (
            <div className="flex flex-col gap-2 border-t pt-2">
              {temProdutos && !ativo(false) && (
                <div className="flex gap-2">
                  <Botao variante="secundario" tamanho="sm" className="flex-1" onClick={() => abrir("nfce")}>Emitir NFC-e</Botao>
                  <Botao variante="secundario" tamanho="sm" className="flex-1" onClick={() => abrir("nfe")}>Emitir NF-e</Botao>
                </div>
              )}
              {temServicos && !ativo(true) && (
                <Botao variante="secundario" tamanho="sm" onClick={() => abrir("nfse")}>Emitir NFS-e (serviços)</Botao>
              )}
            </div>
          )}
        </div>
      )}

      <Modal aberto={!!tipo} aoFechar={() => !ocupado && setTipo(null)} titulo={tipo ? `Emitir ${TIPOS_DOC[tipo].rotulo}` : ""}>
        {tipo && (
          <div className="flex flex-col gap-3 text-sm">
            <p className="text-zinc-600">{TIPOS_DOC[tipo].descricao}. Usa os dados do cliente e os valores {origemTipo === "os" ? "da ordem de serviço" : "da venda"}.</p>
            {!previa && !erro && <p className="flex items-center gap-2 text-zinc-500"><Loader2 size={14} className="animate-spin" /> Conferindo os dados…</p>}
            {previa && (
              <>
                <div className="flex justify-between rounded-lg bg-zinc-50 p-3 text-base">
                  <span>Valor da nota</span><b>{dinheiro(previa.valor)}</b>
                </div>
                {previa.provedor.pronto ? (
                  <p className="text-xs">Ambiente: <b className={previa.provedor.ambiente === "producao" ? "text-green-700" : "text-amber-700"}>{AMBIENTES[previa.provedor.ambiente]}</b></p>
                ) : (
                  <Aviso tipo="info">{previa.provedor.falta} A emissão será liberada quando o provedor fiscal for configurado na implantação.</Aviso>
                )}
                {previa.problemas.length > 0 && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                    <b>Corrija antes de emitir:</b>
                    <ul className="ml-4 list-disc">{previa.problemas.map((p) => <li key={p}>{p}</li>)}</ul>
                  </div>
                )}
                {previa.avisos.length > 0 && (
                  <ul className="ml-4 list-disc text-xs text-amber-800">{previa.avisos.map((p) => <li key={p}>{p}</li>)}</ul>
                )}
              </>
            )}
            {problemas.length > 0 && <ul className="ml-4 list-disc text-red-700">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>}
            <Aviso>{erro}</Aviso>
            <Botao onClick={emitir} disabled={ocupado || !previa || !previa.provedor.pronto || previa.problemas.length > 0}>
              {ocupado ? "Emitindo…" : "Confirmar emissão"}
            </Botao>
          </div>
        )}
      </Modal>

      <Modal aberto={!!cancelando} aoFechar={() => !ocupado && setCancelando(null)} titulo={cancelando?.status === "erro" ? "Descartar nota rejeitada" : "Cancelar nota fiscal"}>
        <form onSubmit={cancelar} className="flex flex-col gap-3 text-sm">
          {cancelando?.status === "autorizado" && (
            <p className="text-zinc-600">O cancelamento é enviado à SEFAZ/prefeitura. Prazos: NFC-e até 30 minutos, NF-e até 24 horas; NFS-e conforme o município.</p>
          )}
          <Campo rotulo="Motivo (mínimo 15 caracteres) *">
            <Entrada autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} minLength={15} maxLength={255} required />
          </Campo>
          <Aviso>{erro}</Aviso>
          <Botao variante="perigo" type="submit" disabled={ocupado || motivo.trim().length < 15}>{ocupado ? "Enviando…" : "Confirmar"}</Botao>
        </form>
      </Modal>
    </Cartao>
  );
}
