// vectorStore.ts: Lưu trữ Vector trên SQLite và Hybrid Search (Vector Cosine + Keyword Matching theo mô hình Dify).
import { createHash } from 'node:crypto';
import type { Store } from '../db.ts';
import type { TextChunk } from './chunker.ts';

export interface RagDocumentSummary {
  id: string;
  filename: string;
  title: string;
  pageCount: number;
  chunkCount: number;
  updatedAt: string;
}

export interface RetrievedChunk {
  chunkId: string;
  docId: string;
  filename: string;
  title: string;
  pageNumber: number;
  content: string;
  parentContent: string;
  score: number;
}

/** Chuẩn hóa chuỗi tiếng Việt để so khớp từ khóa không phân biệt dấu và hoa/thường. */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'la', 'gi', 'nhu', 'the', 'nao', 'tai', 'sao', 'khi', 'bi', 'co', 'va', 'hoac',
  'cua', 'cho', 'voi', 'trong', 'ngoai', 'tren', 'duoi', 'toi', 'minh', 'xe', 'oto',
  'em', 'anh', 'chi', 'ban', 'lam', 'cach', 'duoc', 'khong', 'phai', 'can', 'de',
]);

/** Tính điểm khớp từ khóa (ưu tiên mã lỗi kỹ thuật và từ khóa chuyên ngành). */
export function keywordScore(query: string, content: string): number {
  const qNorm = normalizeForSearch(query);
  const cNorm = normalizeForSearch(content);
  if (!qNorm || !cNorm) return 0;

  const tokens = Array.from(
    new Set(qNorm.split(' ').filter(t => t.length >= 2 && !STOP_WORDS.has(t))),
  );
  if (tokens.length === 0) return 0;

  let hits = 0;
  for (const tok of tokens) {
    if (cNorm.includes(tok)) {
      // Từ khóa dạng mã lỗi (p0300, abs, ecu...) được trọng số cao hơn
      hits += /[0-9]/.test(tok) || tok.length >= 5 ? 1.3 : 1;
    }
  }
  return Math.min(1, hits / tokens.length);
}

/** Tính Cosine Similarity giữa 2 vector số thực. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export class SqliteVectorStore {
  private readonly store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  /** Kiểm tra tài liệu đã được index với đúng SHA-256 hash hiện tại chưa. */
  hasMatchingHash(filename: string, fileHash: string): boolean {
    const row = this.store.db
      .prepare('SELECT file_hash FROM rag_documents WHERE filename = ? LIMIT 1')
      .get(filename) as { file_hash: string } | undefined;
    return row?.file_hash === fileHash;
  }

  /** Lưu hoặc thay thế toàn bộ chunks & embeddings của một tài liệu PDF. */
  upsertDocument(params: {
    filename: string;
    title: string;
    fileHash: string;
    pageCount: number;
    chunks: TextChunk[];
    embeddings: number[][];
  }): string {
    const now = this.store.now();
    const docId = createHash('sha256').update(params.filename).digest('hex').slice(0, 24);

    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      this.store.db.prepare('DELETE FROM rag_chunks WHERE doc_id = ?').run(docId);
      this.store.db
        .prepare(`
          INSERT INTO rag_documents (id, filename, title, file_hash, page_count, chunk_count, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(filename) DO UPDATE SET
            title = excluded.title,
            file_hash = excluded.file_hash,
            page_count = excluded.page_count,
            chunk_count = excluded.chunk_count,
            updated_at = excluded.updated_at
        `)
        .run(
          docId,
          params.filename,
          params.title,
          params.fileHash,
          params.pageCount,
          params.chunks.length,
          now,
          now,
        );

      const insertChunk = this.store.db.prepare(`
        INSERT INTO rag_chunks (id, doc_id, chunk_index, page_number, content, parent_content, embedding_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < params.chunks.length; i++) {
        const c = params.chunks[i];
        const emb = params.embeddings[i] ?? [];
        insertChunk.run(
          `${docId}-${c.chunkIndex}`,
          docId,
          c.chunkIndex,
          c.pageNumber,
          c.content,
          c.parentContent,
          JSON.stringify(emb),
          now,
        );
      }

      this.store.db.exec('COMMIT');
      return docId;
    } catch (e) {
      this.store.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Truy xuất Top-K đoạn tài liệu bằng Hybrid Search (Vector Cosine + Keyword Score). */
  hybridSearch(params: {
    query: string;
    queryEmbedding?: number[] | null;
    topK?: number;
    minScore?: number;
  }): RetrievedChunk[] {
    const topK = Math.max(1, params.topK ?? 4);
    const minScore = params.minScore ?? 0.12;
    const qEmb = params.queryEmbedding && params.queryEmbedding.length > 0 ? params.queryEmbedding : null;

    const rows = this.store.db
      .prepare(`
        SELECT c.id AS chunk_id, c.doc_id, d.filename, d.title, c.page_number, c.content, c.parent_content, c.embedding_json
        FROM rag_chunks c
        JOIN rag_documents d ON d.id = c.doc_id
      `)
      .all() as Array<{
        chunk_id: string;
        doc_id: string;
        filename: string;
        title: string;
        page_number: number;
        content: string;
        parent_content: string;
        embedding_json: string;
      }>;

    const scored: RetrievedChunk[] = [];
    for (const r of rows) {
      const kw = keywordScore(params.query, r.content);
      let vec = 0;
      let hasVec = false;

      if (qEmb) {
        try {
          const emb = JSON.parse(r.embedding_json) as number[];
          if (Array.isArray(emb) && emb.length === qEmb.length && emb.length > 0) {
            vec = Math.max(0, cosineSimilarity(qEmb, emb));
            hasVec = true;
          }
        } catch {
          hasVec = false;
        }
      }

      const score = hasVec ? 0.75 * vec + 0.25 * kw : kw;
      if (score >= minScore) {
        scored.push({
          chunkId: r.chunk_id,
          docId: r.doc_id,
          filename: r.filename,
          title: r.title,
          pageNumber: r.page_number,
          content: r.content,
          parentContent: r.parent_content,
          score,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }

  listDocuments(): RagDocumentSummary[] {
    const rows = this.store.db
      .prepare('SELECT id, filename, title, page_count, chunk_count, updated_at FROM rag_documents ORDER BY updated_at DESC')
      .all() as Array<{
        id: string;
        filename: string;
        title: string;
        page_count: number;
        chunk_count: number;
        updated_at: number;
      }>;
    return rows.map(r => ({
      id: r.id,
      filename: r.filename,
      title: r.title,
      pageCount: r.page_count,
      chunkCount: r.chunk_count,
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  totalChunks(): number {
    const row = this.store.db.prepare('SELECT COUNT(*) AS cnt FROM rag_chunks').get() as { cnt: number };
    return row?.cnt ?? 0;
  }
}
