import { z } from 'zod';
import { selectionAdmin } from '@/lib/selection-pages-server';
import { selectionPageSchema, selectionIssues } from '@/lib/selection-pages';
import { affiliateResponse as json, validAffiliateOrigin } from '@/lib/affiliates/server';
const querySchema = z.object({ search: z.string().max(200), status: z.enum(['all', 'draft', 'published', 'archived']), page: z.coerce.number().int().min(0).max(100000), id: z.string().uuid().nullable() });
function databaseFailure(error: { code?: string; message?: string }, operation: string) {
  if (error.message === 'stale_version') return json({ error: 'Esta página foi alterada em outra sessão. Atualize a listagem e reabra a página antes de continuar.', code: 'VERSION_CONFLICT' }, 409);
  if (error.code === '42501' || error.message === 'admin_required') return json({ error: 'Sua sessão não tem permissão para esta operação. Entre novamente com uma conta administradora.', code: 'ACCESS_DENIED' }, 403);
  if (['PGRST202','42P01','42883'].includes(error.code || '')) return json({ error: 'O recurso está desatualizado no banco. É necessário aplicar ou conferir as migrações de Páginas de concursos.', code: 'DATABASE_SETUP' }, 503);
  if (error.code === 'P0002') return json({ error: 'Esta página não foi encontrada. Atualize a listagem.', code: 'PAGE_NOT_FOUND' }, 404);
  console.error('[selection-pages]', { operation, code: error.code || 'unknown' });
  return json({ error: `Não foi possível ${operation}. Tente novamente. Se persistir, informe o código SELECTION_DATABASE.`, code: 'SELECTION_DATABASE' }, 503);
}
export async function GET(request: Request) {
  try {
    const client = await selectionAdmin();
    if (!client) return json({ error: 'Acesso restrito a administradores.' }, 403);
    const params = new URL(request.url).searchParams;
    const parsed = querySchema.safeParse({ search: params.get('search') || '', status: params.get('status') || 'all', page: params.get('page') || 0, id: params.get('id') });
    if (!parsed.success) return json({ error: 'Filtros inválidos.' }, 400);
    const { data, error } = await client.rpc('selection_pages_admin', { p_query: parsed.data });
    if (error) return databaseFailure(error, 'carregar as páginas');
    return json(data);
  } catch { return json({ error: 'Não foi possível carregar as páginas.' }, 503); }
}
const mutation = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), id: z.string().uuid().nullable(), version: z.number().int().nonnegative(), content: selectionPageSchema }),
  z.object({ action: z.literal('duplicate'), id: z.string().uuid() }),
  z.object({ action: z.literal('delete'), id: z.string().uuid(), version: z.number().int().positive() }),
]);
export async function POST(request: Request) {
  if (!validAffiliateOrigin(request)) return json({ error: 'Origem inválida.' }, 403);
  try {
    const client = await selectionAdmin();
    if (!client) return json({ error: 'Acesso restrito a administradores.' }, 403);
    const raw = await request.text();
    if (raw.length > 1_000_000) return json({ error: 'Conteúdo muito grande.' }, 413);
    let input: unknown;
    try { input = JSON.parse(raw); } catch { return json({ error: 'O conteúdo enviado não pôde ser lido. Atualize a página e tente novamente.', code: 'INVALID_JSON' }, 400); }
    const parsed = mutation.safeParse(input);
    if (!parsed.success) return json({ error: 'Revise os campos sinalizados antes de salvar.', code: 'VALIDATION', issues: selectionIssues(parsed.error.issues) }, 400);
    const deleting = parsed.data.action === 'delete';
    const { data, error } = parsed.data.action === 'delete'
      ? await client.rpc('selection_pages_delete', { p_id: parsed.data.id, p_version: parsed.data.version })
      : await client.rpc('selection_pages_write', { p_input: parsed.data });
    if (error) return databaseFailure(error, deleting ? 'excluir a página' : 'salvar a página');
    return json(data);
  } catch { return json({ error: 'Não foi possível conectar ao serviço para salvar. Tente novamente em instantes.', code: 'SERVICE_UNAVAILABLE' }, 503); }
}
