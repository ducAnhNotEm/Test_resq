// ragService.ts: Điều phối toàn bộ pipeline RAG (Đọc PDF -> Chunking -> Vector Store -> Hybrid Search -> Gemini LLM).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { Store } from '../db.ts';
import { extractPdfFromBuffer, type PdfPageText } from './pdfExtractor.ts';
import { chunkPages } from './chunker.ts';
import { SqliteVectorStore, type RagDocumentSummary } from './vectorStore.ts';
import { GeminiLlmService, type ChatTurn, type VehicleContext } from './llmService.ts';

export interface RagSourceRef {
  title: string;
  filename: string;
  pageNumber: number;
  score: number;
}

export interface RagAskResult {
  reply: string;
  sources: RagSourceRef[];
  mode: 'gemini_rag' | 'keyword_rag';
}

export interface IngestReport {
  filename: string;
  status: 'indexed' | 'skipped_unchanged' | 'empty_pdf' | 'error';
  chunks: number;
  error?: string;
}

export class RagService {
  readonly vectorStore: SqliteVectorStore;
  readonly llm: GeminiLlmService;

  constructor(opts: { store: Store; llm?: GeminiLlmService; apiKey?: string; chatModel?: string }) {
    this.vectorStore = new SqliteVectorStore(opts.store);
    this.llm = opts.llm ?? new GeminiLlmService({ apiKey: opts.apiKey, chatModel: opts.chatModel });
  }

  /** Đảm bảo thư mục manuals tồn tại và có file hướng dẫn cho đồ án. */
  ensureManualsDir(dirPath: string): void {
    if (!existsSync(dirPath)) {
      mkdirSync(dirPath, { recursive: true });
    }
    const readmePath = join(dirPath, 'README.txt');
    if (!existsSync(readmePath)) {
      writeFileSync(
        readmePath,
        'Đặt các file tài liệu kỹ thuật sửa xe định dạng .pdf vào thư mục này.\nKhi server khởi động (hoặc admin gọi /api/admin/qbin/reindex), hệ thống sẽ tự động trích xuất văn bản, chia chunk và tạo vector embedding cho Q-Bin RAG.\n',
        'utf8',
      );
    }
  }

  /** Tách nội dung file Markdown/Text có marker <!-- PAGE N --> thành từng trang. */
  private parseTextPages(raw: string): PdfPageText[] {
    const markerRe = /<!--\s*PAGE\s+(\d+)\s*-->/gi;
    const matches = Array.from(raw.matchAll(markerRe));
    if (matches.length === 0) {
      const cleaned = raw.trim();
      return cleaned ? [{ pageNumber: 1, text: cleaned }] : [];
    }

    const pages: PdfPageText[] = [];
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const pageNumber = Number(m[1]) || i + 1;
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? raw.length) : raw.length;
      const text = raw.slice(start, end).trim();
      if (text) pages.push({ pageNumber, text });
    }
    return pages;
  }

  /** Nạp 1 file tài liệu (.pdf, .md, .txt) từ Buffer vào SQLite Vector Store. */
  async ingestBuffer(filename: string, buffer: Buffer, title?: string): Promise<IngestReport> {
    const safeName = basename(filename);
    const ext = extname(safeName).toLowerCase();
    const fileHash = createHash('sha256').update(buffer).digest('hex');

    if (this.vectorStore.hasMatchingHash(safeName, fileHash)) {
      return { filename: safeName, status: 'skipped_unchanged', chunks: 0 };
    }

    try {
      let pages: PdfPageText[] = [];
      let pageCount = 0;

      if (ext === '.pdf') {
        const extracted = await extractPdfFromBuffer(buffer);
        pages = extracted.pages;
        pageCount = extracted.totalPages;
      } else {
        pages = this.parseTextPages(buffer.toString('utf8'));
        pageCount = pages.length ? Math.max(...pages.map(p => p.pageNumber)) : 0;
      }

      if (pages.length === 0) {
        return { filename: safeName, status: 'empty_pdf', chunks: 0 };
      }

      const chunks = chunkPages(pages);
      const embeddings = await this.llm.embedChunks(chunks.map(c => c.content));
      const docTitle = title?.trim() || safeName.replace(/\.(pdf|md|txt)$/i, '').replace(/[-_]+/g, ' ');

      this.vectorStore.upsertDocument({
        filename: safeName,
        title: docTitle,
        fileHash,
        pageCount,
        chunks,
        embeddings,
      });

      return { filename: safeName, status: 'indexed', chunks: chunks.length };
    } catch (err) {
      return {
        filename: safeName,
        status: 'error',
        chunks: 0,
        error: (err as Error)?.message || 'Lỗi xử lý tài liệu',
      };
    }
  }

  /** Nạp 1 file PDF từ Buffer vào SQLite Vector Store (giữ tương thích). */
  async ingestPdfBuffer(filename: string, buffer: Buffer, title?: string): Promise<IngestReport> {
    return this.ingestBuffer(filename, buffer, title);
  }

  /** Quét và nạp toàn bộ file .pdf, .md, .txt (trừ README.txt) trong thư mục manuals. */
  async ingestDirectory(dirPath: string): Promise<IngestReport[]> {
    this.ensureManualsDir(dirPath);
    const entries = await readdir(dirPath, { withFileTypes: true });
    const supported = new Set(['.pdf', '.md', '.txt']);
    const files = entries.filter(
      e => e.isFile() && e.name.toLowerCase() !== 'readme.txt' && supported.has(extname(e.name).toLowerCase()),
    );

    const reports: IngestReport[] = [];
    for (const file of files) {
      const buf = await readFile(join(dirPath, file.name));
      reports.push(await this.ingestBuffer(file.name, buf));
    }
    return reports;
  }

  /** Trả lời câu hỏi người dùng theo quy trình RAG: Embed câu hỏi -> Hybrid Search -> Gemini LLM. */
  async ask(params: {
    question: string;
    vehicle?: VehicleContext | null;
    history?: ChatTurn[];
  }): Promise<RagAskResult> {
    let queryEmbedding: number[] | null = null;
    if (this.llm.enabled) {
      try {
        queryEmbedding = await this.llm.embedText(params.question);
      } catch {
        queryEmbedding = null;
      }
    }

    const contexts = this.vectorStore.hybridSearch({
      query: params.question,
      queryEmbedding,
      topK: 4,
    });

    const sources: RagSourceRef[] = contexts.map(c => ({
      title: c.title,
      filename: c.filename,
      pageNumber: c.pageNumber,
      score: Number(c.score.toFixed(3)),
    }));

    if (this.llm.enabled) {
      const reply = await this.llm.generateAnswer({
        question: params.question,
        contexts,
        vehicle: params.vehicle,
        history: params.history,
      });
      return { reply, sources, mode: 'gemini_rag' };
    }

    // Chế độ dự phòng khi chưa có GEMINI_API_KEY nhưng đã có tài liệu PDF trong DB
    if (contexts.length > 0) {
      const best = contexts[0];
      const snippet = best.parentContent.slice(0, 420).trim();
      return {
        reply: `Theo tài liệu "${best.title}" (trang ${best.pageNumber}):\n\n${snippet}${best.parentContent.length > 420 ? '…' : ''}\n\n(Hệ thống đang chạy ở chế độ tra cứu tài liệu nội bộ vì chưa cấu hình GEMINI_API_KEY.)`,
        sources,
        mode: 'keyword_rag',
      };
    }

    throw new Error('Chưa cấu hình GEMINI_API_KEY và chưa có tài liệu khớp');
  }

  getKnowledgeSummary(): {
    geminiEnabled: boolean;
    totalChunks: number;
    documents: RagDocumentSummary[];
  } {
    return {
      geminiEnabled: this.llm.enabled,
      totalChunks: this.vectorStore.totalChunks(),
      documents: this.vectorStore.listDocuments(),
    };
  }
}
