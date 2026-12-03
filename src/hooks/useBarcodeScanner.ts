"use client";
import { useEffect, useRef } from "react";

/**
 * Detecta leitura de leitor de código de barras (funciona como teclado:
 * digita muito rápido e termina com Enter) quando o foco NÃO está num campo
 * de texto. Assim o atendente pode bipar a qualquer momento na tela.
 * Campos de busca tratam o bipe sozinhos (o Enter já pesquisa).
 */
export function useBarcodeScanner(onScan: (codigo: string) => void, ativo = true) {
  const buffer = useRef("");
  const ultimo = useRef(0);
  const cb = useRef(onScan);
  cb.current = onScan;

  useEffect(() => {
    if (!ativo) return;
    const editavel = (el: Element | null) =>
      !!el &&
      (el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el as HTMLElement).isContentEditable);

    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (editavel(document.activeElement)) return;
      const agora = performance.now();
      if (agora - ultimo.current > 60) buffer.current = "";
      ultimo.current = agora;

      if (e.key === "Enter") {
        const codigo = buffer.current;
        buffer.current = "";
        if (codigo.length >= 4) {
          e.preventDefault();
          cb.current(codigo);
        }
        return;
      }
      if (e.key.length === 1) buffer.current += e.key;
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [ativo]);
}

/** Atalhos de teclado globais (F2, F3...). */
export function useAtalhos(mapa: Record<string, () => void>) {
  const ref = useRef(mapa);
  ref.current = mapa;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const fn = ref.current[e.key];
      if (fn && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
}
