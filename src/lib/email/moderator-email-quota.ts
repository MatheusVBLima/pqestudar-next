import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Teto diário de e-mails enviados pelo painel do moderador.
 *
 * - O teto é um só para todos os moderadores juntos (não é por pessoa).
 * - Conta todo e-mail que sai pelo painel do moderador, testes incluídos,
 *   porque todos saem do mesmo endereço remetente.
 * - Admins e developers não entram no teto, nem quando usam o painel do moderador.
 * - O dia vira à meia-noite de Fortaleza (UTC-3, sem horário de verão).
 */
export const MODERATOR_DAILY_EMAIL_LIMIT = 30;
export const MODERATOR_MAX_RECIPIENTS_PER_SEND = 25;
export const MODERATOR_CAMPAIGN_ORIGIN = "moderator_panel";
export const MODERATOR_LIMIT_BLOCKED_STATUS = "limit_blocked";
/** Modelos com este marcador precisam ser editados antes do envio (só admin edita). */
export const AFFILIATE_PLACEHOLDER = "[LINK-DE-AFILIADO]";

const QUOTA_TIME_ZONE = "America/Fortaleza";
const QUOTA_UTC_OFFSET = "-03:00";

export function getModeratorQuotaDayStart(now = new Date()) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: QUOTA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  return new Date(`${day}T00:00:00${QUOTA_UTC_OFFSET}`).toISOString();
}

/** Quantos e-mails o painel do moderador já usou hoje, somando todos os moderadores. */
export async function getModeratorEmailsUsedToday(admin: SupabaseClient) {
  const { data, error } = await admin
    .from("email_campaigns")
    .select("total_recipients")
    .eq("audience_filter->>origin", MODERATOR_CAMPAIGN_ORIGIN)
    .neq("status", MODERATOR_LIMIT_BLOCKED_STATUS)
    .gte("created_at", getModeratorQuotaDayStart());

  if (error) {
    console.error("[emails] Failed to count moderator emails today", error);
    return { used: null, error };
  }

  const used = (data || []).reduce((total, row) => total + (Number(row.total_recipients) || 0), 0);
  return { used, error: null };
}
