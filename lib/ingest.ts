import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { TextLoader } from "langchain/document_loaders/fs/text";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { SupabaseVectorStore } from "@langchain/community/vectorstores/supabase";
import { TaskType } from "@google/generative-ai";
import path from "path";
import { DOCUMENTS_TABLE, MATCH_FUNCTION, deleteCollection, getSupabase } from "./supabase";

const EMBEDDING_DIM = 3072;

/**
 * Embedding model: Google `gemini-embedding-001` (3072-dim).
 * Same vendor as Gemini (one API key), generous free tier, and supports
 * asymmetric task types (RETRIEVAL_DOCUMENT vs RETRIEVAL_QUERY) which
 * measurably improves recall over symmetric models like OpenAI's.
 */
function buildEmbeddings(taskType: TaskType) {
  return new GoogleGenerativeAIEmbeddings({
    apiKey: process.env.GEMINI_API_KEY!,
    model: "gemini-embedding-001",
    taskType,
  });
}

export interface IngestResult {
  chunkCount: number;
}

/**
 * Ingest a single document into Supabase (pgvector), tagged with its own collectionId.
 * Pipeline: load → split (500/100) → embed → insert.
 */
export async function ingestDocument(
  filePath: string,
  collectionId: string
): Promise<IngestResult> {
  const ext = path.extname(filePath).toLowerCase();

  let docs;
  if (ext === ".pdf") {
    docs = await new PDFLoader(filePath).load();
  } else if (ext === ".txt") {
    docs = await new TextLoader(filePath).load();
    docs = docs.map((d) => ({
      ...d,
      metadata: { ...d.metadata, loc: { pageNumber: 1 } },
    }));
  } else {
    throw new Error(`Unsupported file type: ${ext}. Only .pdf and .txt allowed.`);
  }

  if (!docs.length) throw new Error("Document is empty or could not be parsed.");

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500,
    chunkOverlap: 100,
    separators: ["\n\n", "\n", ". ", " ", ""],
  });
  const chunks = await splitter.splitDocuments(docs);

  const enriched = chunks.map((c, i) => ({
    ...c,
    metadata: {
      ...c.metadata,
      collectionId,
      pageNumber: (c.metadata as any)?.loc?.pageNumber ?? 1,
      chunkIndex: i,
    },
  }));

  // Embed explicitly and check every vector: when Gemini rejects a batch (for example
  // on the free-tier rate limit) the embeddings library returns empty vectors instead
  // of throwing, which would otherwise surface later as an unclear database error.
  const embeddings = buildEmbeddings(TaskType.RETRIEVAL_DOCUMENT);
  const vectors = await embeddings.embedDocuments(enriched.map((d) => d.pageContent));
  if (vectors.length !== enriched.length || vectors.some((v) => v.length !== EMBEDDING_DIM)) {
    throw new Error(
      "Embedding failed for part of the document (the Gemini API may be rate-limited). Please wait a minute and try again."
    );
  }

  const store = new SupabaseVectorStore(embeddings, {
    client: getSupabase(),
    tableName: DOCUMENTS_TABLE,
    queryName: MATCH_FUNCTION,
    upsertBatchSize: 50, // ~50 × 3072-dim vectors per request keeps request bodies small
  });
  try {
    await store.addVectors(vectors, enriched);
  } catch (err) {
    // Don't leave a half-stored document behind.
    await deleteCollection(collectionId).catch(() => {});
    throw err;
  }

  return { chunkCount: enriched.length };
}
