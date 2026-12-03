import { Hammer } from "lucide-react";

export function EmConstrucao({ titulo, fase, itens }: { titulo: string; fase: string; itens: string[] }) {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-bold">{titulo}</h1>
      <div className="rounded-lg border border-dashed border-chama-300 bg-chama-50 p-6">
        <div className="mb-3 flex items-center gap-2 font-semibold text-chama-700">
          <Hammer size={18} /> Módulo previsto para a {fase}
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700">
          {itens.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
