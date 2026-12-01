// rssParser.ts: Phân tích dữ liệu XML RSS và trích xuất ảnh thumbnail chuẩn xác bằng rss-parser + node-html-parser.
import Parser from 'rss-parser';
import { parse as parseHtml } from 'node-html-parser';

export interface RssSourceConfig {
  id: string;
  name: string;
  url: string;
  category: string;
}

export interface NormalizedArticle {
  title: string;
  summary: string;
  link: string;
  guid: string;
  imageUrl: string;
  sourceId: string;
  sourceName: string;
  category: string;
  publishedAt: number;
  fetchedAt: number;
}

type RawRssItem = Parser.Item & {
  'media:content'?: unknown;
  'media:thumbnail'?: unknown;
  'content:encoded'?: string;
  enclosure?: { url?: string; type?: string; length?: string | number };
  description?: string;
};

const parser = new Parser<Record<string, unknown>, RawRssItem>({
  customFields: {
    item: [
      ['media:content', 'media:content', { keepArray: true }],
      ['media:thumbnail', 'media:thumbnail', { keepArray: true }],
      ['content:encoded', 'content:encoded'],
      ['description', 'description'],
    ],
  },
});

/** Chuyển đổi và kiểm tra URL hợp lệ (chỉ chấp nhận http/https, resolve URL tương đối). */
export function resolveValidImageUrl(rawUrl: unknown, baseUrl: string): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) return '';
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

/** Kiểm tra URL ảnh có giống icon nhỏ hoặc tracking pixel không. */
function isLikelyTrackingOrIcon(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('1x1') ||
    lower.includes('pixel.') ||
    lower.includes('/spacer.') ||
    lower.includes('doubleclick.net') ||
    lower.endsWith('.svg')
  );
}

/** Lấy URL từ trường media:content hoặc media:thumbnail (có thể là object, array, hoặc chuỗi). */
function pickMediaUrl(field: unknown, baseUrl: string): string {
  if (!field) return '';
  const list = Array.isArray(field) ? field : [field];
  let fallback = '';
  for (const entry of list) {
    if (!entry) continue;
    const rawUrl =
      typeof entry === 'string'
        ? entry
        : (entry as { $?: { url?: string; medium?: string; type?: string }; url?: string }).$?.url ??
          (entry as { url?: string }).url;
    const url = resolveValidImageUrl(rawUrl, baseUrl);
    if (!url || isLikelyTrackingOrIcon(url)) continue;
    const medium = (entry as { $?: { medium?: string; type?: string } }).$?.medium;
    const type = (entry as { $?: { type?: string } }).$?.type;
    if (!medium || medium === 'image' || (type && type.startsWith('image/'))) {
      return url;
    }
    if (!fallback) fallback = url;
  }
  return fallback;
}

/** Dùng node-html-parser trích xuất thẻ <img> tốt nhất từ chuỗi HTML. */
function extractImgFromHtml(html: unknown, baseUrl: string): string {
  if (typeof html !== 'string' || !html.trim()) return '';
  try {
    const root = parseHtml(html);
    const imgs = root.querySelectorAll('img');
    for (const img of imgs) {
      const src =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original');
      const url = resolveValidImageUrl(src, baseUrl);
      if (!url || isLikelyTrackingOrIcon(url)) continue;

      const w = Number(img.getAttribute('width') || 0);
      const h = Number(img.getAttribute('height') || 0);
      if ((w > 0 && w < 32) || (h > 0 && h < 32)) continue;
      return url;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Trích xuất ảnh thumbnail từ một item RSS theo đúng thứ tự ưu tiên:
 * 1. media:content
 * 2. media:thumbnail
 * 3. enclosure
 * 4. Ảnh trong content:encoded
 * 5. Ảnh trong description / content
 */
export function extractImageFromRSS(item: RawRssItem, baseUrl: string): string {
  const fromMediaContent = pickMediaUrl(item['media:content'], baseUrl);
  if (fromMediaContent) return fromMediaContent;

  const fromMediaThumb = pickMediaUrl(item['media:thumbnail'], baseUrl);
  if (fromMediaThumb) return fromMediaThumb;

  if (item.enclosure?.url) {
    const encType = (item.enclosure.type ?? '').toLowerCase();
    const encUrl = resolveValidImageUrl(item.enclosure.url, baseUrl);
    if (
      encUrl &&
      !isLikelyTrackingOrIcon(encUrl) &&
      (!encType || encType.startsWith('image/'))
    ) {
      return encUrl;
    }
  }

  const fromContentEncoded = extractImgFromHtml(item['content:encoded'], baseUrl);
  if (fromContentEncoded) return fromContentEncoded;

  const fromDescription = extractImgFromHtml(item.description ?? item.content, baseUrl);
  if (fromDescription) return fromDescription;

  return '';
}

/** Làm sạch nội dung HTML trong RSS thành đoạn tóm tắt plain text ngắn gọn. */
export function cleanSummaryFromHtml(raw: unknown, maxLength = 240): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const root = parseHtml(raw);
    const text = root.textContent.replace(/\s+/g, ' ').trim();
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength - 1).trimEnd()}…`;
  } catch {
    return '';
  }
}

/** Làm sạch tiêu đề (decode HTML entities nếu có). */
function cleanTitle(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const root = parseHtml(raw);
    return root.textContent.replace(/\s+/g, ' ').trim();
  } catch {
    return raw.trim();
  }
}

/** Phân tích RSS XML thành danh sách bài viết đã chuẩn hóa. */
export async function parseRssXml(
  xml: string,
  source: RssSourceConfig,
  now = Date.now(),
): Promise<NormalizedArticle[]> {
  const feed = await parser.parseString(xml);
  const items = Array.isArray(feed.items) ? feed.items : [];
  const results: NormalizedArticle[] = [];

  for (const item of items) {
    const title = cleanTitle(item.title);
    const link = resolveValidImageUrl(item.link, source.url);
    if (!title || !link) continue;

    const guid = (typeof item.guid === 'string' && item.guid.trim()) || link;
    const rawPub = item.isoDate || item.pubDate;
    const parsedPub = rawPub ? Date.parse(rawPub) : NaN;
    const publishedAt = Number.isFinite(parsedPub) ? parsedPub : now;

    const summary = cleanSummaryFromHtml(
      item.contentSnippet || item.description || item.content || item['content:encoded'],
    );
    const imageUrl = extractImageFromRSS(item, link);

    results.push({
      title,
      summary,
      link,
      guid,
      imageUrl,
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      publishedAt,
      fetchedAt: now,
    });
  }

  return results;
}
