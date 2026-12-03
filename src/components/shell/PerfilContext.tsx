"use client";
import { createContext, useContext } from "react";
import type { Papel, Perfil } from "@/lib/types";

export const PerfilContext = createContext<Perfil | null>(null);

export function usePerfil() {
  const p = useContext(PerfilContext);
  if (!p) throw new Error("usePerfil fora do Shell");
  return { ...p, pode: (...papeis: Papel[]) => papeis.includes(p.papel) };
}
