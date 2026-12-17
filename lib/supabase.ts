import { createClient, SupabaseClient } from "@supabase/supabase-js";

/** Table and search function created by supabase/setup.sql. */
export const DOCUMENTS_TABLE = "documents";
export const MATCH_FUNCTION = "match_documents";

let client: SupabaseClient | null = null;

/**
 * Server-side Supabase client. It uses the secret (service role) key, which
 * bypasses row level security, so only import this from API routes and lib code,
 * never from client components.
 */
export function getSupabase(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
    }
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** Remove every chunk stored for one uploaded document. */
export async function deleteCollection(collectionId: string): Promise<void> {
  const { error } = await getSupabase()
    .from(DOCUMENTS_TABLE)
    .delete()
    .eq("metadata->>collectionId", collectionId);
  if (error) throw new Error(`Could not delete document chunks: ${error.message}`);
}
