'use client';
import { useEffect, useRef, useState } from 'react';
import { ContestLogo } from './ContestLogo';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, CheckCircle2, ChevronRight, GraduationCap, MapPin, ScrollText } from 'lucide-react';
import { useAnalyticsTracker } from '@/hooks/useAnalyticsTracker';
import { contestFields, contestStatuses, safeUrl, type PublicSelectionPage, type SelectionContest } from '@/lib/selection-pages';

const statusStyle: Record<SelectionContest['status'], string> = {
  open: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  closed: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400',
  ongoing: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  historical: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  pending: 'border-border bg-muted text-muted-foreground',
};
const extraFields = ['requirements','benefits','workload','organizer','stages','officialSources'] as const;
const formatDate = (value: string) => value.split('-').reverse().join('/');

export function SelectionPageView({ page, preview = false }: { page: PublicSelectionPage; preview?: boolean }) {
  const { track, analyticsReady, isAdmin } = useAnalyticsTracker();
  const viewed = useRef('');
  const [selectedContest, setSelectedContest] = useState('');
  const [highlightedContest, setHighlightedContest] = useState('');
  useEffect(() => {
    function syncHash() {
      const id = window.location.hash.replace(/^#concurso-/, '');
      setSelectedContest(page.contests.some(c => c.id === id) ? id : '');
    }
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [page.contests]);
  useEffect(() => {
    if (!highlightedContest) return;
    document.getElementById(`concurso-${highlightedContest}`)?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setHighlightedContest(''), 1600);
    return () => window.clearTimeout(timer);
  }, [highlightedContest]);
  function attribution() {
    const params = new URLSearchParams(window.location.search);
    return Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].flatMap(key => params.get(key) ? [[key, params.get(key)!.slice(0, 200)]] : []));
  }
  useEffect(() => {
    if (preview || page.status !== 'published' || !analyticsReady || isAdmin || viewed.current === page.id) return;
    viewed.current = page.id;
    void track({ event_name: 'selection_page_view', entity_id: page.id, allowAnonymous: true, meta: attribution() });
  }, [analyticsReady, isAdmin, page.id, page.status, preview, track]);

  return <main data-selection-container className="mx-auto w-full max-w-[1504px] space-y-7 px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
    <nav aria-label="Caminho da página" className="flex items-center gap-2 text-xs text-muted-foreground"><Link href="/" className="hover:text-primary">Início</Link><ChevronRight className="h-3 w-3" aria-hidden="true" /><span>Seleções e oportunidades</span></nav>
    {(preview || page.status === 'draft') && <p role="status" className="rounded-xl border border-primary/30 bg-primary/10 px-5 py-3 text-sm">Prévia administrativa — esta página ainda não está disponível ao público.</p>}
    {page.status === 'archived' && <p role="status" className="rounded-xl border bg-muted p-4 font-medium">Página arquivada. As informações abaixo foram preservadas e podem estar desatualizadas.</p>}
    <header className="flex flex-wrap items-end justify-between gap-6 border-b pb-7"><div className="min-w-0 space-y-3"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary"><ScrollText className="h-4 w-4" aria-hidden="true" />Seleções e oportunidades</p><h1 className="break-words text-3xl font-bold tracking-tight sm:text-4xl">{page.title}</h1>{page.description && <p className="max-w-3xl whitespace-pre-wrap break-words leading-relaxed text-muted-foreground">{page.description}</p>}</div><span className="shrink-0 rounded-full border bg-card px-4 py-2 text-sm font-medium">{page.contests.length} {page.contests.length === 1 ? 'concurso' : 'concursos'}</span></header>
    {page.contests.length > 1 && <nav aria-label="Concursos nesta página" className="flex flex-wrap gap-2">{page.contests.map((c, i) => <a key={c.id} href={`#concurso-${c.id}`} onClick={() => { setSelectedContest(c.id); setHighlightedContest(c.id); }} aria-current={selectedContest === c.id ? 'location' : undefined} className={`inline-flex max-w-full items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-primary ${selectedContest === c.id ? 'border-primary bg-primary/15 font-semibold text-primary ring-1 ring-primary/30' : 'bg-card hover:border-primary/50 hover:bg-primary/5'}`}><span className="text-xs font-semibold text-primary">{String(i+1).padStart(2,'0')}</span><span className="break-words">{c.institution}</span></a>)}</nav>}
    {page.contests.length === 0 && <p className="rounded-2xl border bg-card p-8 text-center text-muted-foreground">Nenhum concurso cadastrado nesta página.</p>}
    <div data-selection-grid className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-4">
      {page.contests.map(c => {
        const historical = c.salaryKind === 'historical' || c.status === 'historical';
        const extras = extraFields.filter(key => c[key]);
        return <article id={`concurso-${c.id}`} key={c.id} data-selection-card tabIndex={-1} data-selected={selectedContest === c.id} style={highlightedContest === c.id ? { outline: '2px solid hsl(var(--primary))', outlineOffset: 3 } : undefined} className="group flex min-w-0 scroll-mt-28 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_4px_18px_hsl(var(--foreground)/0.04)] transition-[border-color,box-shadow] hover:border-primary/35 hover:shadow-[0_8px_24px_hsl(var(--primary)/0.08)]">
          <div className="h-1 bg-gradient-to-r from-primary via-primary/60 to-primary/10" />
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-gradient-to-br from-primary/[0.08] to-transparent px-5 py-4 sm:px-6"><span className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider"><ContestLogo url={c.logoUrl} institution={c.institution} />Concurso</span><span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle[c.status]}`}>{contestStatuses[c.status]}</span></div>
          <div className="flex flex-1 flex-col gap-5 p-5 sm:p-6">
            <header className="space-y-2"><h2 className="break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl">{c.institution}</h2><p className="break-words font-medium leading-relaxed">{c.role}{c.specialty && <span className="text-muted-foreground"> · {c.specialty}</span>}</p>{(c.notice || c.year) && <p className="break-words text-xs text-muted-foreground">{[c.notice,c.year].filter(Boolean).join(' · ')}</p>}</header>
            {c.introduction && <p data-contest-introduction className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{c.introduction}</p>}
            {c.links.some(l => l.active && safeUrl(l.url)) && <div className="mt-auto space-y-4 border-t pt-5">{(['preparation','official'] as const).map(type => {
              const links = c.links.filter(l => l.active && l.type === type && safeUrl(l.url));
              return links.length > 0 ? <section key={type} className="space-y-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{type === 'preparation' ? 'Prepare-se para este concurso' : 'Fontes oficiais'}</h3>{links.map(l => <div key={l.id}><a href={l.url} target="_blank" rel={l.affiliate ? 'sponsored noopener noreferrer' : 'noopener noreferrer'} onClick={() => { if (!preview && !isAdmin && page.status === 'published') void track({ event_name: 'selection_link_click', entity_id: page.id, allowAnonymous: true, meta: { ...attribution(), contest_id: c.id, link_id: l.id } }); }} className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${type === 'preparation' ? 'min-h-12 bg-primary text-primary-foreground hover:opacity-90' : 'min-h-10 border hover:border-primary/40 hover:bg-primary/5'}`}><span className="min-w-0 break-words">{l.title}</span><ArrowUpRight className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="sr-only">(abre em nova aba)</span></a>{(l.platform || l.description || l.affiliate) && <p className="mt-2 break-words text-xs leading-relaxed text-muted-foreground">{[l.platform,l.affiliate ? l.description.replace(/Link de afiliado\.\s*/gi, '').trim() : l.description,l.affiliate ? 'Link de afiliado: podemos receber uma comissão pela compra.' : ''].filter(Boolean).join(' · ')}</p>}</div>)}</section> : null;
            })}</div>}
            {(c.education || c.location || c.salary || c.vacancies || c.reserve || c.registrationStart || c.registrationEnd || c.examDate || c.notes || extras.length > 0) && <details className="rounded-xl border border-border/70 bg-background/30 px-4 py-3"><summary className="cursor-pointer text-sm font-semibold marker:text-primary">Ver dados, datas e edital</summary><div className="mt-4 space-y-4">
            {(c.education || c.location) && <div className="space-y-2 border-y border-border/70 py-3 text-sm">{c.education && <p className="flex items-start gap-2.5"><GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0 break-words">{c.education}</span></p>}{c.location && <p className="flex items-start gap-2.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0 break-words">{c.location}</span></p>}</div>}
            {c.salary && <div className="rounded-xl border border-primary/15 bg-primary/[0.06] px-4 py-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{historical ? 'Remuneração histórica — edital anterior' : c.salaryKind === 'current' ? 'Remuneração informada como atual' : 'Remuneração — referência não classificada'}</p><p className="mt-1 whitespace-pre-wrap break-words text-2xl font-bold tracking-tight text-primary">{c.salary}</p>{c.salaryReference && <p className="mt-1 break-words text-xs text-muted-foreground">Referência: {c.salaryReference}</p>}</div>}
            {(c.vacancies || c.reserve) && <dl className="grid grid-cols-2 gap-3">{(['vacancies','reserve'] as const).filter(key => c[key]).map(key => <div key={key} className="min-w-0 rounded-xl border bg-muted/30 px-3 py-2.5"><dt className="text-[11px] text-muted-foreground">{contestFields[key]}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm font-bold">{c[key]}</dd></div>)}</dl>}

            {(c.registrationStart || c.registrationEnd || c.examDate) && <section aria-label="Calendário do concurso" className="space-y-2.5"><h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"><CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />Datas importantes</h3><dl className="space-y-2 text-sm">{(['registrationStart','registrationEnd','examDate'] as const).filter(key => c[key]).map(key => <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2"><dt className="text-muted-foreground">{contestFields[key]}</dt><dd className="font-semibold tabular-nums">{formatDate(c[key])}</dd></div>)}</dl></section>}
            {c.notes && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{c.notes}</p>}
            {extras.length > 0 && <div><dl className="mt-4 space-y-4">{extras.map(key => <div key={key}><dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{contestFields[key]}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{c[key]}</dd></div>)}</dl></div>}
            </div></details>}
          </div>
          {c.checkedAt && <footer className="flex items-start gap-2 border-t bg-muted/20 px-5 py-3 text-[11px] leading-relaxed text-muted-foreground sm:px-6"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><p>Dados conferidos em {formatDate(c.checkedAt)}. Confirme as condições no edital oficial.</p></footer>}
        </article>;
      })}
    </div>
    <p className="border-t pt-5 text-xs text-muted-foreground">Página editada em {new Date(page.updated_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. A conferência dos dados é indicada em cada concurso.</p>
  </main>;
}
