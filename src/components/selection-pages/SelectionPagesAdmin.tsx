'use client';
import { AdminSelect } from './AdminSelect';
import { ContestLogoEditor } from './ContestLogoEditor';
import { Checkbox } from '@/components/ui/checkbox';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Copy, Eye, Plus, Trash2, Search, FileText, Pencil, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { SelectionPageView } from './SelectionPageView';
import { ContestFields, Field, SelectionErrors } from './SelectionFields';
import { selectionIssues, type SelectionIssue, emptyContest, pageStatuses, selectionPageSchema, type SelectionPage, type SelectionContent, type SelectionContest } from '@/lib/selection-pages';

type Row = Omit<SelectionPage, 'contests'> & { contest_count: number };
type Metric = { event_name: string; contest_id: string | null; link_id: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; events: number };
class RequestError extends Error { constructor(message: string, public issues: SelectionIssue[] = []) { super(message); } }
async function request<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try { response = await fetch(url, { cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); }
  catch { throw new RequestError('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'); }
  const data = await response.json().catch(() => { throw new RequestError('O servidor retornou uma resposta inesperada. Tente novamente em instantes.'); });
  if (!response.ok) throw new RequestError(data.error || 'Não foi possível concluir a operação.', data.issues || []);
  return data;
}
function move<T>(items: T[], index: number, delta: number): T[] { const copy = [...items]; const target = index + delta; if (target < 0 || target >= copy.length) return copy; [copy[index],copy[target]] = [copy[target],copy[index]]; return copy; }
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const initial = (): SelectionContent => ({ name: '', title: '', description: '', status: 'draft', contests: [] });

export default function SelectionPagesAdmin() {
  const cache = useQueryClient();
  const [expandedContests, setExpandedContests] = useState<Set<string>>(new Set());
  function toggleContest(id: string) { setExpandedContests(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
  function addContest() { if (!editing) return; const contest = emptyContest(); setExpandedContests(current => new Set([...current, contest.id])); update({ ...editing, contests: [...editing.contests, contest] }); }
  const [discardOpen, setDiscardOpen] = useState(false);
  const [deleting, setDeleting] = useState<Pick<SelectionPage, 'id' | 'name' | 'version'> | null>(null);
  const [deleteError, setDeleteError] = useState('');
  function confirmDelete(target: Pick<SelectionPage, 'id' | 'name' | 'version'>) { setDeleteError(''); setDeleting(target); }
  async function removePage() {
    if (!deleting || busy) return;
    setBusy(true); setDeleteError('');
    try {
      await request('/api/admin/selection-pages', { action: 'delete', id: deleting.id, version: deleting.version });
      setDeleting(null); setEditing(null); setSaved(null); setDirty(false); setPreview(false); setError(''); setIssues([]); setValidated(false); setMetrics([]);
      if (page > 0 && list.data?.items.length === 1) setPage(p => p - 1);
      await cache.invalidateQueries({ queryKey: ['selection-pages'] });
      toast.success('Página excluída.');
    } catch (e) { setDeleteError((e as Error).message); }
    finally { setBusy(false); }
  }
  const [issues, setIssues] = useState<SelectionIssue[]>([]);
  const [validated, setValidated] = useState(false);
  function focusIssue(path: string) {
    setPreview(false);
    const match = /^contests\.(\d+)/.exec(path);
    const contest = match && editing?.contests[Number(match[1])];
    if (contest) setExpandedContests(current => new Set([...current, contest.id]));
    setTimeout(() => {
      const field = document.querySelector<HTMLElement>(`[data-field="${path}"]`);
      let ancestor = field?.parentElement;
      while (ancestor) { if (ancestor instanceof HTMLDetailsElement) ancestor.open = true; ancestor = ancestor.parentElement; }
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      field?.querySelector<HTMLElement>('input,select,textarea,button')?.focus({ preventScroll: true });
    }, 0);
  }
  const [search, setSearch] = useState(''); const [status, setStatus] = useState('all'); const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<SelectionContent | null>(null); const [saved, setSaved] = useState<SelectionPage | null>(null);
  const [metrics, setMetrics] = useState<Metric[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [preview, setPreview] = useState(false); const [dirty, setDirty] = useState(false);
  const list = useQuery({ queryKey: ['selection-pages',search,status,page], queryFn: () => request<{ items: Row[]; total: number }>(`/api/admin/selection-pages?search=${encodeURIComponent(search)}&status=${status}&page=${page}`), retry: false });
  function update(next: SelectionContent) { setEditing(next); setDirty(true); if (validated) { const result = selectionPageSchema.safeParse(next); setIssues(result.success ? [] : selectionIssues(result.error.issues)); } }
  function updateContest(index: number, next: SelectionContest) { if (editing) update({ ...editing, contests: editing.contests.map((c,i) => i === index ? next : c) }); }
  async function open(id: string) { setBusy(true); setError(''); setIssues([]); setValidated(false); try { const data = await request<{ page: SelectionPage; metrics: Metric[] }>(`/api/admin/selection-pages?id=${id}`); if (!data.page) throw new Error('Página não encontrada.'); const { name,title,description,status,contests } = data.page; setEditing({ name,title,description,status,contests }); setSaved(data.page); setExpandedContests(new Set()); setMetrics(data.metrics); setDirty(false); } catch(e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function duplicate(id: string) { setBusy(true); setError(''); try { const copy = await request<SelectionPage>('/api/admin/selection-pages', { action: 'duplicate', id }); await cache.invalidateQueries({ queryKey: ['selection-pages'] }); await open(copy.id); toast.success('Cópia independente criada como rascunho.'); } catch(e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function save(nextStatus = editing?.status) {
    if (!editing || !nextStatus) return;
    const parsed = selectionPageSchema.safeParse({ ...editing, status: nextStatus });
    setValidated(true);
    if (!parsed.success) { const next = selectionIssues(parsed.error.issues); setIssues(next); setError(''); focusIssue(next[0].path); return; }
    setIssues([]);
    setBusy(true); setError('');
    try { const result = await request<SelectionPage>('/api/admin/selection-pages', { action: 'save', id: saved?.id || null, version: saved?.version || 0, content: parsed.data }); setSaved(result); setEditing(parsed.data); setDirty(false); await cache.invalidateQueries({ queryKey: ['selection-pages'] }); toast.success('Página salva.'); }
    catch(e) { if (e instanceof RequestError && e.issues.length) { setIssues(e.issues); focusIssue(e.issues[0].path); } else setError((e as Error).message); } finally { setBusy(false); }
  }
  function leaveEditor() { setDiscardOpen(false); setEditing(null); setSaved(null); setDirty(false); setMetrics([]); setPreview(false); setError(''); setIssues([]); setValidated(false); }
  function requestLeaveEditor() { if (busy) return; if (dirty) setDiscardOpen(true); else leaveEditor(); }
  async function copyUrl(address: string) { try { await navigator.clipboard.writeText(`${window.location.origin}/selecoes/${address}`); toast.success('URL copiada.'); } catch { toast.error('Não foi possível copiar a URL.'); } }
  const orderButtons = (index: number, count: number, change: (delta: number) => void, label: string) => <><Button type="button" size="icon" variant="outline" title={`Subir ${label}`} aria-label={`Subir ${label}`} disabled={index === 0 || busy} onClick={() => change(-1)}><ArrowUp className="h-4 w-4" /></Button><Button type="button" size="icon" variant="outline" title={`Descer ${label}`} aria-label={`Descer ${label}`} disabled={index === count-1 || busy} onClick={() => change(1)}><ArrowDown className="h-4 w-4" /></Button></>;

  return <SelectionErrors.Provider value={issues}><div className="admin-radius w-full min-w-0 space-y-6">
    <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
      <AlertDialogContent className="admin-radius"><AlertDialogHeader><AlertDialogTitle>Descartar alterações?</AlertDialogTitle><AlertDialogDescription>{saved ? 'As alterações não salvas serão descartadas. A versão já salva será mantida.' : 'Os dados preenchidos serão descartados. Nenhuma página será criada.'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Continuar editando</AlertDialogCancel><Button type="button" variant="destructive" onClick={leaveEditor}>Descartar e voltar</Button></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={!!deleting} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}>
      <AlertDialogContent className="admin-radius"><AlertDialogHeader><AlertDialogTitle>Excluir página?</AlertDialogTitle><AlertDialogDescription>A página “{deleting?.name}” e seus concursos e links serão excluídos permanentemente. O endereço deixará de funcionar. Esta ação não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader>
        {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><Button variant="destructive" disabled={busy} onClick={removePage}>{busy ? 'Excluindo…' : 'Excluir página'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Páginas de concursos</h1><p className="mt-2 text-sm text-muted-foreground">Organize concursos, informações e links em um endereço permanente.</p></div>{!editing && <Button disabled={busy} onClick={() => { setIssues([]); setValidated(false); setSaved(null); setEditing(initial()); setMetrics([]); setDirty(false); setError(''); }}><Plus className="mr-2 h-4 w-4" />Criar página</Button>}</header>
    {error && <p role="alert" className="break-words rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
    {issues.length > 0 && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 p-4 text-sm"><p className="font-semibold">Revise {issues.length} campo(s) antes de salvar.</p><ul className="space-y-2">{issues.slice(0,3).map(issue => <li key={issue.path}><button type="button" className="text-left text-destructive underline underline-offset-4" onClick={() => focusIssue(issue.path)}>{issue.label}: {issue.message}</button></li>)}</ul>{issues.length > 3 && <p className="text-muted-foreground">Mais {issues.length-3} campo(s) estão sinalizados no formulário. Corrija os primeiros para continuar.</p>}</div>}
    {!editing ? <>
      <div className="flex flex-wrap items-end gap-3 rounded-[var(--admin-radius)] border border-border bg-card p-4 shadow-[var(--admin-shadow)]"><div className="min-w-0 flex-1 space-y-2"><label htmlFor="selection-search" className="text-sm font-medium">Buscar por nome</label><div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="selection-search" className="pl-10" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="Nome interno da página" maxLength={200} /></div></div><div className="w-full space-y-2 sm:w-56"><label htmlFor="selection-status" className="text-sm font-medium">Status</label><AdminSelect id="selection-status" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}><option value="all">Todos</option>{Object.entries(pageStatuses).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</AdminSelect></div></div>
      {list.isPending && <p role="status">Carregando páginas…</p>}{list.isError && <div role="alert"><p>{list.error.message}</p><Button variant="outline" onClick={() => list.refetch()}>Tentar novamente</Button></div>}
      {list.data && <><div className="overflow-hidden rounded-[var(--admin-radius)] border border-border bg-card shadow-[var(--admin-shadow)]"><div className="flex items-center justify-between border-b px-5 py-4"><h2 className="font-semibold">Lista de páginas</h2><Badge variant="secondary">{list.data.total} página(s)</Badge></div>
      <Table><TableHeader className="bg-muted/50"><TableRow><TableHead>Nome</TableHead><TableHead>Concursos</TableHead><TableHead>Status</TableHead><TableHead>Atualização</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>
      {!list.data.items.length && <TableRow><TableCell colSpan={5} className="h-44 text-center"><FileText className="mx-auto mb-3 h-7 w-7 text-muted-foreground/60" /><p className="font-medium">Nenhuma página encontrada</p><p className="mt-1 text-sm text-muted-foreground">{search || status !== 'all' ? 'Ajuste a busca ou o status para ver outras páginas.' : 'Crie sua primeira página para organizar concursos e links.'}</p></TableCell></TableRow>}
      {list.data.items.map(row => <TableRow key={row.id} className="hover:bg-muted/30"><TableCell className="min-w-44 font-medium"><button className="text-left hover:text-primary" onClick={() => open(row.id)} disabled={busy}>{row.name}</button></TableCell><TableCell>{row.contest_count}</TableCell><TableCell><Badge variant="outline" className={row.status === 'published' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : row.status === 'draft' ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}>{pageStatuses[row.status]}</Badge></TableCell><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(row.updated_at).toLocaleString('pt-BR')}</TableCell><TableCell><div className="flex justify-end gap-1"><Button size="icon" variant="ghost" className="h-8 w-8" title="Editar" aria-label="Editar" disabled={busy} onClick={() => open(row.id)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="h-8 w-8" title="Duplicar" aria-label="Duplicar" disabled={busy} onClick={() => duplicate(row.id)}><Copy className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="h-8 w-8" title="Copiar URL" aria-label="Copiar URL" onClick={() => copyUrl(row.public_id)}><Link2 className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="h-8 w-8" title="Visualizar" asChild><a aria-label="Visualizar em nova aba" href={`/selecoes/${row.public_id}`} target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4" /></a></Button><Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" title="Excluir página" aria-label={`Excluir página ${row.name}`} disabled={busy} onClick={() => confirmDelete(row)}><Trash2 className="h-4 w-4" /></Button></div></TableCell></TableRow>)}
      </TableBody></Table></div>
      <div className="flex items-center justify-between gap-3"><Button variant="outline" disabled={page === 0 || list.isFetching} onClick={() => setPage(p => p-1)}>Anterior</Button><span className="text-sm">Página {page+1}</span><Button variant="outline" disabled={(page+1)*20 >= list.data.total || list.isFetching} onClick={() => setPage(p => p+1)}>Próxima</Button></div></>}
    </> : <>
      <div className="flex flex-wrap gap-2"><Button variant="outline" type="button" disabled={busy} onClick={requestLeaveEditor}>Voltar à lista</Button><Button variant="outline" onClick={() => setPreview(!preview)}><Eye className="mr-2 h-4 w-4" />{preview ? 'Voltar ao editor' : 'Prévia das alterações'}</Button>{saved && <Button variant="outline" onClick={() => copyUrl(saved.public_id)}>Copiar URL</Button>}<Badge variant="secondary">{pageStatuses[editing.status]}{dirty ? ' · alterações não salvas' : ''}</Badge></div>
      {saved && <Button variant="destructive" disabled={busy} onClick={() => confirmDelete(saved)}><Trash2 className="mr-2 h-4 w-4" />Excluir página</Button>}{saved && <p className="break-all text-xs text-muted-foreground">Endereço permanente: /selecoes/{saved.public_id}</p>}
      {preview ? <div className="rounded-xl border bg-background"><SelectionPageView preview page={{ ...editing, id: saved?.id || 'preview', public_id: saved?.public_id || '', updated_at: saved?.updated_at || new Date().toISOString() }} /></div> : <fieldset disabled={busy} className="min-w-0 space-y-6">
        <Card><CardContent className="grid gap-4 p-5 sm:grid-cols-2"><Field path="name" label="Nome interno *"><Input required maxLength={200} value={editing.name} onChange={e => update({ ...editing, name: e.target.value })} /></Field><Field path="title" label="Título público *"><Input required maxLength={250} value={editing.title} onChange={e => update({ ...editing, title: e.target.value })} /></Field><label className="space-y-2 text-sm sm:col-span-2">Descrição<Textarea maxLength={4000} value={editing.description} onChange={e => update({ ...editing, description: e.target.value })} /></label></CardContent></Card>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Concursos ({editing.contests.length})</h2><div className="flex flex-wrap gap-2"><Button type="button" variant="ghost" disabled={!editing.contests.length} onClick={() => setExpandedContests(new Set())}>Recolher todos</Button><Button type="button" variant="ghost" disabled={!editing.contests.length} onClick={() => setExpandedContests(new Set(editing.contests.map(c => c.id)))}>Expandir todos</Button></div><Button variant="outline" disabled={editing.contests.length >= 100} onClick={addContest}><Plus className="mr-2 h-4 w-4" />Adicionar concurso</Button></div>
        {!editing.contests.length && <p className="rounded-xl border p-6 text-sm text-muted-foreground">Adicione o primeiro concurso. Apenas instituição e cargo são obrigatórios.</p>}
        {editing.contests.map((c,i) => <Card key={c.id} data-admin-contest={c.id}><CardContent className="space-y-5 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><button type="button" className="min-w-0 flex-1 space-y-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-md" data-contest-toggle aria-expanded={expandedContests.has(c.id)} aria-controls={`contest-editor-${c.id}`} onClick={() => toggleContest(c.id)}><span className="block break-words font-semibold">{expandedContests.has(c.id) ? '▾' : '▸'} {i+1}. {c.institution || 'Novo concurso'} · {c.role}</span><span className="block text-xs text-muted-foreground">{c.links.length} link(s) · {expandedContests.has(c.id) ? 'Recolher concurso' : 'Expandir concurso'}{issues.some(issue => issue.path.startsWith(`contests.${i}.`)) ? ' · Campos para revisar' : ''}</span></button><div className="flex gap-2">{orderButtons(i,editing.contests.length,d => update({ ...editing, contests: move(editing.contests,i,d) }), 'concurso')}<Button size="icon" variant="outline" title="Remover concurso" aria-label="Remover concurso" onClick={() => { if (window.confirm('Remover este concurso e seus links?')) update({ ...editing, contests: editing.contests.filter((_,j) => j !== i) }); }}><Trash2 className="h-4 w-4" /></Button></div></div>
          <div id={`contest-editor-${c.id}`} hidden={!expandedContests.has(c.id)} className="space-y-5 border-t pt-5">
          <ContestFields contest={c} index={i} onChange={next => updateContest(i,next)} />
          <ContestLogoEditor url={c.logoUrl || ''} institution={c.institution} index={i} onChange={logoUrl => updateContest(i,{ ...c, logoUrl })} onBusyChange={setBusy} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5"><h4 className="font-semibold">Links ({c.links.length})</h4><Button variant="outline" disabled={c.links.length >= 30} onClick={() => updateContest(i,{ ...c, links: [...c.links,{ id: crypto.randomUUID(), title: 'Conhecer pacote no Qconcursos', platform: 'Qconcursos', url: '', description: '', type: 'preparation', affiliate: true, active: true }] })}>Adicionar pacote Qconcursos</Button><Button variant="outline" disabled={c.links.length >= 30} onClick={() => updateContest(i,{ ...c, links: [...c.links,{ id: crypto.randomUUID(), title: '', platform: '', url: '', description: '', type: 'preparation', affiliate: false, active: true }] })}>Adicionar link</Button></div>
          <p className="text-xs text-muted-foreground">Cole sua URL completa de afiliado no link de preparação. O botão apresenta o pacote; não é a inscrição oficial no concurso. O título e a descrição podem ser personalizados.</p>
          {c.links.map((l,j) => { const change = (patch: Partial<typeof l>) => updateContest(i,{ ...c, links: c.links.map((item,k) => k === j ? { ...l,...patch } : item) }); return <div key={l.id} className="space-y-4 rounded-lg border bg-muted/20 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">Link {j+1}</span><div className="flex gap-2">{orderButtons(j,c.links.length,d => updateContest(i,{ ...c, links: move(c.links,j,d) }), 'link')}<Button size="icon" variant="outline" title="Remover link" aria-label="Remover link" onClick={() => updateContest(i,{ ...c, links: c.links.filter((_,k) => k !== j) })}><Trash2 className="h-4 w-4" /></Button></div></div><div className="grid gap-4 sm:grid-cols-2">{(['title','platform','url','description'] as const).map(key => <Field key={key} path={`contests.${i}.links.${j}.${key}`} label={{ title: 'Título do botão *', platform: 'Plataforma', url: 'URL completa *', description: 'Descrição' }[key]}><Input type={key === 'url' ? 'url' : 'text'} value={l[key]} maxLength={key === 'url' ? 8000 : key === 'title' ? 150 : 4000} onChange={e => change({ [key]: e.target.value })} /></Field>)}<label className="space-y-2 text-sm">Tipo<AdminSelect className={selectClass} value={l.type} onChange={e => change({ type: e.target.value as typeof l.type })}><option value="preparation">Preparação</option><option value="official">Fonte oficial</option></AdminSelect></label><div className="flex flex-wrap items-center gap-4 text-sm"><label className="flex items-center gap-2"><Checkbox checked={l.active} onCheckedChange={checked => change({ active: checked === true })} />Ativo</label><label className="flex items-center gap-2"><Checkbox checked={l.affiliate} onCheckedChange={checked => change({ affiliate: checked === true })} />Link de afiliado</label></div></div></div>; })}
          </div>
        </CardContent></Card>)}
      </fieldset>}
      <div className="flex flex-wrap gap-3 rounded-xl border bg-card p-4"><Button type="button" variant="outline" disabled={busy} onClick={requestLeaveEditor}>Cancelar</Button><Button disabled={busy} onClick={() => save()}>{busy ? 'Salvando…' : 'Salvar alterações'}</Button>{editing.status !== 'published' && <Button disabled={busy} onClick={() => save('published')}>Publicar</Button>}{editing.status !== 'archived' && saved && <Button variant="outline" disabled={busy} onClick={() => save('archived')}>Arquivar</Button>}{editing.status !== 'draft' && <Button variant="outline" disabled={busy} onClick={() => save('draft')}>Tornar rascunho</Button>}</div>
      {saved && <Card><CardContent className="space-y-4 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Métricas desta página</h2><Button variant="outline" disabled={busy || dirty} onClick={() => open(saved.id)}>Atualizar métricas</Button></div><p className="text-sm text-muted-foreground">Eventos acumulados, sem acessos administrativos. Não representam usuários únicos nem vendas. A origem aparece quando há parâmetros UTM.</p><div className="flex flex-wrap gap-6"><p><strong>{metrics.filter(m => m.event_name === 'selection_page_view').reduce((n,m) => n+Number(m.events),0)}</strong> visualizações</p><p><strong>{metrics.filter(m => m.event_name === 'selection_link_click').reduce((n,m) => n+Number(m.events),0)}</strong> cliques</p></div>{metrics.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento registrado.</p>}<ul className="space-y-2">{metrics.map((m,i) => { const contest = saved.contests.find(c => c.id === m.contest_id); const link = contest?.links.find(l => l.id === m.link_id); return <li key={i} className="break-words rounded-lg border p-3 text-sm">{m.event_name === 'selection_page_view' ? 'Visualização da página' : `${contest?.institution || 'Concurso removido'} · ${link?.title || 'Link removido'}`} — {m.events} evento(s)<span className="mt-1 block text-xs text-muted-foreground">Origem: {m.utm_source || 'Não informada'} · Meio: {m.utm_medium || 'Não informado'} · Campanha: {m.utm_campaign || 'Não informada'}</span></li>; })}</ul></CardContent></Card>}
    </>}
  </div></SelectionErrors.Provider>;
}
