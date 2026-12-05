"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, EyeOff, Loader2, Lock, Package, PenTool, RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { getErrorMessage } from "@/lib/error-message";
import { PUBLIC_SUPABASE_URL } from "@/lib/runtime-env";
import { cn } from "@/lib/utils";
import type { KnowledgeEntry } from "@/hooks/useGuideFlowKnowledge";

/**
 * Leitura da Biblioteca do fluxo de guias para moderadores.
 * Só chama a ação "list" da edge function guide-flow-knowledge, que é a única
 * liberada para moderadores no servidor. Criar, editar, excluir, ativar e
 * sincronizar continuam exclusivos do admin (/admin/fluxo-guias/biblioteca).
 */

const CATEGORIES: Record<string, string> = {
  editorial: "Editorial",
  tom: "Tom e linguagem",
  cta: "CTAs",
  seo: "SEO",
  estrutura: "Estrutura",
  referencia: "Referência",
  geral: "Geral",
};

const DIRECTIVE_CATEGORIES = new Set(["editorial", "tom", "cta", "seo", "estrutura"]);

type KindFilter = "all" | "diretrizes" | "referencias";
type StatusFilter = "active" | "all";

const categoryLabel = (category: string) => CATEGORIES[category] ?? category;

const isDirective = (entry: KnowledgeEntry) =>
  entry.source_bucket === "guide-structure" || (entry.source_bucket !== "guide-library" && DIRECTIVE_CATEGORIES.has(entry.category));

function useKnowledgeList() {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sessão expirada. Entre novamente.");
      const response = await fetch(`${PUBLIC_SUPABASE_URL}/functions/v1/guide-flow-knowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action: "list" }),
      });
      if (!response.ok) throw new Error("Não foi possível carregar a biblioteca.");
      const data = (await response.json()) as KnowledgeEntry[];
      setEntries(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return { entries, isLoading, error, reload: load };
}

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-8 rounded-full border px-3 text-xs font-semibold transition-colors",
        active ? "border-primary/30 bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground hover:bg-accent/60",
      )}
    >
      {children}
    </button>
  );
}

export default function ModeratorKnowledgeLibrary() {
  const { entries, isLoading, error, reload } = useKnowledgeList();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("diretrizes");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return entries.filter((entry) => {
      if (status === "active" && !entry.is_active) return false;
      if (kind === "diretrizes" && !isDirective(entry)) return false;
      if (kind === "referencias" && isDirective(entry)) return false;
      if (!term) return true;
      return `${entry.title}\n${entry.content}`.toLocaleLowerCase("pt-BR").includes(term);
    });
  }, [entries, query, kind, status]);

  const selected = filtered.find((entry) => entry.id === selectedId) ?? filtered[0] ?? null;
  const directiveCount = entries.filter((entry) => entry.is_active && isDirective(entry)).length;
  const referenceCount = entries.filter((entry) => entry.is_active && !isDirective(entry)).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Biblioteca</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Diretrizes editoriais e referências que o fluxo usa para gerar os guias.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="h-8 gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground">
            <Lock className="h-3 w-3" /> Somente leitura
          </Badge>
          <Button variant="outline" size="sm" onClick={() => void reload()} disabled={isLoading} className="h-8 gap-1.5 rounded-full text-xs">
            <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} /> Atualizar
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPill active={kind === "diretrizes"} onClick={() => setKind("diretrizes")}>Diretrizes ({directiveCount})</FilterPill>
          <FilterPill active={kind === "referencias"} onClick={() => setKind("referencias")}>Referências ({referenceCount})</FilterPill>
          <FilterPill active={kind === "all"} onClick={() => setKind("all")}>Tudo</FilterPill>
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <FilterPill active={status === "active"} onClick={() => setStatus("active")}>Só ativas</FilterPill>
          <FilterPill active={status === "all"} onClick={() => setStatus("all")}>Incluir inativas</FilterPill>
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar no título ou no texto"
            className="h-9 rounded-full pl-8 text-sm"
            aria-label="Buscar na biblioteca"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : error ? (
        <div className="rounded-[var(--admin-radius)] border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">{error}</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[var(--admin-radius)] border p-12 text-center">
          <BookOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {entries.length === 0 ? "A biblioteca ainda está vazia." : "Nenhuma entrada com esses filtros."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
          <nav aria-label="Entradas da biblioteca" className="space-y-1.5 lg:max-h-[calc(100vh-15rem)] lg:overflow-y-auto lg:pr-1">
            {filtered.map((entry) => {
              const isSelected = selected?.id === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  aria-current={isSelected ? "true" : undefined}
                  className={cn(
                    "w-full rounded-[var(--admin-radius)] border px-3 py-2.5 text-left transition-colors",
                    isSelected ? "border-primary/30 bg-primary/10" : "bg-card hover:bg-accent/50",
                    !entry.is_active && "opacity-60",
                  )}
                >
                  <p className="line-clamp-2 text-sm font-medium">{entry.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>{categoryLabel(entry.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.content.length.toLocaleString("pt-BR")} caracteres</span>
                    {!entry.is_active && <><span aria-hidden="true">·</span><span>Inativa</span></>}
                  </div>
                </button>
              );
            })}
          </nav>

          {selected && (
            <article className="min-w-0 rounded-[var(--admin-radius)] border bg-card">
              <header className="space-y-2 border-b px-5 py-4">
                <h2 className="text-lg font-semibold leading-snug">{selected.title}</h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="text-[11px]">{categoryLabel(selected.category)}</Badge>
                  <Badge variant="secondary" className="gap-1 text-[11px]">
                    {selected.source_type === "storage" ? <Package className="h-3 w-3" /> : <PenTool className="h-3 w-3" />}
                    {selected.source_type === "storage" ? selected.source_path ?? selected.source_bucket : "Manual"}
                  </Badge>
                  {!selected.is_active && (
                    <Badge variant="secondary" className="gap-1 text-[11px]"><EyeOff className="h-3 w-3" /> Inativa, fora do fluxo</Badge>
                  )}
                  <span className="text-[11px] text-muted-foreground">
                    Atualizada em {new Date(selected.updated_at || selected.created_at).toLocaleDateString("pt-BR")}
                  </span>
                </div>
              </header>
              <div className="px-5 py-4 lg:max-h-[calc(100vh-21rem)] lg:overflow-y-auto">
                <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-foreground">{selected.content}</pre>
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
