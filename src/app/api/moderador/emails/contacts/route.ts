import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { requireModeratorApi } from "@/lib/moderator-api";
import { buildContactsResponse, CONTACT_SEGMENTS, loadEmailContacts, type ContactSegment } from "@/lib/email/email-contacts";
import { normalizeEmail } from "@/lib/email/email-delivery";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireModeratorApi();
  if (auth.error) return auth.error;

  const searchParams = request.nextUrl.searchParams;
  const segment = (searchParams.get("segment") || "all") as ContactSegment;
  const query = normalizeEmail(searchParams.get("q"));

  if (!CONTACT_SEGMENTS.includes(segment)) {
    return NextResponse.json({ error: "Filtro inválido." }, { status: 400 });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch (error) {
    console.error("[moderator-emails] Supabase admin client unavailable", error);
    return NextResponse.json({ error: "A central de e-mails não está configurada no servidor." }, { status: 500 });
  }

  const { contactsByEmail, sourceErrors } = await loadEmailContacts(admin);
  const { contacts, counts } = buildContactsResponse(contactsByEmail, segment, query);

  return NextResponse.json({ contacts, counts, sourceErrors });
}
