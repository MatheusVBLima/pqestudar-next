import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { requireAdminApi } from "@/lib/admin-api";
import { buildContactsResponse, CONTACT_SEGMENTS, loadEmailContacts, type ContactSegment } from "@/lib/email/email-contacts";
import { normalizeEmail } from "@/lib/email/email-delivery";

export const runtime = "nodejs";

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error) return String(error.message);
  return "Erro desconhecido.";
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi();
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
    return NextResponse.json(
      {
        error:
          "A Central de E-mails precisa da variável SUPABASE_SERVICE_ROLE_KEY no ambiente para listar contatos com segurança.",
        details: getErrorMessage(error),
      },
      { status: 500 },
    );
  }

  const { contactsByEmail, sourceErrors } = await loadEmailContacts(admin);
  const { contacts, counts } = buildContactsResponse(contactsByEmail, segment, query);

  return NextResponse.json({ contacts, counts, sourceErrors });
}
