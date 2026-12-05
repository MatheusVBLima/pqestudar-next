"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2, Lock, Mail, RefreshCw, Search, Send, TestTube2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Central de e-mails do moderador. Usa só as rotas /api/moderador/emails/*,
 * que checam o cargo no servidor. O moderador escolhe um modelo salvo pelo
 * admin (sem editar), seleciona contatos da base e envia. O servidor aplica o
 * teto diário compartilhado entre moderadores.
 */

type Segment = "all" | "registered" | "standard" | "premium" | "newsletter" | "unsubscribed";

type EmailContact = {
  id: string;
  email: string;
  name: string | null;
  userId: string | null;
  source: string;
  segments: Array<Exclude<Segment, "all">>;
  createdAt: string | null;
};

type EmailTemplate = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  subject: string;
  preheader: string | null;
  html_body: string;
};

type EmailCampaign = {
  id: string;
  name: string;
  status: string;
  subject: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
};

type Overview = {
  config: {
    resendReady: boolean;
    maxRecipientsPerSend: number;
    testEmail: string | null;
    unlimited: boolean;
    dailyLimit: number | null;
    usedToday: number | null;
    remainingToday: number | null;
    quotaError: boolean;
  };
  templates: EmailTemplate[];
  campaigns: EmailCampaign[];
};

const SEGMENTS: Array<{ value: Segment; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "registered", label: "Cadastrados" },
  { value: "newsletter", label: "Newsletter" },
  { value: "premium", label: "Premium" },
  { value: "standard", label: "Padrão" },
];

const STATUS_LABELS: Record<string, string> = {
  sending: "Enviando",
  sent: "Enviado",
  failed: "Falhou",
  test_sent: "Teste enviado",
  limit_blocked: "Barrado pelo limite",
};

async function readJson(response: Response) {
  const text = await response.text();
  if (!text) return response.ok ? {} : { error: `O servidor respondeu ${response.status} sem detalhes.` };
  try {
    return JSON.parse(text);
  } catch {
    return { error: `O servidor respondeu ${response.status} em formato inesperado.` };
  }
}

function formatDate(value?: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Fortaleza" }).format(
    new Date(value),
  );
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

export default function ModeratorEmailsClient() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [contacts, setContacts] = useState<EmailContact[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [segment, setSegment] = useState<Segment>("all");
  const [query, setQuery] = useState("");
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [templateId, setTemplateId] = useState("");
  const [sending, setSending] = useState<"test" | "selected" | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const response = await fetch("/api/moderador/emails/overview", { cache: "no-store" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar a central de e-mails.");
      setOverview(data as Overview);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar a central de e-mails.");
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadContacts = useCallback(async () => {
    setLoadingContacts(true);
    try {
      const response = await fetch("/api/moderador/emails/contacts", { cache: "no-store" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar os contatos.");
      setContacts(data.contacts || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar os contatos.");
    } finally {
      setLoadingContacts(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    void loadContacts();
  }, [loadOverview, loadContacts]);

  const templates = overview?.templates ?? [];
  const selectedTemplate = templates.find((template) => template.id === templateId) ?? templates[0] ?? null;
  const config = overview?.config;
  const maxPerSend = config?.maxRecipientsPerSend ?? 25;
  const remainingToday = config?.unlimited ? null : config?.remainingToday ?? 0;
  const sendCap = remainingToday === null ? maxPerSend : Math.min(maxPerSend, remainingToday);

  const visibleContacts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return contacts
      .filter((contact) => !contact.segments.includes("unsubscribed"))
      .filter((contact) => segment === "all" || contact.segments.includes(segment))
      .filter((contact) => !term || contact.email.includes(term) || contact.name?.toLocaleLowerCase("pt-BR").includes(term));
  }, [contacts, query, segment]);

  const toggleContact = (email: string) => {
    setSelectedEmails((current) => {
      const next = new Set(current);
      if (next.has(email)) {
        next.delete(email);
        return next;
      }
      if (next.size >= sendCap) {
        toast.error(
          remainingToday !== null && remainingToday < maxPerSend
            ? `Restam ${remainingToday} envio(s) hoje no limite dos moderadores.`
            : `Selecione no máximo ${maxPerSend} contatos por envio.`,
        );
        return current;
      }
      next.add(email);
      return next;
    });
  };

  const send = async (mode: "test" | "selected") => {
    if (!selectedTemplate) {
      toast.error("Escolha um modelo antes de enviar.");
      return;
    }
    if (mode === "selected") {
      if (selectedEmails.size === 0) {
        toast.error("Selecione pelo menos um contato.");
        return;
      }
      if (!window.confirm(`Enviar "${selectedTemplate.name}" para ${selectedEmails.size} contato(s)?`)) return;
    }

    setSending(mode);
    try {
      const response = await fetch("/api/moderador/emails/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          templateId: selectedTemplate.id,
          recipientEmails: mode === "selected" ? Array.from(selectedEmails) : [],
          segment,
        }),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Não foi possível enviar.");

      const skipped = (data.skippedNotInBase || 0) + (data.skippedUnsubscribed || 0);
      toast.success(
        `${data.sentCount} e-mail(s) enviado(s).${data.failedCount ? ` ${data.failedCount} falharam.` : ""}${
          skipped ? ` ${skipped} pulado(s) por estarem fora da base ou descadastrados.` : ""
        }`,
      );
      if (mode === "selected") setSelectedEmails(new Set());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar.");
    } finally {
      setSending(null);
      void loadOverview();
    }
  };

  const blockedByLimit = !config?.unlimited && (remainingToday ?? 0) <= 0;
  const canSend = Boolean(config?.resendReady && selectedTemplate) && !sending;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">E-mails</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Envie um modelo pronto para contatos da base. Os modelos são criados e editados pelo admin.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void loadOverview();
            void loadContacts();
          }}
          disabled={loadingOverview || loadingContacts}
          className="h-8 gap-1.5 rounded-full text-xs"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", (loadingOverview || loadingContacts) && "animate-spin")} /> Atualizar
        </Button>
      </header>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-[var(--admin-radius)] border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Limite de hoje</p>
          {loadingOverview ? (
            <Loader2 className="mt-2 h-5 w-5 animate-spin text-muted-foreground" />
          ) : config?.unlimited ? (
            <p className="mt-1 text-lg font-bold">Sem limite (admin)</p>
          ) : config?.quotaError ? (
            <p className="mt-1 text-sm text-destructive">Não foi possível conferir o limite agora.</p>
          ) : (
            <>
              <p className="mt-1 text-lg font-bold">
                {config?.usedToday ?? 0} de {config?.dailyLimit ?? 0} usados
              </p>
              <p className="text-xs text-muted-foreground">Somando todos os moderadores. Volta à meia-noite.</p>
            </>
          )}
        </div>
        <div className="rounded-[var(--admin-radius)] border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Selecionados</p>
          <p className="mt-1 text-lg font-bold">
            {selectedEmails.size} de {sendCap}
          </p>
          <p className="text-xs text-muted-foreground">Até {maxPerSend} por envio.</p>
        </div>
        <div className="rounded-[var(--admin-radius)] border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Teste vai para</p>
          <p className="mt-1 truncate text-sm font-semibold">{config?.testEmail || "Seu e-mail"}</p>
          <p className="text-xs text-muted-foreground">O teste conta no limite de hoje.</p>
        </div>
      </div>

      {config && !config.resendReady && (
        <div className="flex gap-2 rounded-[var(--admin-radius)] border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> O envio ainda não está configurado no servidor. Fale com um admin.
        </div>
      )}

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-3 rounded-[var(--admin-radius)] border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Modelo</h2>
            <Badge variant="outline" className="gap-1.5 rounded-full text-xs text-muted-foreground">
              <Lock className="h-3 w-3" /> Somente leitura
            </Badge>
          </div>
          {loadingOverview ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          ) : templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum modelo pronto para envio. Peça a um admin para salvar um modelo.</p>
          ) : (
            <>
              <select
                value={selectedTemplate?.id ?? ""}
                onChange={(event) => setTemplateId(event.target.value)}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                aria-label="Modelo de e-mail"
              >
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
              {selectedTemplate && (
                <div className="space-y-2">
                  <p className="text-sm">
                    <span className="font-semibold">Assunto:</span> {selectedTemplate.subject}
                  </p>
                  <iframe
                    title="Prévia do e-mail"
                    sandbox=""
                    srcDoc={selectedTemplate.html_body}
                    className="h-[420px] w-full rounded-md border bg-white"
                  />
                </div>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" onClick={() => void send("test")} disabled={!canSend || blockedByLimit}>
              {sending === "test" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <TestTube2 className="mr-2 h-4 w-4" />}
              Enviar teste para mim
            </Button>
            <Button onClick={() => void send("selected")} disabled={!canSend || blockedByLimit || selectedEmails.size === 0}>
              {sending === "selected" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Enviar para {selectedEmails.size} contato(s)
            </Button>
          </div>
          {blockedByLimit && !loadingOverview && !config?.quotaError && (
            <p className="text-xs text-destructive">O limite de hoje já foi usado. Ele volta à meia-noite.</p>
          )}
        </div>

        <div className="space-y-3 rounded-[var(--admin-radius)] border bg-card p-4">
          <h2 className="font-semibold">Contatos</h2>
          <div className="flex flex-wrap gap-2">
            {SEGMENTS.map((item) => (
              <FilterPill key={item.value} active={segment === item.value} onClick={() => setSegment(item.value)}>
                {item.label}
              </FilterPill>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nome ou e-mail"
              className="h-9 rounded-full pl-8 text-sm"
              aria-label="Buscar contatos"
            />
          </div>
          {selectedEmails.size > 0 && (
            <button type="button" onClick={() => setSelectedEmails(new Set())} className="text-xs font-semibold text-primary">
              Limpar seleção
            </button>
          )}
          <div className="max-h-[460px] divide-y overflow-y-auto rounded-md border">
            {loadingContacts ? (
              <div className="flex justify-center p-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : visibleContacts.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Nenhum contato com esse filtro.</p>
            ) : (
              visibleContacts.map((contact) => (
                <label key={contact.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent/40">
                  <Checkbox
                    checked={selectedEmails.has(contact.email)}
                    onCheckedChange={() => toggleContact(contact.email)}
                    aria-label={`Selecionar ${contact.email}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{contact.name || contact.email}</span>
                    {contact.name && <span className="block truncate text-xs text-muted-foreground">{contact.email}</span>}
                  </span>
                </label>
              ))
            )}
          </div>
          <p className="text-xs text-muted-foreground">Descadastrados não aparecem e não recebem.</p>
        </div>
      </section>

      <section className="space-y-3 rounded-[var(--admin-radius)] border bg-card p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Mail className="h-4 w-4" /> Meus envios
        </h2>
        {loadingOverview ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : overview?.campaigns.length ? (
          <div className="divide-y rounded-md border">
            {overview.campaigns.map((campaign) => (
              <div key={campaign.id} className="grid gap-1 px-3 py-3 text-sm md:grid-cols-[1fr_150px_120px_130px] md:items-center">
                <div className="min-w-0">
                  <p className="truncate font-medium">{campaign.name}</p>
                  {campaign.last_error && <p className="truncate text-xs text-destructive">{campaign.last_error}</p>}
                </div>
                <Badge variant={campaign.status === "failed" ? "destructive" : "secondary"} className="w-fit">
                  {STATUS_LABELS[campaign.status] || campaign.status}
                </Badge>
                <span className="text-muted-foreground">
                  {campaign.sent_count} de {campaign.total_recipients} enviados
                </span>
                <span className="text-muted-foreground">{formatDate(campaign.sent_at || campaign.created_at)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Você ainda não enviou nenhum e-mail.</p>
        )}
      </section>
    </div>
  );
}
