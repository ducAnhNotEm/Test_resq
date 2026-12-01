import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness, type Harness } from './harness.ts';
import { chunkPages } from '../src/rag/chunker.ts';
import { cosineSimilarity, keywordScore, SqliteVectorStore } from '../src/rag/vectorStore.ts';
import { GeminiLlmService } from '../src/rag/llmService.ts';
import { RagService } from '../src/rag/ragService.ts';

let h: Harness;
before(async () => { h = await startHarness(); });
after(() => h.close());

test('R1. chunkPages cắt theo separator ưu tiên, giữ overlap và parentContent', () => {
  const longText = [
    'Bước 1: Khi đèn báo lỗi động cơ (Check Engine) sáng nhấp nháy, tài xế cần giảm tốc độ và tấp vào lề đường an toàn.',
    'Bước 2: Tắt máy và kiểm tra nắp bình xăng xem có bị lỏng hay không vì nắp bình xăng hở thường gây mã lỗi P0455.',
    'Bước 3: Nếu xe rung giật mạnh kèm mã lỗi P0300 (bỏ máy nhiều xi-lanh), không nên tiếp tục chạy tốc độ cao để tránh hỏng bộ xúc tác khí xả.',
  ].join('\n\n');

  const chunks = chunkPages([{ pageNumber: 5, text: longText }], {
    chunkSize: 220,
    chunkOverlap: 40,
    parentMaxSize: 600,
  });

  assert.ok(chunks.length >= 2);
  assert.equal(chunks[0].pageNumber, 5);
  assert.ok(chunks[0].parentContent.length >= chunks[0].content.length);
});

test('R2. cosineSimilarity và keywordScore tính toán chính xác cho tiếng Việt & mã lỗi', () => {
  assert.equal(Math.round(cosineSimilarity([1, 0, 0], [1, 0, 0]) * 1000), 1000);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], [1]), 0);

  const kwHit = keywordScore('Xe báo mã lỗi P0300 rung giật', 'Hướng dẫn xử lý mã lỗi P0300 khi động cơ rung giật');
  const kwMiss = keywordScore('Xe báo mã lỗi P0300', 'Cách bơm lốp dự phòng tiêu chuẩn 2.3 bar');
  assert.ok(kwHit > 0.5);
  assert.equal(kwMiss, 0);
});

test('R3. SqliteVectorStore Hybrid Search kết hợp Vector + Keyword và chống trùng theo fileHash', () => {
  const vs = new SqliteVectorStore(h.store);
  const chunks = chunkPages([
    {
      pageNumber: 12,
      text: 'Quy trình câu bình ắc quy 12V: Nối cực dương (+) màu đỏ trước, sau đó nối cực âm (-) vào khung kim loại không sơn của xe.',
    },
    {
      pageNumber: 18,
      text: 'Kiểm tra hệ thống phanh ABS và cảm biến tốc độ bánh xe khi đèn ABS sáng liên tục.',
    },
  ]);

  vs.upsertDocument({
    filename: 'cam-nang-cuu-ho.pdf',
    title: 'Cẩm nang cứu hộ',
    fileHash: 'hash-v1',
    pageCount: 20,
    chunks,
    embeddings: [
      [0.95, 0.05, 0],
      [0.05, 0.95, 0],
    ],
  });

  assert.equal(vs.hasMatchingHash('cam-nang-cuu-ho.pdf', 'hash-v1'), true);
  assert.equal(vs.hasMatchingHash('cam-nang-cuu-ho.pdf', 'hash-v2'), false);

  const hits = vs.hybridSearch({
    query: 'Cách câu bình ắc quy 12V',
    queryEmbedding: [0.92, 0.08, 0],
    topK: 2,
  });

  assert.ok(hits.length >= 1);
  assert.equal(hits[0].pageNumber, 12);
  assert.ok(hits[0].content.includes('ắc quy 12V'));
});

test('R4. GeminiLlmService + RagService.ask truyền đúng ngữ cảnh PDF và xe vào Gemini API', async () => {
  let capturedBody: Record<string, unknown> | null = null;
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes(':embedContent')) {
      return new Response(JSON.stringify({ embedding: { values: [0.95, 0.05, 0] } }), { status: 200 });
    }
    if (u.includes(':generateContent')) {
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Bạn hãy nối cực dương (+) màu đỏ trước theo Cẩm nang cứu hộ trang 12.' }],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  const llm = new GeminiLlmService({ apiKey: 'test-gemini-key', fetcher: mockFetch });
  const rag = new RagService({ store: h.store, llm });

  const ans = await rag.ask({
    question: 'Cách câu bình ắc quy?',
    vehicle: { name: 'Toyota Vios', plate: '30A-123.45' },
  });

  assert.equal(ans.mode, 'gemini_rag');
  assert.ok(ans.reply.includes('nối cực dương'));
  assert.ok(ans.sources.length >= 1);
  assert.ok(capturedBody !== null);
  const bodyStr = JSON.stringify(capturedBody);
  assert.ok(bodyStr.includes('Toyota Vios'));
  assert.ok(bodyStr.includes('Cẩm nang cứu hộ'));
});

test('R5. API /api/qbin/knowledge, /api/qbin/chat và phân quyền /api/admin/qbin/reindex', async () => {
  assert.equal((await h.call('GET', '/api/qbin/knowledge')).status, 401);
  assert.equal((await h.call('POST', '/api/qbin/chat', undefined, { message: 'xin chào' })).status, 401);

  const customer = await h.login('khachhang@resq.vn');
  const kRes = await h.call('GET', '/api/qbin/knowledge', customer);
  assert.equal(kRes.status, 200);
  assert.equal(kRes.body.success, true);
  assert.ok(Array.isArray(kRes.body.documents));
  assert.ok(kRes.body.totalChunks >= 2);

  // Không có GEMINI_API_KEY trong harness -> trả keyword_rag từ tài liệu đã index ở R3
  const chatRes = await h.call('POST', '/api/qbin/chat', customer, { message: 'câu bình ắc quy 12V' });
  assert.equal(chatRes.status, 200);
  assert.equal(chatRes.body.mode, 'keyword_rag');
  assert.ok(chatRes.body.reply.includes('ắc quy 12V'));

  // Khách không được gọi reindex admin
  const reindexForbidden = await h.call('POST', '/api/admin/qbin/reindex', customer);
  assert.equal(reindexForbidden.status, 403);
});
