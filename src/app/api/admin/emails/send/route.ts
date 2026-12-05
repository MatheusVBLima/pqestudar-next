import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { requireAdminApi } from "@/lib/admin-api";
import { deliverCampaign, isEmail, normalizeEmail } from "@/lib/email/email-delivery";

export const runtime = "nodejs";

const MAX_SELECTED_RECIPIENTS = 25;

type SendEmailBody = {
  mode?: "test" | "selected";
  testEmail?: string;
  recipients?: Array<{
    email?: string;
    name?: string | null;
    userId?: string | null;
    source?: string;
  }>;
  campaign?: {
    name?: string;
    campaignType?: string;
    subject?: string;
    preheader?: string;
    htmlBody?: string;
    textBody?: string;
    audienceFilter?: Record<string, unknown>;
  };
};

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const resendApiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  const replyTo = process.env.RESEND_REPLY_TO;

  if (!resendApiKey || !fromEmail) {
    return NextResponse.json(
      { error: "Configure RESEND_API_KEY e RESEND_FROM_EMAIL no ambiente antes de enviar." },
      { status: 500 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as SendEmailBody;
  const mode = body.mode || "test";
  const campaign = body.campaign || {};
  const subject = campaign.subject?.trim();
  const htmlBody = campaign.htmlBody?.trim();

  if (!subject || !htmlBody) {
    return NextResponse.json({ error: "Assunto e conteúdo HTML são obrigatórios." }, { status: 400 });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;

  try {
    admin = createSupabaseAdminClient();
  } catch (error) {
    console.error("[emails] Supabase admin client unavailable", error);
    return NextResponse.json(
      {
        error:
          "A Central de E-mails precisa da variável SUPABASE_SERVICE_ROLE_KEY no ambiente para registrar os envios.",
      },
      { status: 500 },
    );
  }

  const recipients =
    mode === "test"
      ? [{ email: normalizeEmail(body.testEmail), name: "Teste", userId: null, source: "test" }]
      : (body.recipients || []).map((recipient) => ({
          email: normalizeEmail(recipient.email),
          name: recipient.name || null,
          userId: recipient.userId || null,
          source: recipient.source || "selected",
        }));

  const validRecipients = recipients.filter((recipient) => isEmail(recipient.email));

  if (validRecipients.length === 0) {
    return NextResponse.json({ error: "Nenhum destinatário válido." }, { status: 400 });
  }

  if (mode === "selected" && validRecipients.length > MAX_SELECTED_RECIPIENTS) {
    return NextResponse.json(
      { error: `Limite inicial de ${MAX_SELECTED_RECIPIENTS} destinatários por envio.` },
      { status: 400 },
    );
  }

  const { data: unsubscribes } = await admin
    .from("email_unsubscribes")
    .select("email")
    .in(
      "email",
      validRecipients.map((recipient) => recipient.email),
    );

  const blocked = new Set((unsubscribes || []).map((row) => normalizeEmail(row.email)));
  const allowedRecipients =
    mode === "test" ? validRecipients : validRecipients.filter((recipient) => !blocked.has(recipient.email));

  if (allowedRecipients.length === 0) {
    return NextResponse.json({ error: "Todos os destinatários selecionados estão descadastrados." }, { status: 400 });
  }

  const { data: campaignRow, error: campaignError } = await admin
    .from("email_campaigns")
    .insert({
      name: campaign.name?.trim() || subject,
      campaign_type: campaign.campaignType || "newsletter",
      status: mode === "test" ? "test_sent" : "sending",
      subject,
      preheader: campaign.preheader || null,
      html_body: htmlBody,
      text_body: campaign.textBody || null,
      audience_filter: campaign.audienceFilter || {},
      total_recipients: allowedRecipients.length,
      created_by: auth.user?.id,
      sent_by: auth.user?.id,
    })
    .select("id")
    .single();

  if (campaignError || !campaignRow?.id) {
    console.error("[emails] Failed to create campaign", campaignError);
    return NextResponse.json({ error: "Não foi possível criar a campanha." }, { status: 500 });
  }

  const { sentCount, failedCount, lastError } = await deliverCampaign({
    admin,
    campaignId: campaignRow.id,
    mode,
    recipients: allowedRecipients,
    subject,
    htmlBody,
    preheader: campaign.preheader,
    textBody: campaign.textBody,
    apiKey: resendApiKey,
    fromEmail,
    replyTo,
  });

  return NextResponse.json({
    campaignId: campaignRow.id,
    sentCount,
    failedCount,
    skippedUnsubscribed: validRecipients.length - allowedRecipients.length,
    lastError,
  });
}
