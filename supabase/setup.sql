-- One-time setup for Chat with PDF on Supabase.
-- Run it once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again.

-- 1. pgvector extension (vector type and the <=> cosine distance operator)
create extension if not exists vector with schema extensions;

-- 2. One table for all uploaded documents. Each row is one chunk; the chunk's
--    document is metadata->>'collectionId' (doc_<uuid>), so documents stay separate.
create table if not exists public.documents (
  id bigserial primary key,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  embedding extensions.vector(3072) not null   -- gemini-embedding-001 vectors
);

-- Fast lookup of one document's chunks (search filter and delete).
create index if not exists documents_metadata_idx
  on public.documents using gin (metadata jsonb_path_ops);
create index if not exists documents_collection_idx
  on public.documents ((metadata->>'collectionId'));

-- 3. Row level security on, with no policies: the public (publishable/anon) key
--    can neither read nor write. The app's server uses the secret key, which
--    bypasses RLS.
alter table public.documents enable row level security;

-- Newer Supabase projects don't grant table access to API roles automatically.
-- Give it to the server's role only (the secret key acts as service_role).
grant select, insert, update, delete on table public.documents to service_role;
grant usage, select on sequence public.documents_id_seq to service_role;

-- 4. Similarity search inside one document. Called by the app as
--    match_documents(query_embedding, match_count, filter).
--    No vector index is needed: the filter narrows the search to one document's
--    chunks (a few hundred rows), so an exact search is fast and exact.
create or replace function public.match_documents (
  query_embedding extensions.vector(3072),
  match_count int default 8,
  filter jsonb default '{}'::jsonb
) returns table (
  id bigint,
  content text,
  metadata jsonb,
  similarity float
)
language plpgsql
stable
set search_path = public, extensions
as $$
#variable_conflict use_column
begin
  return query
  select
    documents.id,
    documents.content,
    documents.metadata,
    1 - (documents.embedding <=> query_embedding) as similarity
  from public.documents
  where documents.metadata @> filter
  order by documents.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- Only the server (secret key) may call the search function.
revoke execute on function public.match_documents(extensions.vector, int, jsonb) from public, anon, authenticated;
grant execute on function public.match_documents(extensions.vector, int, jsonb) to service_role;
