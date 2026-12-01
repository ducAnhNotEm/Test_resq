// newsService.ts: Quản lý nguồn RSS, đồng bộ tin tức tự động, chống trùng lặp và truy vấn cho API.
import { createHash } from 'node:crypto';
import type { Store } from './db.ts';
import { parseRssXml, type NormalizedArticle, type RssSourceConfig } from './rssParser.ts';

export const DEFAULT_RSS_INTERVAL_MS = 30 * 60_000; // 30 phút
const FETCH_TIMEOUT_MS = 12_000;
const MAX_RETRIES = 2;

/** Danh sách nguồn RSS cấu hình tập trung — dễ dàng mở rộng thêm nhiều nguồn sau này. */
export const DEFAULT_RSS_SOURCES: RssSourceConfig[] = [
  {
    id: 'vnexpress-oto',
    name: 'VnExpress',
    url: 'https://vnexpress.net/rss/oto-xe-may.rss',
    category: 'automotive',
  },
  {
    id: 'vnexpress-popular',
    name: 'VnExpress',
    url: 'https://vnexpress.net/rss/tin-xem-nhieu.rss',
    category: 'popular',
  },
  {
    id: 'vnexpress-entertainment',
    name: 'VnExpress',
    url: 'https://vnexpress.net/rss/giai-tri.rss',
    category: 'entertainment',
  },
];

export interface RssSourceRow {
  id: string;
  name: string;
  url: string;
  category: string;
  active: number;
  etag: string | null;
  last_modified: string | null;
  last_fetched_at: number | null;
  next_fetch_at: number | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export interface NewsArticleDto {
  id: string;
  title: string;
  summary: string;
  link: string;
  guid: string;
  imageUrl: string;
  sourceId: string;
  sourceName: string;
  category: string;
  publishedAt: string;
  fetchedAt: string;
}

export interface NewsListQuery {
  page?: number;
  limit?: number;
  category?: string;
  source?: string;
  sort?: 'newest' | 'oldest';
}

export interface NewsListResult {
  success: true;
  data: NewsArticleDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SyncReport {
  sourceId: string;
  inserted: number;
  updated: number;
  notModified: boolean;
  error: string | null;
}

interface ArticleRow {
  id: string;
  source_id: string;
  source_name: string;
  title: string;
  summary: string;
  link: string;
  guid: string;
  image_url: string;
  category: string;
  published_at: number;
  fetched_at: number;
  updated_at: number;
}

function toArticleDto(row: ArticleRow): NewsArticleDto {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    link: row.link,
    guid: row.guid,
    imageUrl: row.image_url,
    sourceId: row.source_id,
    sourceName: row.source_name,
    category: row.category,
    publishedAt: new Date(row.published_at).toISOString(),
    fetchedAt: new Date(row.fetched_at).toISOString(),
  };
}

function articleIdFor(sourceId: string, guid: string): string {
  return createHash('sha256').update(`${sourceId}::${guid}`).digest('hex').slice(0, 24);
}

async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class NewsService {
  private readonly store: Store;
  private readonly sources: RssSourceConfig[];
  private readonly intervalMs: number;
  private readonly fetcher: typeof fetch;
  private readonly inFlight = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private initialTimer: NodeJS.Timeout | null = null;

  constructor(opts: {
    store: Store;
    sources?: RssSourceConfig[];
    intervalMs?: number;
    fetcher?: typeof fetch;
  }) {
    this.store = opts.store;
    this.sources = opts.sources ?? DEFAULT_RSS_SOURCES;
    this.intervalMs = opts.intervalMs ?? DEFAULT_RSS_INTERVAL_MS;
    this.fetcher = opts.fetcher ?? fetch;
    this.ensureSources();
  }

  /** Đồng bộ cấu hình nguồn RSS mặc định vào bảng rss_sources (idempotent). */
  ensureSources(): void {
    const now = this.store.now();
    const stmt = this.store.db.prepare(`
      INSERT INTO rss_sources (id, name, url, category, active, next_fetch_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        url = excluded.url,
        category = excluded.category,
        updated_at = excluded.updated_at
    `);
    for (const s of this.sources) {
      stmt.run(s.id, s.name, s.url, s.category, now, now, now);
    }
  }

  /** Lưu hoặc cập nhật danh sách bài viết vào DB, chống trùng theo (source_id, guid) và link. */
  saveArticles(articles: NormalizedArticle[]): { inserted: number; updated: number } {
    if (articles.length === 0) return { inserted: 0, updated: 0 };

    let inserted = 0;
    let updated = 0;

    const findExisting = this.store.db.prepare(`
      SELECT id, title, summary, image_url, published_at
      FROM news_articles
      WHERE (source_id = ? AND guid = ?) OR link = ?
      LIMIT 1
    `);

    const insertStmt = this.store.db.prepare(`
      INSERT INTO news_articles (
        id, source_id, source_name, title, summary, link, guid, image_url, category, published_at, fetched_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const updateStmt = this.store.db.prepare(`
      UPDATE news_articles
      SET title = ?, summary = ?, image_url = ?, published_at = ?, updated_at = ?
      WHERE id = ?
    `);

    const now = this.store.now();
    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      for (const a of articles) {
        const existing = findExisting.get(a.sourceId, a.guid, a.link) as
          | { id: string; title: string; summary: string; image_url: string; published_at: number }
          | undefined;

        if (!existing) {
          insertStmt.run(
            articleIdFor(a.sourceId, a.guid),
            a.sourceId,
            a.sourceName,
            a.title,
            a.summary,
            a.link,
            a.guid,
            a.imageUrl,
            a.category,
            a.publishedAt,
            a.fetchedAt,
            now,
          );
          inserted += 1;
        } else if (
          existing.title !== a.title ||
          existing.summary !== a.summary ||
          (a.imageUrl && existing.image_url !== a.imageUrl) ||
          existing.published_at !== a.publishedAt
        ) {
          updateStmt.run(
            a.title,
            a.summary,
            a.imageUrl || existing.image_url,
            a.publishedAt,
            now,
            existing.id,
          );
          updated += 1;
        }
      }
      this.store.db.exec('COMMIT');
    } catch (e) {
      this.store.db.exec('ROLLBACK');
      throw e;
    }

    return { inserted, updated };
  }

  /** Fetch 1 nguồn RSS với timeout, conditional headers và retry cho lỗi tạm thời. */
  async syncSource(sourceId: string): Promise<SyncReport> {
    if (this.inFlight.has(sourceId)) {
      return { sourceId, inserted: 0, updated: 0, notModified: true, error: null };
    }

    const row = this.store.db
      .prepare('SELECT * FROM rss_sources WHERE id = ?')
      .get(sourceId) as RssSourceRow | undefined;

    if (!row || !row.active) {
      return { sourceId, inserted: 0, updated: 0, notModified: false, error: 'Nguồn không tồn tại hoặc đang tắt' };
    }

    this.inFlight.add(sourceId);
    const now = this.store.now();
    const nextFetchAt = now + this.intervalMs;

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'ResQ-NewsBot/1.0 (+https://resq.vn)',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      };
      if (row.etag) headers['If-None-Match'] = row.etag;
      if (row.last_modified) headers['If-Modified-Since'] = row.last_modified;

      let res: Response | null = null;
      let lastErr: Error | null = null;

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const ac = new AbortController();
        const timeout = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
        try {
          res = await this.fetcher(row.url, { headers, signal: ac.signal });
          clearTimeout(timeout);
          if (res.status >= 500 && attempt < MAX_RETRIES) {
            await sleep(500 * (attempt + 1));
            continue;
          }
          break;
        } catch (err) {
          clearTimeout(timeout);
          lastErr = err as Error;
          if (attempt < MAX_RETRIES) {
            await sleep(500 * (attempt + 1));
          }
        }
      }

      if (!res) {
        throw lastErr ?? new Error('Không thể kết nối tới nguồn RSS');
      }

      if (res.status === 304) {
        this.store.db
          .prepare('UPDATE rss_sources SET last_fetched_at = ?, next_fetch_at = ?, last_error = NULL, updated_at = ? WHERE id = ?')
          .run(now, nextFetchAt, now, sourceId);
        return { sourceId, inserted: 0, updated: 0, notModified: true, error: null };
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const xml = await res.text();
      const articles = await parseRssXml(
        xml,
        { id: row.id, name: row.name, url: row.url, category: row.category },
        now,
      );
      const { inserted, updated } = this.saveArticles(articles);

      const newEtag = res.headers.get('etag') ?? row.etag;
      const newLastMod = res.headers.get('last-modified') ?? row.last_modified;

      this.store.db
        .prepare(`
          UPDATE rss_sources
          SET etag = ?, last_modified = ?, last_fetched_at = ?, next_fetch_at = ?, last_error = NULL, updated_at = ?
          WHERE id = ?
        `)
        .run(newEtag, newLastMod, now, nextFetchAt, now, sourceId);

      return { sourceId, inserted, updated, notModified: false, error: null };
    } catch (err) {
      const msg = (err as Error)?.message ?? 'Lỗi không xác định khi đồng bộ RSS';
      this.store.db
        .prepare('UPDATE rss_sources SET last_fetched_at = ?, next_fetch_at = ?, last_error = ?, updated_at = ? WHERE id = ?')
        .run(now, nextFetchAt, msg, now, sourceId);
      console.error(`[rss:${sourceId}] đồng bộ thất bại:`, msg);
      return { sourceId, inserted: 0, updated: 0, notModified: false, error: msg };
    } finally {
      this.inFlight.delete(sourceId);
    }
  }

  /** Đồng bộ tất cả nguồn đang bật một cách độc lập (lỗi 1 nguồn không ảnh hưởng nguồn khác). */
  async syncAllSources(): Promise<SyncReport[]> {
    const activeRows = this.store.db
      .prepare('SELECT id FROM rss_sources WHERE active = 1')
      .all() as Array<{ id: string }>;

    const reports: SyncReport[] = [];
    for (const r of activeRows) {
      reports.push(await this.syncSource(r.id));
    }
    return reports;
  }

  /** Khởi động lịch đồng bộ tự động: 1 lần ngay khi bật và lặp lại theo intervalMs. */
  startScheduler(): void {
    this.stopScheduler();
    // Chạy lần đầu ngay sau khi server khởi động (delay 1s để không chặn listen)
    this.initialTimer = setTimeout(() => {
      void this.syncAllSources().then(reports => {
        const totalNew = reports.reduce((s, r) => s + r.inserted, 0);
        if (totalNew > 0) console.log(`[rss] Đồng bộ khởi động: +${totalNew} bài viết mới`);
      });
    }, 1000);
    this.initialTimer.unref();

    this.timer = setInterval(() => {
      void this.syncAllSources().then(reports => {
        const totalNew = reports.reduce((s, r) => s + r.inserted, 0);
        if (totalNew > 0) console.log(`[rss] Đồng bộ định kỳ: +${totalNew} bài viết mới`);
      });
    }, this.intervalMs);
    this.timer.unref();
  }

  stopScheduler(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Truy vấn danh sách bài viết có phân trang, lọc và sắp xếp. */
  listArticles(query: NewsListQuery = {}): NewsListResult {
    const page = Math.max(1, Math.floor(query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Math.floor(query.limit ?? 10)));
    const offset = (page - 1) * limit;
    const order = query.sort === 'oldest' ? 'ASC' : 'DESC';

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (query.category && query.category !== 'all') {
      where.push('category = ?');
      params.push(query.category);
    }
    if (query.source && query.source !== 'all') {
      where.push('source_id = ?');
      params.push(query.source);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = this.store.db
      .prepare(`SELECT COUNT(*) AS cnt FROM news_articles ${whereSql}`)
      .get(...params) as { cnt: number };
    const total = countRow?.cnt ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const rows = this.store.db
      .prepare(`
        SELECT * FROM news_articles
        ${whereSql}
        ORDER BY published_at ${order}, fetched_at ${order}
        LIMIT ? OFFSET ?
      `)
      .all(...params, limit, offset) as unknown as ArticleRow[];

    return {
      success: true,
      data: rows.map(toArticleDto),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  getArticleById(id: string): NewsArticleDto | null {
    const row = this.store.db
      .prepare('SELECT * FROM news_articles WHERE id = ?')
      .get(id) as ArticleRow | undefined;
    return row ? toArticleDto(row) : null;
  }

  listSources() {
    const rows = this.store.db
      .prepare('SELECT id, name, url, category, active, last_fetched_at, next_fetch_at, last_error FROM rss_sources ORDER BY name ASC')
      .all() as Array<Pick<RssSourceRow, 'id' | 'name' | 'url' | 'category' | 'active' | 'last_fetched_at' | 'next_fetch_at' | 'last_error'>>;

    return rows.map(r => ({
      id: r.id,
      name: r.name,
      url: r.url,
      category: r.category,
      active: r.active === 1,
      lastFetchedAt: r.last_fetched_at ? new Date(r.last_fetched_at).toISOString() : null,
      nextFetchAt: r.next_fetch_at ? new Date(r.next_fetch_at).toISOString() : null,
      lastError: r.last_error,
    }));
  }

  getStatus() {
    const totalRow = this.store.db
      .prepare('SELECT COUNT(*) AS cnt FROM news_articles')
      .get() as { cnt: number };
    const sources = this.listSources();
    const lastFetched = sources
      .map(s => (s.lastFetchedAt ? Date.parse(s.lastFetchedAt) : 0))
      .reduce((a, b) => Math.max(a, b), 0);
    const nextFetch = sources
      .map(s => (s.nextFetchAt ? Date.parse(s.nextFetchAt) : 0))
      .filter(t => t > 0)
      .reduce((a, b) => (a === 0 ? b : Math.min(a, b)), 0);

    return {
      totalArticles: totalRow?.cnt ?? 0,
      intervalMs: this.intervalMs,
      lastSyncAt: lastFetched > 0 ? new Date(lastFetched).toISOString() : null,
      nextSyncAt: nextFetch > 0 ? new Date(nextFetch).toISOString() : null,
      sources,
    };
  }
}
