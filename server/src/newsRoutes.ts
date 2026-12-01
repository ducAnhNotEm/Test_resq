// newsRoutes.ts: REST API cung cấp tin tức ô tô từ RSS cho app ResQ & endpoint theo dõi trạng thái.
import { ApiError } from './orders.ts';
import type { AddRoute } from './storeApi.ts';
import type { NewsService } from './newsService.ts';
import { num, str } from './validate.ts';

export function registerNewsRoutes(add: AddRoute, d: { newsService: NewsService }): void {
  const { newsService } = d;

  // Danh sách bài viết (phân trang, lọc category/source, sắp xếp mới nhất)
  add('GET', '/api/news', null, ({ query }) => {
    const page = num(query.get('page'), 'page', { min: 1, max: 1000 }) ?? 1;
    const limit = num(query.get('limit'), 'limit', { min: 1, max: 50 }) ?? 10;
    const category = str(query.get('category'), 'category', { max: 40 }) ?? undefined;
    const source = str(query.get('source'), 'source', { max: 40 }) ?? undefined;
    const rawSort = query.get('sort');
    const sort = rawSort === 'oldest' ? 'oldest' : 'newest';

    return newsService.listArticles({ page, limit, category, source, sort });
  });

  // Lưu ý: đăng ký /sources và /status TRƯỚC /:id để router không bắt nhầm thành :id
  add('GET', '/api/news/sources', null, () => ({
    success: true,
    data: newsService.listSources(),
  }));

  add('GET', '/api/news/status', null, () => ({
    success: true,
    data: newsService.getStatus(),
  }));

  add('GET', '/api/news/:id', null, ({ params }) => {
    const id = str(params.id, 'id bài viết', { required: true, max: 64 })!;
    const article = newsService.getArticleById(id);
    if (!article) throw new ApiError(404, 'article_not_found', 'Không tìm thấy bài viết');
    return { success: true, data: article };
  });

  // Chỉ admin mới có quyền kích hoạt đồng bộ RSS thủ công
  add('POST', '/api/admin/news/sync', ['admin'], async () => {
    const reports = await newsService.syncAllSources();
    return { success: true, reports };
  });
}
