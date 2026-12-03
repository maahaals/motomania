import { notFound } from "next/navigation";
import { EditorOS } from "@/components/os/EditorOS";
import { carregarOS } from "@/lib/osServer";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `O.S. ${id}` };
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aberta?: string }> }) {
  const { id } = await params;
  const { aberta } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const dados = await carregarOS(Number(id));
  if (!dados) notFound();
  return <EditorOS key={dados.os.id} dados={dados} recemAberta={!!aberta} />;
}
