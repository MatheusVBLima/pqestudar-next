import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Envio pela Central de E-mails, usado pelas rotas do admin e do moderador.
 * Cada rota faz a própria checagem de cargo antes de chamar estas funções.
 */

export type DeliveryRecipient = {
  email: string;
  name: string | null;
  userId: string | null;
  source: string;
};

type ResendEmailResponse = {
  id?: string;
  name?: string;
  message?: string;
};

export function normalizeEmail(email?: string | null) {
  return email?.trim().toLowerCase() || "";
}

export function isEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function buildHtmlWithFooter(html: string, preheader?: string | null) {
  const safePreheader = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(preheader)}</div>`
    : "";

  return `${safePreheader}
${html}
<div style="max-width:640px;margin:24px auto 0;padding-top:16px;border-top:1px solid #e5e7eb;font-family:Arial,sans-serif;color:#6b7280;font-size:12px;line-height:1.5">
  <p>Você recebeu este e-mail porque se cadastrou ou possui conta no PqEstudar.</p>
  <p>Se não quiser receber comunicações de marketing, responda este e-mail solicitando descadastro. O link automático de descadastro entra na próxima etapa.</p>
</div>`;
}

export function getResendConfig() {
  return {
    apiKey: process.env.RESEND_API_KEY || null,
    fromEmail: process.env.RESEND_FROM_EMAIL || null,
    replyTo: process.env.RESEND_REPLY_TO || null,
  };
}

async function sendWithResend({
  apiKey,
  from,
  replyTo,
  to,
  subject,
  html,
  text,
}: {
  apiKey: string;
  from: string;
  replyTo?: string | null;
  to: string;
  subject: string;
  html: string;
  text?: string | null;
}) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject,
      html,
      text: text || undefined,
      reply_to: replyTo || undefined,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as ResendEmailResponse;
  return { response, data };
}

/**
 * Envia a campanha já criada em email_campaigns para cada destinatário, um por
 * vez, registrando cada um em email_campaign_recipients e fechando a campanha.
 */
export async function deliverCampaign({
  admin,
  campaignId,
  mode,
  recipients,
  subject,
  htmlBody,
  preheader,
  textBody,
  apiKey,
  fromEmail,
  replyTo,
}: {
  admin: SupabaseClient;
  campaignId: string;
  mode: "test" | "selected";
  recipients: DeliveryRecipient[];
  subject: string;
  htmlBody: string;
  preheader?: string | null;
  textBody?: string | null;
  apiKey: string;
  fromEmail: string;
  replyTo?: string | null;
}) {
  let sentCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;

  for (const recipient of recipients) {
    const { data: recipientRow } = await admin
      .from("email_campaign_recipients")
      .insert({
        campaign_id: campaignId,
        email: recipient.email,
        name: recipient.name,
        user_id: recipient.userId,
        contact_source: recipient.source,
        recipient_type: mode,
        status: "pending",
      })
      .select("id")
      .single();

    const result = await sendWithResend({
      apiKey,
      from: fromEmail,
      replyTo,
      to: recipient.email,
      subject,
      html: buildHtmlWithFooter(htmlBody, preheader),
      text: textBody,
    });

    if (result.response.ok && result.data.id) {
      sentCount += 1;
      await admin
        .from("email_campaign_recipients")
        .update({
          status: "sent",
          resend_email_id: result.data.id,
          sent_at: new Date().toISOString(),
        })
        .eq("id", recipientRow?.id);
    } else {
      failedCount += 1;
      lastError = result.data.message || result.data.name || `Erro ${result.response.status}`;
      await admin
        .from("email_campaign_recipients")
        .update({
          status: "failed",
          error: lastError,
        })
        .eq("id", recipientRow?.id);
    }
  }

  await admin
    .from("email_campaigns")
    .update({
      status: failedCount > 0 && sentCount === 0 ? "failed" : mode === "test" ? "test_sent" : "sent",
      sent_count: sentCount,
      failed_count: failedCount,
      last_error: lastError,
      sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", campaignId);

  return { sentCount, failedCount, lastError };
}
