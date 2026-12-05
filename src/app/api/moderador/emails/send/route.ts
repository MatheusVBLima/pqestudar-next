import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { requireModeratorApi } from "@/lib/moderator-api";
import { loadEmailContacts } from "@/lib/email/email-contacts";
import { deliverCampaign, getResendConfig, isEmail, normalizeEmail, type DeliveryRecipient } from "@/lib/email/email-delivery";
import {
  AFFILIATE_PLACEHOLDER,
  getModeratorEmailsUsedToday,
  MODERATOR_CAMPAIGN_ORIGIN,
  MODERATOR_DAILY_EMAIL_LIMIT,
  MODERATOR_LIMIT_BLOCKED_STATUS,
  MODERATOR_MAX_RECIPIENTS_PER_SEND,
} from "@/lib/email/moderator-email-quota";

export const runtime = "nodejs";

/**
 * Envio pelo painel do moderador. Diferenças em relação à rota do admin:
 * - o conteúdo vem sempre de um modelo salvo (templateId), lido no servidor;
 *   o navegador não manda assunto nem HTML;
 * - os destinatários precisam estar na base de contatos e não descadastrados;
 * - o teste vai só para o e-mail de quem está logado;
 * - moderadores dividem um teto diário (ver moderator-email-quota.ts).
 */
type ModeratorSendBody = {
  mode?: "test" | "selected";
  templateId?: string;
  recipientEmails?: string[];
  segment?: string;
};

function limitMessage(remaining: number) {
  if (remaining <= 0) {
    return `O limite diário de ${MODERATOR_DAILY_EMAIL_LIMIT} e-mails dos moderadores já foi usado hoje. Ele volta à meia-noite.`;
  }
  return `O limite diário de ${MODERATOR_DAILY_EMAIL_LIMIT} e-mails dos moderadores permite só mais ${remaining} hoje. Selecione menos contatos.`;
}

export async function POST(request: NextRequest) {
  const auth = await requireModeratorApi();
  if (auth.error) return auth.error;
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const resend = getResendConfig();
  if (!resend.apiKey || !resend.fromEmail) {
    return NextResponse.json({ error: "O envio de e-mails ainda não está configurado no servidor." }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as ModeratorSendBody;
  const mode = body.mode === "selected" ? "selected" : "test";
  const templateId = body.templateId?.trim();

  if (!templateId) {
    return NextResponse.json({ error: "Escolha um modelo antes de enviar." }, { status: 400 });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch (error) {
    console.error("[moderator-emails] Supabase admin client unavailable", error);
    return NextResponse.json({ error: "A central de e-mails não está configurada no servidor." }, { status: 500 });
  }

  const { data: template, error: templateError } = await admin
    .from("email_templates")
    .select("id, name, category, subject, preheader, html_body, text_body")
    .eq("id", templateId)
    .eq("is_active", true)
    .maybeSingle();

  if (templateError || !template) {
    return NextResponse.json({ error: "Modelo não encontrado." }, { status: 404 });
  }

  if (template.html_body.includes(AFFILIATE_PLACEHOLDER)) {
    return NextResponse.json(
      { error: "Este modelo ainda tem o link de afiliado pendente. Peça a um admin para ajustar o modelo." },
      { status: 400 },
    );
  }

  let recipients: DeliveryRecipient[] = [];
  let skippedNotInBase = 0;
  let skippedUnsubscribed = 0;

  if (mode === "test") {
    const ownEmail = normalizeEmail(user.email);
    if (!isEmail(ownEmail)) {
      return NextResponse.json({ error: "Sua conta não tem um e-mail válido para receber o teste." }, { status: 400 });
    }
    recipients = [{ email: ownEmail, name: "Teste", userId: user.id, source: "test" }];
  } else {
    const requested = Array.from(
      new Set((body.recipientEmails || []).map((email) => normalizeEmail(email)).filter(isEmail)),
    );

    if (requested.length === 0) {
      return NextResponse.json({ error: "Selecione pelo menos um contato." }, { status: 400 });
    }

    if (requested.length > MODERATOR_MAX_RECIPIENTS_PER_SEND) {
      return NextResponse.json(
        { error: `Envie para no máximo ${MODERATOR_MAX_RECIPIENTS_PER_SEND} contatos por vez.` },
        { status: 400 },
      );
    }

    const { contactsByEmail } = await loadEmailContacts(admin);
    const { data: unsubscribes } = await admin.from("email_unsubscribes").select("email").in("email", requested);
    const blocked = new Set((unsubscribes || []).map((row) => normalizeEmail(row.email)));

    for (const email of requested) {
      const contact = contactsByEmail.get(email);
      if (!contact) {
        skippedNotInBase += 1;
        continue;
      }
      if (blocked.has(email) || contact.segments.includes("unsubscribed")) {
        skippedUnsubscribed += 1;
        continue;
      }
      recipients.push({ email, name: contact.name, userId: contact.userId, source: contact.source });
    }

    if (recipients.length === 0) {
      return NextResponse.json(
        { error: "Nenhum dos contatos selecionados pode receber: fora da base ou descadastrados." },
        { status: 400 },
      );
    }
  }

  const countsTowardLimit = !auth.isAdmin;

  if (countsTowardLimit) {
    const quota = await getModeratorEmailsUsedToday(admin);
    if (quota.used === null) {
      return NextResponse.json(
        { error: "Não foi possível conferir o limite diário agora. Tente de novo em instantes." },
        { status: 503 },
      );
    }
    const remaining = MODERATOR_DAILY_EMAIL_LIMIT - quota.used;
    if (recipients.length > remaining) {
      return NextResponse.json({ error: limitMessage(remaining), remainingToday: Math.max(0, remaining) }, { status: 429 });
    }
  }

  const { data: campaignRow, error: campaignError } = await admin
    .from("email_campaigns")
    .insert({
      name: template.name,
      campaign_type: template.category || "newsletter",
      status: mode === "test" ? "test_sent" : "sending",
      subject: template.subject,
      preheader: template.preheader || null,
      html_body: template.html_body,
      text_body: template.text_body || null,
      audience_filter: {
        ...(countsTowardLimit ? { origin: MODERATOR_CAMPAIGN_ORIGIN } : { origin: "moderator_panel_admin" }),
        mode,
        templateId: template.id,
        segment: typeof body.segment === "string" ? body.segment : null,
        selectedCount: recipients.length,
      },
      total_recipients: recipients.length,
      created_by: user.id,
      sent_by: user.id,
    })
    .select("id")
    .single();

  if (campaignError || !campaignRow?.id) {
    console.error("[moderator-emails] Failed to create campaign", campaignError);
    return NextResponse.json({ error: "Não foi possível registrar o envio." }, { status: 500 });
  }

  // Segunda conferência depois de registrar: se dois moderadores enviarem ao
  // mesmo tempo, o teto continua valendo. A campanha que estourar é cancelada.
  if (countsTowardLimit) {
    const quotaAfter = await getModeratorEmailsUsedToday(admin);
    if (quotaAfter.used === null || quotaAfter.used > MODERATOR_DAILY_EMAIL_LIMIT) {
      await admin
        .from("email_campaigns")
        .update({ status: MODERATOR_LIMIT_BLOCKED_STATUS, updated_at: new Date().toISOString() })
        .eq("id", campaignRow.id);
      const remaining = quotaAfter.used === null ? 0 : MODERATOR_DAILY_EMAIL_LIMIT - (quotaAfter.used - recipients.length);
      return NextResponse.json({ error: limitMessage(remaining), remainingToday: Math.max(0, remaining) }, { status: 429 });
    }
  }

  const { sentCount, failedCount, lastError } = await deliverCampaign({
    admin,
    campaignId: campaignRow.id,
    mode,
    recipients,
    subject: template.subject,
    htmlBody: template.html_body,
    preheader: template.preheader,
    textBody: template.text_body,
    apiKey: resend.apiKey,
    fromEmail: resend.fromEmail,
    replyTo: resend.replyTo,
  });

  return NextResponse.json({
    campaignId: campaignRow.id,
    sentCount,
    failedCount,
    skippedNotInBase,
    skippedUnsubscribed,
    lastError,
  });
}
