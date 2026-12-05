import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeEmail } from "@/lib/email/email-delivery";

/**
 * Base de contatos da Central de E-mails: junta usuários do Auth, newsletter,
 * compras e tokens premium. Usada pelas rotas do admin e do moderador.
 */

export type ContactSegment = "all" | "registered" | "standard" | "premium" | "newsletter" | "unsubscribed";
export type ContactSource = "registered" | "newsletter" | "purchase" | "premium" | "mixed";

export type EmailContact = {
  id: string;
  email: string;
  name: string | null;
  userId: string | null;
  source: ContactSource;
  segments: Array<"registered" | "standard" | "premium" | "newsletter" | "unsubscribed">;
  createdAt: string | null;
};

export const CONTACT_SEGMENTS: ContactSegment[] = ["all", "registered", "standard", "premium", "newsletter", "unsubscribed"];

function isActivePremium(subscription: { status?: string | null; ends_at?: string | null }) {
  if (subscription.status !== "active") return false;
  if (!subscription.ends_at) return true;
  return new Date(subscription.ends_at).getTime() > Date.now();
}

export function matchesSegment(contact: EmailContact, segment: ContactSegment) {
  if (segment === "all") return true;
  return contact.segments.includes(segment);
}

function mergeSource(current: ContactSource, next: ContactSource): ContactSource {
  if (current === next) return current;
  return "mixed";
}

function upsertContact(
  contactsByEmail: Map<string, EmailContact>,
  payload: {
    email: string | null | undefined;
    idPrefix: string;
    source: ContactSource;
    segments?: EmailContact["segments"];
    name?: string | null;
    userId?: string | null;
    createdAt?: string | null;
    unsubscribedEmails: Set<string>;
  },
) {
  const email = normalizeEmail(payload.email);
  if (!email) return;

  const existing = contactsByEmail.get(email);
  const segments = [...(payload.segments || [])];
  if (payload.unsubscribedEmails.has(email) && !segments.includes("unsubscribed")) {
    segments.push("unsubscribed");
  }

  if (existing) {
    existing.source = mergeSource(existing.source, payload.source);
    if (payload.name && !existing.name) existing.name = payload.name;
    if (payload.userId && !existing.userId) existing.userId = payload.userId;
    if (payload.createdAt && (!existing.createdAt || payload.createdAt > existing.createdAt)) {
      existing.createdAt = payload.createdAt;
    }
    for (const segment of segments) {
      if (!existing.segments.includes(segment)) existing.segments.push(segment);
    }
    return;
  }

  contactsByEmail.set(email, {
    id: `${payload.idPrefix}:${email}`,
    email,
    name: payload.name || null,
    userId: payload.userId || null,
    source: payload.source,
    segments,
    createdAt: payload.createdAt || null,
  });
}

/** Carrega a base inteira, indexada pelo e-mail normalizado. */
export async function loadEmailContacts(admin: SupabaseClient) {
  const sourceErrors: string[] = [];

  const [
    { data: newsletterRows, error: newsletterError },
    { data: subscriptionRows, error: subscriptionError },
    { data: unsubscribeRows, error: unsubscribeError },
    { data: purchaseRows, error: purchaseError },
    { data: redeemTokenRows, error: redeemTokenError },
  ] = await Promise.all([
    admin
      .from("newsletter_subscribers")
      .select("email, created_at, source, unsubscribed_at")
      .order("created_at", { ascending: false })
      .limit(2000),
    admin
      .from("subscriptions")
      .select("user_id, status, ends_at, plan_tier, updated_at")
      .order("updated_at", { ascending: false })
      .limit(5000),
    admin.from("email_unsubscribes").select("email, created_at").limit(5000),
    admin
      .from("product_purchases")
      .select("customer_email, customer_name, user_id, status, created_at, updated_at")
      .not("customer_email", "is", null)
      .order("updated_at", { ascending: false })
      .limit(5000),
    admin
      .from("redeem_tokens")
      .select("buyer_email, plan_tier, status, created_at, used_by_user_id")
      .not("buyer_email", "is", null)
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);

  if (newsletterError) {
    console.error("[emails] Failed to load newsletter contacts", newsletterError);
    sourceErrors.push("Newsletter: não foi possível ler newsletter_subscribers.");
  }

  if (subscriptionError) {
    console.error("[emails] Failed to load subscriptions", subscriptionError);
    sourceErrors.push("Assinaturas: não foi possível ler subscriptions.");
  }

  if (unsubscribeError) {
    console.error("[emails] Failed to load unsubscribes", unsubscribeError);
    sourceErrors.push("Descadastros: não foi possível ler email_unsubscribes. Rode a migration da Central de E-mails.");
  }

  if (purchaseError) {
    console.error("[emails] Failed to load product purchases", purchaseError);
    sourceErrors.push("Compras: não foi possível ler product_purchases.");
  }

  if (redeemTokenError) {
    console.error("[emails] Failed to load redeem tokens", redeemTokenError);
    sourceErrors.push("Tokens premium: não foi possível ler redeem_tokens.");
  }

  const premiumUserIds = new Set(
    (subscriptionRows || [])
      .filter(isActivePremium)
      .map((row) => row.user_id)
      .filter(Boolean),
  );

  const unsubscribedEmails = new Set((unsubscribeRows || []).map((row) => normalizeEmail(row.email)).filter(Boolean));
  const contactsByEmail = new Map<string, EmailContact>();

  const usersResponse = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });

  if (usersResponse.error) {
    console.error("[emails] Failed to load auth users", usersResponse.error);
    sourceErrors.push("Usuários cadastrados: não foi possível listar usuários do Auth.");
  }

  for (const user of usersResponse.data?.users || []) {
    const email = normalizeEmail(user.email);
    if (!email) continue;

    const isPremium = premiumUserIds.has(user.id);
    const segments: EmailContact["segments"] = ["registered", isPremium ? "premium" : "standard"];
    if (unsubscribedEmails.has(email)) segments.push("unsubscribed");

    upsertContact(contactsByEmail, {
      idPrefix: `user:${user.id}`,
      email,
      name:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : typeof user.user_metadata?.name === "string"
            ? user.user_metadata.name
            : null,
      userId: user.id,
      source: "registered",
      segments,
      createdAt: user.created_at ?? null,
      unsubscribedEmails,
    });
  }

  for (const row of newsletterRows || []) {
    const email = normalizeEmail(row.email);
    upsertContact(contactsByEmail, {
      idPrefix: "newsletter",
      email: row.email,
      source: "newsletter",
      segments: ["newsletter", ...(row.unsubscribed_at || unsubscribedEmails.has(email) ? ["unsubscribed" as const] : [])],
      createdAt: row.created_at ?? null,
      unsubscribedEmails,
    });
  }

  for (const row of purchaseRows || []) {
    upsertContact(contactsByEmail, {
      idPrefix: "purchase",
      email: row.customer_email,
      name: row.customer_name,
      userId: row.user_id,
      source: "purchase",
      segments: [],
      createdAt: row.updated_at ?? row.created_at ?? null,
      unsubscribedEmails,
    });
  }

  for (const row of redeemTokenRows || []) {
    upsertContact(contactsByEmail, {
      idPrefix: "redeem",
      email: row.buyer_email,
      userId: row.used_by_user_id,
      source: "premium",
      segments: row.status === "used" || row.status === "active" ? ["premium"] : [],
      createdAt: row.created_at ?? null,
      unsubscribedEmails,
    });
  }

  return { contactsByEmail, sourceErrors };
}

/** Filtra, ordena e conta a base do jeito que a tela de contatos espera. */
export function buildContactsResponse(
  contactsByEmail: Map<string, EmailContact>,
  segment: ContactSegment,
  query: string,
) {
  const all = Array.from(contactsByEmail.values());

  const contacts = all
    .filter((contact) => matchesSegment(contact, segment))
    .filter((contact) => !query || contact.email.includes(query) || contact.name?.toLowerCase().includes(query))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
    .slice(0, 500);

  const counts = all.reduce(
    (acc, contact) => {
      acc.all += 1;
      contact.segments.forEach((item) => {
        acc[item] += 1;
      });
      return acc;
    },
    {
      all: 0,
      registered: 0,
      standard: 0,
      premium: 0,
      newsletter: 0,
      unsubscribed: 0,
    },
  );

  return { contacts, counts };
}
