"use client";

import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { Search, BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { PageHero } from "@/components/layout/PageHero";
import { Skeleton } from "@/components/ui/skeleton";
import { FeaturedGuideCard } from "@/components/guides/FeaturedGuideCard";
import { GuideListItem } from "@/components/guides/GuideListItem";
import { GuideSearchOverlay } from "@/components/guides/GuideSearchOverlay";
import { useGuidePublicCategories } from "@/hooks/useGuidePublicCategories";
import { useGuides, Guide } from "@/hooks/useGuides";
import { useManagementMode } from "@/hooks/useManagementMode";
import { usePageSettings } from "@/hooks/usePageSettings";
import { useUserRoles } from "@/hooks/useUserRoles";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Pagination, PaginationContent, PaginationItem, PaginationEllipsis } from "@/components/ui/pagination";

const GUIDES_PER_PAGE = 10;

const GuidesAdminView = lazy(() => import("@/components/pages/GuidesAdminView"));

const noopAdminActions = {
  onEdit: (_guide: Guide) => {},
  onDelete: (_guide: Guide) => {},
  onTogglePublished: (_guide: Guide) => {},
  onToggleFeatured: (_guide: Guide) => {},
};

function GuidesList({
  guides,
  showAdmin,
  adminActions,
  showFeatured,
}: {
  guides: Guide[];
  showAdmin: boolean;
  adminActions: {
    onEdit: (g: Guide) => void;
    onDelete: (g: Guide) => void;
    onTogglePublished: (g: Guide) => void;
    onToggleFeatured: (g: Guide) => void;
  };
  showFeatured: boolean;
}) {
  const [page, setPage] = useState(1);
  const listStart = useRef<HTMLDivElement>(null);
  const { featuredGuide, listGuides } = useMemo(() => {
    if (!guides.length) return { featuredGuide: null, listGuides: [] as Guide[] };

    if (!showFeatured) {
      const sorted = [...guides].sort((a, b) => {
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });
      return { featuredGuide: null, listGuides: sorted };
    }

    const featuredCandidates = guides
      .filter((g) => g.is_featured)
      .sort((a, b) => {
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });

    const featured =
      featuredCandidates[0] ??
      [...guides].sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      )[0] ??
      null;

    const rest = guides
      .filter((g) => g.id !== featured?.id)
      .sort((a, b) => {
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });

    return { featuredGuide: featured, listGuides: rest };
  }, [guides, showFeatured]);

  const orderedGuides = featuredGuide ? [featuredGuide, ...listGuides] : listGuides;
  const totalPages = Math.max(1, Math.ceil(orderedGuides.length / GUIDES_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * GUIDES_PER_PAGE;
  const visibleGuides = orderedGuides.slice(start, start + GUIDES_PER_PAGE);
  const changePage = (nextPage: number) => {
    setPage(nextPage);
    listStart.current?.scrollIntoView({ block: "start", behavior: "instant" });
    listStart.current?.focus({ preventScroll: true });
  };
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1)
    .filter(number => number === 1 || number === totalPages || Math.abs(number - currentPage) <= 1);
  const renderPagination = (position: string) => totalPages > 1 && (
    <Pagination aria-label={`Paginação de guias — ${position}`}>
      <PaginationContent>
        <PaginationItem>
          <Button variant="ghost" className="gap-1 px-2 sm:px-3" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)} aria-label="Página anterior">
            <ChevronLeft className="h-4 w-4" /><span className="hidden sm:inline">Anterior</span>
          </Button>
        </PaginationItem>
        {pageNumbers.map((number, index) => (
          <PaginationItem key={number} className="flex items-center gap-1">
            {index > 0 && number - pageNumbers[index - 1] > 1 && <PaginationEllipsis className="w-6" />}
            <Button className="h-9 w-9" variant={number === currentPage ? "outline" : "ghost"} size="icon" aria-label={`Página ${number}`} aria-current={number === currentPage ? "page" : undefined} onClick={() => changePage(number)}>
              {number}
            </Button>
          </PaginationItem>
        ))}
        <PaginationItem>
          <Button variant="ghost" className="gap-1 px-2 sm:px-3" disabled={currentPage === totalPages} onClick={() => changePage(currentPage + 1)} aria-label="Próxima página">
            <span className="hidden sm:inline">Próximo</span><ChevronRight className="h-4 w-4" />
          </Button>
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );

  if (guides.length === 0) {
    return (
      <div className="py-16 text-center">
        <BookOpen className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
        <p className="text-lg text-muted-foreground">Nenhum guia encontrado.</p>
      </div>
    );
  }

  return (
    <div ref={listStart} tabIndex={-1} className="scroll-mt-24 space-y-6 outline-none" data-guide-list>
      <div className="space-y-3">
        <p role="status" className="text-center text-sm text-muted-foreground">
          {start + 1}–{Math.min(start + GUIDES_PER_PAGE, orderedGuides.length)} de {orderedGuides.length} guias
        </p>
        {renderPagination("início")}
      </div>
        <div className="space-y-4">
          {visibleGuides.map((guide) => guide.id === featuredGuide?.id ? (
            <FeaturedGuideCard key={guide.id} guide={guide} showAdmin={showAdmin} {...adminActions} />
          ) : (
            <GuideListItem
              key={guide.id}
              guide={guide}
              showAdmin={showAdmin}
              {...adminActions}
            />
          ))}
        </div>
      {renderPagination("fim")}
    </div>
  );
}

export default function GuiasNext() {
  const ps = usePageSettings("/guias");
  const { isAdmin, isModerator, loading: rolesLoading } = useUserRoles();
  const { isManagementMode } = useManagementMode();
  const [searchTerm, setSearchTerm] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");

  const showAdmin = isAdmin && isManagementMode;
  const { data: guides, isLoading } = useGuides(showAdmin);

  const { data: publicCategoriesRows } = useGuidePublicCategories();
  const publicCategories = (publicCategoriesRows ?? []).map((c) => c.name);

  const publicGuides = useMemo(() => {
    if (!guides) return [] as Guide[];
    return guides.filter((g) => g.is_published);
  }, [guides]);

  const filtered = useMemo(() => {
    if (!guides) return [] as Guide[];
    let list = guides;

    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      list = list.filter((g) => g.title.toLowerCase().includes(lower));
    }

    if (categoryFilter !== "all") {
      list = list.filter((g) => g.public_category === categoryFilter);
    }

    return list;
  }, [guides, searchTerm, categoryFilter]);

  const renderPublicContent = () => {
    if (isLoading) {
      return (
        <div className="space-y-6">
          <Skeleton className="h-64 rounded-[1.2rem]" />
          <Skeleton className="h-24 rounded-[1.2rem]" />
          <Skeleton className="h-24 rounded-[1.2rem]" />
        </div>
      );
    }

    return (
      <GuidesList
        key={JSON.stringify([categoryFilter, searchTerm])}
        guides={filtered}
        showAdmin={false}
        adminActions={noopAdminActions}
        showFeatured
      />
    );
  };

  return (
    <>
      <PageHero compactMobile
        title={ps.headerTitle || "Guias"}
        description={
          ps.headerDescription ||
          "Conteudos praticos e evergreen para estudar com mais clareza e aproveitar oportunidades."
        }
      />

      <main className="w-full max-w-[1504px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:py-14 pb-16">
        {!rolesLoading && isModerator && (
          <div className="mb-6 flex justify-end">
            <Button asChild><Link href="/moderador">Painel do moderador</Link></Button>
          </div>
        )}
        <div className="mb-8 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <nav
              aria-label="Filtrar por categoria"
              className="flex-1 min-w-0 -mx-1 overflow-x-auto scrollbar-none overscroll-x-contain"
            >
              <ul className="flex items-center gap-1.5 px-1 whitespace-nowrap">
                {[{ value: "all", label: "Todas" }, ...publicCategories.map((c) => ({ value: c, label: c }))].map((cat) => {
                  const active = categoryFilter === cat.value;
                  return (
                    <li key={cat.value} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => setCategoryFilter(cat.value)}
                        aria-pressed={active}
                        className={cn(
                          "inline-flex items-center rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:bg-accent hover:text-accent-foreground"
                        )}
                      >
                        {cat.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Abrir busca de guias"
              className="shrink-0 inline-flex items-center justify-center h-10 w-10 rounded-full border border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showAdmin ? (
          <Suspense fallback={<Skeleton className="h-64 rounded-[1.2rem]" />}>
            <GuidesAdminView guides={guides} isLoading={isLoading} filteredGuides={filtered} />
          </Suspense>
        ) : (
          renderPublicContent()
        )}
      </main>

      <GuideSearchOverlay
        open={searchOpen}
        onOpenChange={(o) => {
          setSearchOpen(o);
          if (!o) setSearchTerm("");
        }}
        guides={publicGuides}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
      />
    </>
  );
}
