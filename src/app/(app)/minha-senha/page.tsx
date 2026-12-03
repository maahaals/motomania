"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Botao, Campo, Cartao, Entrada } from "@/components/ui";
import { mensagemErro } from "@/lib/utils";

export default function MinhaSenhaPage() {
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(""); setOk("");
    if (senha.length < 8) return setErro("Use ao menos 8 caracteres.");
    if (senha !== repetir) return setErro("As senhas não conferem.");
    setSalvando(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password: senha });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setSenha(""); setRepetir("");
    setOk("Senha alterada. Use a nova senha no próximo acesso.");
  }

  return (
    <div className="mx-auto max-w-md p-4">
      <h1 className="mb-4 text-xl font-bold">Trocar minha senha</h1>
      <Cartao>
        <form onSubmit={salvar} className="flex flex-col gap-4 p-4">
          <Campo rotulo="Nova senha">
            <Entrada type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoFocus />
          </Campo>
          <Campo rotulo="Repita a nova senha">
            <Entrada type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} required />
          </Campo>
          <Aviso>{erro}</Aviso>
          <Aviso tipo="ok">{ok}</Aviso>
          <Botao type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar nova senha"}</Botao>
        </form>
      </Cartao>
    </div>
  );
}
