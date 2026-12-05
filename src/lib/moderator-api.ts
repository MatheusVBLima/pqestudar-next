import "server-only";
import { NextResponse } from "next/server";
import { createServerSupabaseClientWithAuth, getServerSession } from "@/lib/supabase-server";

/**
 * Checagem de cargo para as rotas /api/moderador/*. Aceita moderador e também
 * admin/developer (que já entram no painel do moderador pelo layout).
 * `isAdmin` diz se quem chamou é admin ou developer, para as rotas aplicarem
 * limites só a moderadores.
 */
export async function requireModeratorApi() {
  const { user } = await getServerSession();

  if (!user) {
    return {
      user: null,
      isAdmin: false,
      error: NextResponse.json({ error: "Não autenticado." }, { status: 401 }),
    };
  }

  const supabase = await createServerSupabaseClientWithAuth();
  const [moderatorCheck, adminCheck, developerCheck] = await Promise.all([
    supabase.rpc("has_role", { _user_id: user.id, _role: "moderator" }),
    supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: user.id, _role: "developer" }),
  ]);

  if (moderatorCheck.error && adminCheck.error && developerCheck.error) {
    console.error("[moderator-api] Failed to check roles", {
      moderator: moderatorCheck.error,
      admin: adminCheck.error,
      developer: developerCheck.error,
    });
  }

  const isAdmin = adminCheck.data === true || developerCheck.data === true;

  if (moderatorCheck.data !== true && !isAdmin) {
    return {
      user: null,
      isAdmin: false,
      error: NextResponse.json({ error: "Acesso negado." }, { status: 403 }),
    };
  }

  return { user, isAdmin, error: null };
}
