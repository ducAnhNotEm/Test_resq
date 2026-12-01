// newsLogic.ts: Các hàm logic thuần túy xử lý thời gian đăng, danh mục và dot indicator cho News Carousel.

const CATEGORY_MAP: Record<string, string> = {
  automotive: 'Ô tô',
  popular: 'Xem nhiều',
  entertainment: 'Giải trí',
  ev: 'Xe điện',
  safety: 'An toàn',
  maintenance: 'Bảo dưỡng',
  traffic: 'Giao thông',
};

export function newsCategoryLabel(category: string | null | undefined): string {
  if (!category) return 'Tin xe';
  return CATEGORY_MAP[category.toLowerCase()] ?? 'Tin xe';
}

/** Định dạng thời gian đăng bài theo tiếng Việt tự nhiên ("Vừa xong", "15 phút trước", "3 giờ trước", "2 ngày trước"). */
export function formatNewsTime(isoDate: string | null | undefined, nowMs = Date.now()): string {
  if (!isoDate) return '';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;

  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

/**
 * Tính toán cửa sổ tối đa maxDots chấm hiển thị để tránh rối mắt khi có 10+ bài.
 * Trả về danh sách index tương ứng và index đang active trong cửa sổ.
 */
export function computePaginationDots(total: number, currentIndex: number, maxDots = 6): {
  count: number;
  activeDot: number;
} {
  if (total <= 0) return { count: 0, activeDot: 0 };
  const clamped = Math.max(0, Math.min(total - 1, currentIndex));
  if (total <= maxDots) {
    return { count: total, activeDot: clamped };
  }
  const ratio = clamped / (total - 1);
  const activeDot = Math.round(ratio * (maxDots - 1));
  return { count: maxDots, activeDot };
}
