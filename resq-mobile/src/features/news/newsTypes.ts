// newsTypes.ts: Kiểu dữ liệu cho hệ thống RSS News trên ResQ Mobile.
export interface NewsArticle {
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

export interface NewsPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface NewsListResponse {
  success: boolean;
  data: NewsArticle[];
  pagination: NewsPagination;
}

export interface NewsSource {
  id: string;
  name: string;
  url: string;
  category: string;
  active: boolean;
  lastFetchedAt: string | null;
  nextFetchAt: string | null;
  lastError: string | null;
}
