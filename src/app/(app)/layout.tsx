import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { Shell } from "@/components/shell/Shell";
import type { Perfil } from "@/lib/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: perfil } = await supabase.from("perfis").select("id, nome, email, papel, ativo").eq("id", user.id).single<Perfil>();

  if (!perfil || !perfil.ativo) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-center">
        <div>
          <h1 className="text-lg font-semibold">Usuário sem acesso</h1>
          <p className="text-zinc-600">Seu usuário está inativo ou sem perfil. Fale com o administrador.</p>
          <form action="/sair" method="post" className="mt-4">
            <button className="text-chama-700 underline">Sair</button>
          </form>
        </div>
      </main>
    );
  }

  return <Shell perfil={perfil}>{children}</Shell>;
}
