"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Printer } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mensagemErro } from "@/lib/utils";
import { Aviso, Botao, Campo, Entrada, Modal } from "@/components/ui";
import { usePerfil } from "@/components/shell/PerfilContext";

export function AcoesVenda({ id, numero, cancelavel }: { id: number; numero: number; cancelavel: boolean }) {
  const router = useRouter();
  const { pode } = usePerfil();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);

  async function cancelar(e: React.FormEvent) {
    e.preventDefault();
    setProcessando(true);
    const { error } = await supabaseBrowser().rpc("cancelar_venda", { p_id: id, p_motivo: motivo });
    setProcessando(false);
    if (error) return setErro(mensagemErro(error));
    setAberto(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <Botao variante="secundario" onClick={() => window.open(`/imprimir/venda/${id}`, "_blank")}><Printer size={16} /> Imprimir comprovante</Botao>
      {cancelavel && pode("admin", "gerente") && (
        <Botao variante="perigo" onClick={() => setAberto(true)}><Ban size={16} /> Cancelar venda</Botao>
      )}
      <Modal aberto={aberto} aoFechar={() => setAberto(false)} titulo={`Cancelar venda nº ${numero}`}>
        <form onSubmit={cancelar} className="flex flex-col gap-3">
          <p className="text-sm text-zinc-600">Os itens voltarão ao estoque. Esta ação fica registrada.</p>
          <Campo rotulo="Motivo *"><Entrada autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} required /></Campo>
          <Aviso>{erro}</Aviso>
          <Botao variante="perigo" type="submit" disabled={processando}>{processando ? "Cancelando..." : "Confirmar cancelamento"}</Botao>
        </form>
      </Modal>
    </div>
  );
}
