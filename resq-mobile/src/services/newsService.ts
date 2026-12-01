// newsService.ts: Client REST gọi API tin tức RSS từ backend ResQ.
import { getApiUrl } from '../config';
import type { NewsArticle, NewsListResponse, NewsSource } from '../features/news/newsTypes';

const TIMEOUT_MS = 10_000;

async function fetchJson<T>(path: string): Promise<T> {
  const base = getApiUrl();
  if (!base) {
    throw new Error('Chưa cấu hình địa chỉ máy chủ ResQ');
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { Accept: 'application/json' },
      signal: ac.signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (json && typeof json.error === 'string' && json.error) || `Lỗi máy chủ (${res.status})`;
      throw new Error(msg);
    }
    return json as T;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new Error('Kết nối tới máy chủ tin tức quá hạn');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const newsService = {
  async getNews(params: {
    page?: number;
    limit?: number;
    category?: string;
    source?: string;
    sort?: 'newest' | 'oldest';
  } = {}): Promise<NewsListResponse> {
    const qs = new URLSearchParams();
    qs.set('page', String(params.page ?? 1));
    qs.set('limit', String(params.limit ?? 10));
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.source && params.source !== 'all') qs.set('source', params.source);
    if (params.sort) qs.set('sort', params.sort);

    return fetchJson<NewsListResponse>(`/api/news?${qs.toString()}`);
  },

  async getArticleById(id: string): Promise<NewsArticle> {
    const res = await fetchJson<{ success: boolean; data: NewsArticle }>(`/api/news/${encodeURIComponent(id)}`);
    return res.data;
  },

  async getSources(): Promise<NewsSource[]> {
    const res = await fetchJson<{ success: boolean; data: NewsSource[] }>('/api/news/sources');
    return res.data;
  },
};
