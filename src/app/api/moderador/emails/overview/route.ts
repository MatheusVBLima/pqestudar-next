import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { requireModeratorApi } from "@/lib/moderator-api";
import { getResendConfig } from "@/lib/email/email-delivery";
import {
  AFFILIATE_PLACEHOLDER,
  getModeratorEmailsUsedToday,
  MODERATOR_DAILY_EMAIL_LIMIT,
  MODERATOR_MAX_RECIPIENTS_PER_SEND,
} from "@/lib/email/moderator-email-quota";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireModeratorApi();
  if (auth.error) return auth.error;
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch (error) {
    console.error("[moderator-emails] Supabase admin client unavailable", error);
    return NextResponse.json({ error: "A central de e-mails não está configurada no servidor." }, { status: 500 });
  }

  const resend = getResendConfig();

  const [{ data: templates, error: templatesError }, { data: campaigns, error: campaignsError }, quota] = await Promise.all([
    admin
      .from("email_templates")
      .select("id, name, description, category, subject, preheader, html_body, created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("email_campaigns")
      .select("id, name, status, subject, total_recipients, sent_count, failed_count, last_error, created_at, sent_at")
      .eq("created_by", user.id)
      .order("created_at", { ascending: false })
      .limit(30),
    auth.isAdmin ? Promise.resolve({ used: null, error: null }) : getModeratorEmailsUsedToday(admin),
  ]);

  if (templatesError) console.error("[moderator-emails] Failed to load templates", templatesError);
  if (campaignsError) console.error("[moderator-emails] Failed to load campaigns", campaignsError);

  // Modelos com link de afiliado pendente precisam ser editados antes do envio,
  // e editar modelos é só do admin.
  const sendableTemplates = (templates || []).filter((template) => !template.html_body?.includes(AFFILIATE_PLACEHOLDER));

  const remainingToday =
    auth.isAdmin || quota.used === null ? null : Math.max(0, MODERATOR_DAILY_EMAIL_LIMIT - quota.used);

  return NextResponse.json({
    config: {
      resendReady: Boolean(resend.apiKey && resend.fromEmail),
      maxRecipientsPerSend: MODERATOR_MAX_RECIPIENTS_PER_SEND,
      testEmail: user.email || null,
      unlimited: auth.isAdmin,
      dailyLimit: auth.isAdmin ? null : MODERATOR_DAILY_EMAIL_LIMIT,
      usedToday: quota.used,
      remainingToday,
      quotaError: Boolean(quota.error),
    },
    templates: sendableTemplates,
    campaigns: campaigns || [],
  });
}
