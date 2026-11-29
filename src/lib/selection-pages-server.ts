import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerSupabaseClientWithAuth } from '@/lib/supabase-server';
// The migration's RPCs are isolated here until the project's generated DB types are refreshed.
export async function selectionClient(): Promise<SupabaseClient> { return await createServerSupabaseClientWithAuth() as unknown as SupabaseClient; }
export async function selectionAdmin() {
  const client = await selectionClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  const { data, error: roleError } = await client.functions.invoke<{ isAdmin?: boolean }>('check-admin');
  return !roleError && data?.isAdmin ? client : null;
}
