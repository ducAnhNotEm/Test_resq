// llmService.ts: Giao tiếp với Google Gemini API (Embedding + Chat Generation) bằng fetch thuần.
import type { RetrievedChunk } from './vectorStore.ts';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_CHAT_MODEL = 'gemini-3.5-flash-lite';
const CHAT_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];
const EMBEDDING_MODELS = ['gemini-embedding-001', 'text-embedding-004'];
const TIMEOUT_MS = 20_000;

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface VehicleContext {
  name?: string;
  brand?: string;
  model?: string;
  year?: number | null;
  plate?: string;
}

/** Loại bỏ ký tự Markdown và LaTeX thừa để hiển thị sạch trên <Text> thuần của mobile. */
export function cleanPlainText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/\\(?:text|mathrm|textbf|textit)\{([^{}]*)\}/g, '$1')
    .replace(/\\leq?/g, '<=')
    .replace(/\\geq?/g, '>=')
    .replace(/\\approx/g, '~')
    .replace(/\\times/g, 'x')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export class GeminiLlmService {
  private readonly apiKey: string;
  private readonly chatModel: string;
  private readonly fetcher: typeof fetch;

  constructor(opts: { apiKey?: string; chatModel?: string; fetcher?: typeof fetch } = {}) {
    this.apiKey = (opts.apiKey ?? '').trim();
    this.chatModel = (opts.chatModel ?? DEFAULT_CHAT_MODEL).trim();
    this.fetcher = opts.fetcher ?? fetch;
  }

  get enabled(): boolean {
    return this.apiKey.length > 0;
  }

  /** Tạo vector embedding cho một đoạn văn bản bằng Gemini Embedding API. */
  async embedText(text: string): Promise<number[]> {
    if (!this.enabled || !text.trim()) return [];

    for (const model of EMBEDDING_MODELS) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
      try {
        const url = `${GEMINI_API_BASE}/models/${model}:embedContent?key=${encodeURIComponent(this.apiKey)}`;
        const res = await this.fetcher(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            model: `models/${model}`,
            content: { parts: [{ text }] },
          }),
        });
        clearTimeout(timer);
        if (res.status === 404) continue;
        if (!res.ok) {
          throw new Error(`Gemini Embed HTTP ${res.status}`);
        }
        const json = (await res.json()) as { embedding?: { values?: number[] } };
        if (Array.isArray(json.embedding?.values)) {
          return json.embedding.values;
        }
      } catch (err) {
        clearTimeout(timer);
        if (model === EMBEDDING_MODELS[EMBEDDING_MODELS.length - 1]) {
          throw err;
        }
      }
    }
    return [];
  }

  /** Tạo vector embeddings cho danh sách chunks bằng batchEmbedContents (tối ưu quota RPM). */
  async embedChunks(texts: string[]): Promise<number[][]> {
    if (!this.enabled || texts.length === 0) {
      return texts.map(() => []);
    }

    const out: number[][] = [];
    const BATCH_SIZE = 25;
    const model = EMBEDDING_MODELS[0];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const slice = texts.slice(i, i + BATCH_SIZE);
      let batchVectors: number[][] | null = null;
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
      try {
        const url = `${GEMINI_API_BASE}/models/${model}:batchEmbedContents?key=${encodeURIComponent(this.apiKey)}`;
        const res = await this.fetcher(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            requests: slice.map(t => ({
              model: `models/${model}`,
              content: { parts: [{ text: t }] },
            })),
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
          if (Array.isArray(json.embeddings) && json.embeddings.length === slice.length) {
            batchVectors = json.embeddings.map(e => (Array.isArray(e.values) ? e.values : []));
          }
        }
      } catch {
        clearTimeout(timer);
      }

      if (batchVectors) {
        out.push(...batchVectors);
      } else {
        for (const t of slice) {
          try {
            out.push(await this.embedText(t));
          } catch {
            out.push([]);
          }
        }
      }
    }
    return out;
  }

  /** Sinh câu trả lời kỹ thuật sửa xe dựa trên câu hỏi, ngữ cảnh xe và tài liệu RAG từ PDF. */
  async generateAnswer(params: {
    question: string;
    contexts: RetrievedChunk[];
    vehicle?: VehicleContext | null;
    history?: ChatTurn[];
  }): Promise<string> {
    if (!this.enabled) {
      throw new Error('Chưa cấu hình GEMINI_API_KEY');
    }

    const vehicleLine = params.vehicle
      ? `Xe hiện tại của người dùng: ${[
          params.vehicle.name,
          params.vehicle.brand,
          params.vehicle.model,
          params.vehicle.year ? `đời ${params.vehicle.year}` : '',
          params.vehicle.plate ? `biển số ${params.vehicle.plate}` : '',
        ]
          .filter(Boolean)
          .join(' · ')}.`
      : 'Người dùng chưa chọn thông tin xe cụ thể.';

    const contextBlock =
      params.contexts.length > 0
        ? params.contexts
            .map(
              (c, idx) =>
                `[Tài liệu ${idx + 1}: ${c.title} - Trang ${c.pageNumber}]\n${c.parentContent}`,
            )
            .join('\n\n---\n\n')
        : 'Không có đoạn tài liệu PDF nào khớp trực tiếp trong cơ sở tri thức.';

    const systemInstruction = [
      'Bạn là Q-Bin, trợ lý kỹ thuật ô tô và cứu hộ giao thông của ứng dụng ResQ.',
      'Nguyên tắc trả lời:',
      '1. Đi thẳng vào trọng tâm vấn đề, ngắn gọn, rõ ràng, không lặp lại dài dòng câu hỏi của người dùng.',
      '2. Nếu người dùng đang gặp sự cố nguy hiểm khi xe chạy trên đường, ưu tiên nhắc an toàn (tấp lề, bật đèn khẩn cấp, tắt máy) trong 1–2 câu đầu. Nếu là câu hỏi phân tích/chẩn đoán kỹ thuật tại gara, vào thẳng phần phân tích và lồng ghép an toàn thao tác.',
      '3. Dựa vào [Tài liệu kỹ thuật tham khảo] để chẩn đoán và hướng dẫn từng bước chính xác. Không nhắc các nhãn nội bộ như "Tài liệu 1", "Tài liệu 3".',
      '4. Nếu tài liệu không có thông số đặc thù của đời xe (lực siết, dung tích dầu riêng...), nói rõ và khuyên mở ReFix hoặc gọi SOS trên ResQ.',
      '5. ĐỊNH DẠNG BẮT BUỘC (VĂN BẢN THUẦN): Tuyệt đối KHÔNG dùng Markdown (không **, *, ###, ---, `) và KHÔNG dùng LaTeX (không $, \\text{...}). Chỉ dùng chữ thường/chữ hoa, đánh số 1. 2. 3. cho mục lớn, dùng dấu • cho gạch đầu dòng, và viết đơn vị bình thường (ví dụ: 1,20 MPa, < 0,1 MPa, 20–25 cm³).',
      vehicleLine,
    ].join('\n');

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const h of (params.history ?? []).slice(-6)) {
      if (h.text.trim()) {
        contents.push({ role: h.role, parts: [{ text: h.text.trim() }] });
      }
    }

    contents.push({
      role: 'user',
      parts: [
        {
          text: `[Tài liệu kỹ thuật tham khảo]\n${contextBlock}\n\n[Câu hỏi của tài xế]\n${params.question}`,
        },
      ],
    });

    const candidateModels = Array.from(new Set([this.chatModel, ...CHAT_FALLBACK_MODELS]));
    let lastError: Error | null = null;

    for (const model of candidateModels) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
      try {
        const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
        const res = await this.fetcher(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 1800,
            },
          }),
        });
        clearTimeout(timer);

        const json = (await res.json().catch(() => null)) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          error?: { message?: string };
        } | null;

        if ((res.status === 404 || res.status === 429) && model !== candidateModels[candidateModels.length - 1]) {
          lastError = new Error(json?.error?.message || `Gemini Chat HTTP ${res.status}`);
          continue;
        }
        if (!res.ok) {
          throw new Error(json?.error?.message || `Gemini Chat HTTP ${res.status}`);
        }

        const reply = json?.candidates?.[0]?.content?.parts
          ?.map(p => p.text ?? '')
          .join('')
          .trim();

        if (!reply) {
          throw new Error('Gemini không trả về nội dung');
        }
        return cleanPlainText(reply);
      } catch (err) {
        clearTimeout(timer);
        lastError = err as Error;
        if (model === candidateModels[candidateModels.length - 1]) {
          throw lastError;
        }
      }
    }
    throw lastError ?? new Error('Gemini không phản hồi');
  }
}
