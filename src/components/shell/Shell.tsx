"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Barcode, Boxes, ChevronDown, ClipboardList, FileText, Home, LogOut, Menu, Receipt, Search, Settings, ShoppingCart, Tags, Truck, Wrench, BarChart3, Layers, Users, ListChecks, UserCog,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAtalhos } from "@/hooks/useBarcodeScanner";
import { PAPEIS, type Papel, type Perfil } from "@/lib/types";
import { PerfilContext } from "./PerfilContext";

interface Item {
  href: string;
  rotulo: string;
  icone: ReactNode;
  tecla?: string;
  papeis?: Papel[];
}
interface Grupo {
  titulo: string;
  icone: ReactNode;
  base: string;
  itens: Item[];
  papeis?: Papel[];
}

const BALCAO: Papel[] = ["admin", "gerente", "balcao"];
const GESTAO: Papel[] = ["admin", "gerente"];

const MENU: Grupo[] = [
  {
    titulo: "Vendas e Orçamentos", icone: <ShoppingCart size={18} />, base: "/vendas", papeis: BALCAO,
    itens: [
      { href: "/vendas/nova", rotulo: "Nova Venda", icone: <ShoppingCart size={16} />, tecla: "F4" },
      { href: "/vendas/direta", rotulo: "Venda Direta", icone: <Receipt size={16} />, tecla: "F3" },
      { href: "/vendas/orcamentos", rotulo: "Orçamentos", icone: <ClipboardList size={16} />, tecla: "F7" },
      { href: "/vendas", rotulo: "Histórico de vendas", icone: <FileText size={16} /> },
      { href: "/clientes", rotulo: "Clientes", icone: <Users size={16} /> },
    ],
  },
  {
    titulo: "Ordem de Serviço", icone: <Wrench size={18} />, base: "/os",
    itens: [
      { href: "/os/nova", rotulo: "Nova O.S.", icone: <Wrench size={16} />, tecla: "F6" },
      { href: "/os", rotulo: "Ordens de Serviço", icone: <ClipboardList size={16} /> },
      { href: "/os/servicos", rotulo: "Serviços padrão", icone: <ListChecks size={16} /> },
      { href: "/os/tecnicos", rotulo: "Técnicos", icone: <UserCog size={16} />, papeis: GESTAO },
    ],
  },
  {
    titulo: "Estoque", icone: <Boxes size={18} />, base: "/estoque",
    itens: [
      { href: "/estoque/consulta", rotulo: "Consulta de Preço", icone: <Search size={16} />, tecla: "F2" },
      { href: "/estoque/produtos", rotulo: "Produtos", icone: <Boxes size={16} /> },
      { href: "/estoque/notas", rotulo: "Notas de Entrada", icone: <Truck size={16} />, papeis: BALCAO },
      { href: "/estoque/etiquetas", rotulo: "Etiquetas", icone: <Barcode size={16} />, papeis: BALCAO },
      { href: "/estoque/cadastros", rotulo: "Grupos e Marcas", icone: <Layers size={16} />, papeis: BALCAO },
    ],
  },
  {
    titulo: "Fiscal", icone: <Tags size={18} />, base: "/fiscal", papeis: BALCAO,
    itens: [{ href: "/fiscal", rotulo: "Documentos Fiscais", icone: <FileText size={16} /> }],
  },
  {
    titulo: "Relatórios", icone: <BarChart3 size={18} />, base: "/relatorios", papeis: GESTAO,
    itens: [
      { href: "/relatorios/dre", rotulo: "DRE", icone: <BarChart3 size={16} /> },
      { href: "/relatorios/os", rotulo: "Ordens de Serviço", icone: <Wrench size={16} /> },
      { href: "/relatorios/comissoes", rotulo: "Comissões", icone: <FileText size={16} /> },
    ],
  },
];

export function Shell({ perfil, children }: { perfil: Perfil; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [menuAberto, setMenuAberto] = useState(false);
  const pode = (papeis?: Papel[]) => !papeis || papeis.includes(perfil.papel);

  useAtalhos({
    F2: () => router.push("/estoque/consulta"),
    F3: () => pode(BALCAO) && router.push("/vendas/direta"),
    F4: () => pode(BALCAO) && router.push("/vendas/nova"),
    F6: () => router.push("/os/nova"),
    F7: () => pode(BALCAO) && router.push("/vendas/orcamentos/novo"),
  });

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-2 py-3 text-sm">
      <LinkMenu href="/" ativo={path === "/"} icone={<Home size={18} />} rotulo="Início" />
      {MENU.filter((g) => pode(g.papeis)).map((g) => (
        <details key={g.titulo} open={path.startsWith(g.base) || (g.base === "/vendas" && path.startsWith("/clientes"))} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md px-3 py-2 text-zinc-300 hover:bg-carvao-700 hover:text-white">
            {g.icone}
            <span className="flex-1">{g.titulo}</span>
            <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="ml-4 mt-1 flex flex-col gap-0.5 border-l border-carvao-700 pl-2">
            {g.itens.filter((i) => pode(i.papeis)).map((i) => (
              <LinkMenu key={i.href} href={i.href} ativo={path === i.href} icone={i.icone} rotulo={i.rotulo} tecla={i.tecla} pequeno />
            ))}
          </div>
        </details>
      ))}
      {pode(GESTAO) && (
        <LinkMenu href="/configuracoes" ativo={path.startsWith("/configuracoes")} icone={<Settings size={18} />} rotulo="Configurações" />
      )}
    </nav>
  );

  return (
    <PerfilContext.Provider value={perfil}>
    <div className="flex h-screen overflow-hidden">
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-carvao-900 text-white transition-transform lg:static lg:translate-x-0",
          menuAberto ? "translate-x-0" : "-translate-x-full",
        )}
        onClick={(e) => (e.target as HTMLElement).closest("a") && setMenuAberto(false)}
      >
        <Link href="/" className="flex items-center gap-3 border-b border-carvao-700 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/motomania-logo.svg" alt="" className="h-12 w-12" />
          <div>
            <div className="text-lg font-bold tracking-wide text-ouro-400">MOTOMANIA</div>
            <div className="text-[11px] text-zinc-400">Peças e Oficina</div>
          </div>
        </Link>
        {nav}
        <div className="border-t border-carvao-700 px-4 py-3 text-xs text-zinc-400">
          <Link href="/minha-senha" className="block truncate font-medium text-zinc-200 hover:text-white" title="Trocar minha senha">{perfil.nome}</Link>
          <div className="flex items-center justify-between">
            <span>{PAPEIS[perfil.papel]}</span>
            <form action="/sair" method="post">
              <button className="flex items-center gap-1 hover:text-white" title="Sair">
                <LogOut size={14} /> Sair
              </button>
            </form>
          </div>
        </div>
      </aside>
      {menuAberto && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenuAberto(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-12 items-center gap-3 border-b border-zinc-200 bg-white px-4 lg:hidden">
          <button onClick={() => setMenuAberto(true)} aria-label="Abrir menu">
            <Menu size={22} />
          </button>
          <span className="font-bold text-sangue-700">MOTOMANIA</span>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
    </div>
    </PerfilContext.Provider>
  );
}

function LinkMenu({ href, ativo, icone, rotulo, tecla, pequeno }: { href: string; ativo: boolean; icone: ReactNode; rotulo: string; tecla?: string; pequeno?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 text-zinc-300 hover:bg-carvao-700 hover:text-white",
        pequeno ? "py-1.5" : "py-2",
        ativo && "bg-chama-600 text-white hover:bg-chama-600",
      )}
    >
      {icone}
      <span className="flex-1">{rotulo}</span>
      {tecla && <span className="rounded bg-black/30 px-1.5 font-mono text-[10px]">{tecla}</span>}
    </Link>
  );
}
