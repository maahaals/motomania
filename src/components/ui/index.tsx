"use client";
import { forwardRef, useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type Variante = "primario" | "secundario" | "perigo" | "fantasma";
const VAR: Record<Variante, string> = {
  primario: "bg-chama-600 text-white hover:bg-chama-700 focus-visible:ring-chama-400",
  secundario: "bg-white text-zinc-800 border border-zinc-300 hover:bg-zinc-50 focus-visible:ring-zinc-400",
  perigo: "bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-400",
  fantasma: "text-zinc-700 hover:bg-zinc-100 focus-visible:ring-zinc-300",
};

export const Botao = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; tamanho?: "sm" | "md" | "lg" }>(
  function Botao({ className, variante = "primario", tamanho = "md", ...props }, ref) {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 disabled:pointer-events-none",
          tamanho === "sm" && "h-8 px-3 text-sm",
          tamanho === "md" && "h-10 px-4 text-sm",
          tamanho === "lg" && "h-12 px-6 text-base",
          VAR[variante],
          className,
        )}
        {...props}
      />
    );
  },
);

export const Entrada = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Entrada({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        "h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm placeholder:text-zinc-400 focus:border-chama-500 focus:outline-none focus:ring-2 focus:ring-chama-200 disabled:bg-zinc-100",
        className,
      )}
      {...props}
    />
  );
});

export const AreaTexto = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function AreaTexto({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-chama-500 focus:outline-none focus:ring-2 focus:ring-chama-200",
        className,
      )}
      {...props}
    />
  );
});

export const Selecao = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Selecao({ className, ...props }, ref) {
  return (
    <select
      ref={ref}
      className={cn(
        "h-10 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm focus:border-chama-500 focus:outline-none focus:ring-2 focus:ring-chama-200",
        className,
      )}
      {...props}
    />
  );
});

export function Campo({ rotulo, children, className, dica }: { rotulo: string; children: ReactNode; className?: string; dica?: string }) {
  return (
    <label className={cn("flex flex-col gap-1", className)}>
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-600">{rotulo}</span>
      {children}
      {dica && <span className="text-xs text-zinc-500">{dica}</span>}
    </label>
  );
}

export function Cartao({ children, className, titulo, acoes }: { children: ReactNode; className?: string; titulo?: ReactNode; acoes?: ReactNode }) {
  return (
    <section className={cn("rounded-lg border border-zinc-200 bg-white shadow-sm", className)}>
      {(titulo || acoes) && (
        <header className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3">
          <h2 className="font-semibold text-zinc-800">{titulo}</h2>
          <div className="flex gap-2">{acoes}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Selo({ children, cor = "zinc" }: { children: ReactNode; cor?: "zinc" | "verde" | "amarelo" | "vermelho" | "azul" }) {
  const c = {
    zinc: "bg-zinc-100 text-zinc-700",
    verde: "bg-emerald-100 text-emerald-800",
    amarelo: "bg-amber-100 text-amber-800",
    vermelho: "bg-red-100 text-red-800",
    azul: "bg-sky-100 text-sky-800",
  }[cor];
  return <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-xs font-medium", c)}>{children}</span>;
}

export function Modal({ aberto, aoFechar, titulo, children, largura = "max-w-lg" }: { aberto: boolean; aoFechar: () => void; titulo: string; children: ReactNode; largura?: string }) {
  useEffect(() => {
    if (!aberto) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [aberto, aoFechar]);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[10vh]" onMouseDown={aoFechar}>
      <div className={cn("w-full rounded-lg bg-white shadow-xl", largura)} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={titulo}>
        <header className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="font-semibold">{titulo}</h2>
          <button onClick={aoFechar} className="rounded p-1 hover:bg-zinc-100" aria-label="Fechar">
            <X size={18} />
          </button>
        </header>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Aviso({ tipo = "erro", children }: { tipo?: "erro" | "ok" | "info"; children: ReactNode }) {
  if (!children) return null;
  const c = { erro: "border-red-200 bg-red-50 text-red-800", ok: "border-emerald-200 bg-emerald-50 text-emerald-800", info: "border-sky-200 bg-sky-50 text-sky-800" }[tipo];
  return <div className={cn("rounded-md border px-3 py-2 text-sm", c)} role={tipo === "erro" ? "alert" : "status"}>{children}</div>;
}

export function Tecla({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] text-zinc-600">{children}</kbd>;
}
