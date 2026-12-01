import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness, type Harness } from './harness.ts';
import { extractImageFromRSS, parseRssXml } from '../src/rssParser.ts';
import { NewsService } from '../src/newsService.ts';

let h: Harness;
before(async () => { h = await startHarness(); });
after(() => h.close());

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Xe - VnExpress RSS</title>
    <item>
      <title>Xe điện mới ra mắt &amp; công nghệ pin LFP</title>
      <description><![CDATA[<a href="https://vnexpress.net/bai-1.html"><img src="https://cdn.example.com/desc-1.jpg"></a><br/>Tóm tắt ngắn bài viết số 1.]]></description>
      <pubDate>Mon, 30 Nov 2026 23:23:49 +0700</pubDate>
      <link>https://vnexpress.net/bai-1.html</link>
      <guid>guid-1</guid>
      <enclosure type="image/jpeg" length="1200" url="https://cdn.example.com/enc-1.jpg"/>
    </item>
    <item>
      <title>Kinh nghiệm lái xe đường đèo</title>
      <description><![CDATA[Nội dung bài 2 <img src="/relative-img.jpg" /> và mô tả chi tiết.]]></description>
      <pubDate>Mon, 30 Nov 2026 10:00:00 +0700</pubDate>
      <link>https://vnexpress.net/bai-2.html</link>
      <guid>guid-2</guid>
    </item>
    <item>
      <title>Bài viết không có ảnh</title>
      <description><![CDATA[Chỉ có văn bản thuần túy.]]></description>
      <pubDate>Sun, 29 Nov 2026 08:00:00 +0700</pubDate>
      <link>https://vnexpress.net/bai-3.html</link>
      <guid>guid-3</guid>
    </item>
  </channel>
</rss>`;

test('N1. extractImageFromRSS ưu tiên đúng thứ tự media:content → media:thumbnail → enclosure → content:encoded → description', () => {
  assert.equal(
    extractImageFromRSS({
      'media:content': [{ $: { url: 'https://cdn.example.com/mc.jpg', medium: 'image' } }],
      'media:thumbnail': [{ $: { url: 'https://cdn.example.com/mt.jpg' } }],
      enclosure: { url: 'https://cdn.example.com/enc.jpg', type: 'image/jpeg' },
      'content:encoded': '<img src="https://cdn.example.com/ce.jpg" />',
      description: '<img src="https://cdn.example.com/desc.jpg" />',
    }, 'https://vnexpress.net/a.html'),
    'https://cdn.example.com/mc.jpg',
  );

  assert.equal(
    extractImageFromRSS({
      'media:thumbnail': [{ $: { url: 'https://cdn.example.com/mt.jpg' } }],
      enclosure: { url: 'https://cdn.example.com/enc.jpg', type: 'image/jpeg' },
    }, 'https://vnexpress.net/a.html'),
    'https://cdn.example.com/mt.jpg',
  );

  assert.equal(
    extractImageFromRSS({
      'content:encoded': '<p>Text</p><img src="/img/rel.png" />',
      description: '<img src="https://cdn.example.com/desc.jpg" />',
    }, 'https://vnexpress.net/a.html'),
    'https://vnexpress.net/img/rel.png',
  );

  assert.equal(
    extractImageFromRSS({
      description: '<img src="javascript:alert(1)" /><img src="https://cdn.example.com/ok.jpg" />',
    }, 'https://vnexpress.net/a.html'),
    'https://cdn.example.com/ok.jpg',
  );
});

test('N2. parseRssXml + NewsService.saveArticles chống trùng theo guid/link và cập nhật metadata', async () => {
  const svc = new NewsService({ store: h.store });
  const parsed = await parseRssXml(SAMPLE_RSS, {
    id: 'vnexpress-oto',
    name: 'VnExpress',
    url: 'https://vnexpress.net/rss/oto-xe-may.rss',
    category: 'automotive',
  });
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].title, 'Xe điện mới ra mắt & công nghệ pin LFP');
  assert.equal(parsed[0].imageUrl, 'https://cdn.example.com/enc-1.jpg');
  assert.equal(parsed[1].imageUrl, 'https://vnexpress.net/relative-img.jpg');
  assert.equal(parsed[2].imageUrl, '');

  const first = svc.saveArticles(parsed);
  assert.deepEqual(first, { inserted: 3, updated: 0 });

  // Lưu lại y nguyên → không tạo trùng, không cập nhật
  const second = svc.saveArticles(parsed);
  assert.deepEqual(second, { inserted: 0, updated: 0 });

  // Cập nhật tiêu đề cùng guid → update đúng 1 bản ghi, tổng vẫn 3
  const modified = [{ ...parsed[0], title: 'Xe điện mới ra mắt (Cập nhật)' }];
  const third = svc.saveArticles(modified);
  assert.deepEqual(third, { inserted: 0, updated: 1 });
  assert.equal(svc.listArticles({ page: 1, limit: 10 }).pagination.total, 3);
});

test('N3. syncSource hỗ trợ ETag/304 Not Modified và cô lập lỗi giữa các nguồn', async () => {
  let calls = 0;
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const u = String(url);
    if (u.includes('broken')) {
      return new Response('Internal Error', { status: 500, statusText: 'Err' });
    }
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (headers['If-None-Match'] === '"v1"') {
      return new Response(null, { status: 304 });
    }
    return new Response(SAMPLE_RSS, {
      status: 200,
      headers: { ETag: '"v1"', 'Last-Modified': 'Mon, 30 Nov 2026 23:30:00 GMT' },
    });
  }) as typeof fetch;

  const svc = new NewsService({
    store: h.store,
    sources: [
      { id: 'vnexpress-oto', name: 'VnExpress', url: 'https://vnexpress.net/rss/oto-xe-may.rss', category: 'automotive' },
      { id: 'broken-src', name: 'Broken', url: 'https://broken.example.com/rss', category: 'automotive' },
    ],
    fetcher: mockFetch,
  });

  const reports1 = await svc.syncAllSources();
  const otoReport = reports1.find(r => r.sourceId === 'vnexpress-oto');
  const brokenReport = reports1.find(r => r.sourceId === 'broken-src');
  assert.ok(otoReport);
  assert.equal(otoReport.error, null);
  assert.ok(brokenReport);
  assert.ok(brokenReport.error !== null, 'nguồn lỗi ghi nhận lỗi nhưng không làm sập syncAllSources');

  const r2 = await svc.syncSource('vnexpress-oto');
  assert.equal(r2.notModified, true);
  assert.ok(calls >= 2);
});

test('N4. REST API /api/news, /api/news/:id, /api/news/sources, /api/news/status, và phân quyền sync', async () => {
  const listRes = await h.call('GET', '/api/news?page=1&limit=2');
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.success, true);
  assert.equal(listRes.body.data.length, 2);
  assert.equal(listRes.body.pagination.page, 1);
  assert.equal(listRes.body.pagination.limit, 2);
  assert.ok(listRes.body.pagination.total >= 3);

  const firstId = listRes.body.data[0].id;
  const detailRes = await h.call('GET', `/api/news/${firstId}`);
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.body.data.id, firstId);

  const notFoundRes = await h.call('GET', '/api/news/khong-ton-tai-999');
  assert.equal(notFoundRes.status, 404);

  const sourcesRes = await h.call('GET', '/api/news/sources');
  assert.equal(sourcesRes.status, 200);
  assert.ok(Array.isArray(sourcesRes.body.data));

  const statusRes = await h.call('GET', '/api/news/status');
  assert.equal(statusRes.status, 200);
  assert.ok(typeof statusRes.body.data.totalArticles === 'number');

  // Khách không được gọi endpoint đồng bộ thủ công
  const customer = await h.login('khachhang@resq.vn');
  const syncForbidden = await h.call('POST', '/api/admin/news/sync', customer);
  assert.equal(syncForbidden.status, 403);
});

test('N5. API /api/news lọc đúng theo category automotive, popular và entertainment', async () => {
  const svc = new NewsService({ store: h.store });
  svc.saveArticles([
    {
      title: 'Tin xem nhiều mẫu',
      summary: 'Tóm tắt tin xem nhiều',
      link: 'https://vnexpress.net/popular-1.html',
      guid: 'pop-guid-1',
      imageUrl: 'https://cdn.example.com/pop-1.jpg',
      sourceId: 'vnexpress-popular',
      sourceName: 'VnExpress',
      category: 'popular',
      publishedAt: Date.now(),
      fetchedAt: Date.now(),
    },
    {
      title: 'Tin giải trí mẫu',
      summary: 'Tóm tắt tin giải trí',
      link: 'https://vnexpress.net/ent-1.html',
      guid: 'ent-guid-1',
      imageUrl: 'https://cdn.example.com/ent-1.jpg',
      sourceId: 'vnexpress-entertainment',
      sourceName: 'VnExpress',
      category: 'entertainment',
      publishedAt: Date.now(),
      fetchedAt: Date.now(),
    },
  ]);

  const popRes = await h.call('GET', '/api/news?category=popular&page=1&limit=10');
  assert.equal(popRes.status, 200);
  assert.ok(popRes.body.data.length >= 1);
  assert.ok(popRes.body.data.every((a: { category: string }) => a.category === 'popular'));

  const entRes = await h.call('GET', '/api/news?category=entertainment&page=1&limit=10');
  assert.equal(entRes.status, 200);
  assert.ok(entRes.body.data.length >= 1);
  assert.ok(entRes.body.data.every((a: { category: string }) => a.category === 'entertainment'));

  const autoRes = await h.call('GET', '/api/news?category=automotive&page=1&limit=10');
  assert.equal(autoRes.status, 200);
  assert.ok(autoRes.body.data.every((a: { category: string }) => a.category === 'automotive'));
});
