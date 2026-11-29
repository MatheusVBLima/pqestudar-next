import { notFound } from 'next/navigation';
import { selectionClient } from '@/lib/selection-pages-server';
import { SelectionPageView } from '@/components/selection-pages/SelectionPageView';
import type { PublicSelectionPage } from '@/lib/selection-pages';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Seleções e concursos | PqEstudar', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!/^[a-f0-9]{16}$/.test(address)) notFound();
  const client = await selectionClient();
  const { data, error } = await client.rpc('selection_page_public', { p_address: address });
  if (error) throw new Error('Não foi possível carregar esta seleção.');
  if (!data) notFound();
  return <SelectionPageView page={data as PublicSelectionPage} />;
}
