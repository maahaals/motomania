"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Botao, Campo, Cartao, Entrada, Modal, Selecao, Selo } from "@/components/ui";
import { PAPEIS, type Papel, type Perfil } from "@/lib/types";
import { mensagemErro } from "@/lib/utils";
import { criarUsuario, redefinirSenha } from "./actions";

export function Usuarios({ perfis, souAdmin }: { perfis: Perfil[]; souAdmin: boolean }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();

  async function atualizar(id: string, dados: Partial<Perfil>) {
    setErro("");
    const { error } = await supabaseBrowser().from("perfis").update(dados).eq("id", id);
    if (error) setErro(mensagemErro(error));
    router.refresh();
  }

  return (
    <Cartao
      titulo="Usuários e permissões"
      acoes={souAdmin && <Botao tamanho="sm" onClick={() => setAberto(true)}><UserPlus size={14} /> Novo usuário</Botao>}
    >
      <p className="mb-3 text-xs text-zinc-500">
        Administrador: tudo · Gerente: relatórios, ajustes de estoque e configurações · Balcão: vendas, orçamentos, O.S., produtos e notas · Mecânico: O.S. e consulta.
      </p>
      <table className="tabela">
        <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          {perfis.map((u) => (
            <tr key={u.id}>
              <td>{u.nome}</td>
              <td className="text-xs">{u.email}</td>
              <td>
                {souAdmin ? (
                  <Selecao className="h-8" value={u.papel} onChange={(e) => atualizar(u.id, { papel: e.target.value as Papel })}>
                    {Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Selecao>
                ) : PAPEIS[u.papel]}
              </td>
              <td>{u.ativo ? <Selo cor="verde">ativo</Selo> : <Selo cor="vermelho">inativo</Selo>}</td>
              <td className="whitespace-nowrap text-xs">
                {souAdmin && (
                  <>
                    <button className="mr-3 hover:underline" onClick={() => atualizar(u.id, { ativo: !u.ativo })}>{u.ativo ? "desativar" : "ativar"}</button>
                    <button
                      className="hover:underline"
                      onClick={() => {
                        const s = prompt(`Nova senha para ${u.nome}:`);
                        if (s) iniciar(async () => { const r = await redefinirSenha(u.id, s); setErro(r.erro ?? ""); if (!r.erro) alert("Senha alterada."); });
                      }}
                    >
                      redefinir senha
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Aviso>{erro}</Aviso>
      <Modal aberto={aberto} aoFechar={() => setAberto(false)} titulo="Novo usuário">
        <form
          action={(fd) =>
            iniciar(async () => {
              const r = await criarUsuario(fd);
              if (r.erro) setErro(r.erro);
              else { setAberto(false); setErro(""); router.refresh(); }
            })
          }
          className="flex flex-col gap-3"
        >
          <Campo rotulo="Nome"><Entrada name="nome" required autoFocus /></Campo>
          <Campo rotulo="E-mail (login)"><Entrada name="email" type="email" required /></Campo>
          <Campo rotulo="Senha inicial"><Entrada name="senha" type="password" minLength={6} required /></Campo>
          <Campo rotulo="Papel">
            <Selecao name="papel" defaultValue="balcao">
              {Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Selecao>
          </Campo>
          <Aviso>{erro}</Aviso>
          <Botao type="submit" disabled={pendente}>{pendente ? "Criando..." : "Criar usuário"}</Botao>
        </form>
      </Modal>
    </Cartao>
  );
}
