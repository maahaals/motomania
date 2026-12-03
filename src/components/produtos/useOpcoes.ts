"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Opcao } from "@/lib/types";

/** Grupos e marcas ativos (para filtros e cadastro). */
export function useGruposMarcas() {
  const [grupos, setGrupos] = useState<Opcao[]>([]);
  const [marcas, setMarcas] = useState<Opcao[]>([]);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const sb = supabaseBrowser();
    sb.from("grupos").select("id, nome").eq("ativo", true).order("nome").then(({ data }) => setGrupos(data ?? []));
    sb.from("marcas").select("id, nome").eq("ativo", true).order("nome").then(({ data }) => setMarcas(data ?? []));
  }, [versao]);
  return { grupos, marcas, recarregar: () => setVersao((v) => v + 1) };
}
