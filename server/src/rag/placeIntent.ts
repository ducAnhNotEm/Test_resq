// placeIntent.ts: Nhận diện ý định tìm cây xăng / trạm sạc / gara / bãi đỗ từ câu chat Q-Bin
// và định dạng câu trả lời từ danh sách địa điểm thật trong database.
import type { PlaceCategory, RankedPlace } from '../places.ts';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

export const PLACE_CATEGORY_TITLE: Record<PlaceCategory, string> = {
  fuel: 'trạm xăng',
  charging: 'trạm sạc',
  garage: 'gara sửa xe',
  parking: 'bãi đỗ xe',
};

/**
 * Phát hiện người dùng đang hỏi tìm địa điểm (cây xăng, trạm sạc, gara, bãi đỗ).
 * Trả về null nếu là câu hỏi kỹ thuật / bảo dưỡng thông thường.
 */
export function detectPlaceIntent(message: string): PlaceCategory | null {
  const t = norm(message);

  // Trạm sạc xe điện (kiểm tra trước để "hết pin / sạc xe" không bị nhầm)
  if (
    /\b(tram sac|cho sac|diem sac|sac dien|sac pin|sac xe|het pin|charging)\b/.test(t) ||
    (/(xe dien|vinfast)/.test(t) && /\b(sac|gan|tim|o dau)\b/.test(t))
  ) {
    return 'charging';
  }

  // Trạm xăng / cây xăng
  if (
    /\b(cay xang|tram xang|do xang|mua xang|tim xang|xang dau|het xang|petrol|gas station|petrolimex|pvoil)\b/.test(t) ||
    (/\bxang\b/.test(t) && /\b(tim|gan|o dau|quanh|chi duong|cho nao|het)\b/.test(t))
  ) {
    return 'fuel';
  }

  // Bãi đỗ xe
  if (/\b(bai do|bai gui|cho do xe|cho gui xe|parking)\b/.test(t)) {
    return 'parking';
  }

  // Gara sửa xe (chỉ kích hoạt khi có ý định tìm kiếm / hỏi địa điểm)
  if (
    /\b(tim gara|gara gan|tiem sua|cuu ho gan|sua xe o dau|gara quanh)\b/.test(t) ||
    (/\b(gara|sua xe|va lop|kich binh)\b/.test(t) && /\b(tim|gan|o dau|quanh|chi duong|cho nao)\b/.test(t))
  ) {
    return 'garage';
  }

  return null;
}

export function formatDistanceLabel(distanceM: number): string {
  if (distanceM < 1000) return `${Math.max(10, Math.round(distanceM / 10) * 10)} m`;
  return `${(distanceM / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Tạo nội dung trả lời tự nhiên cho Q-Bin dựa trên dữ liệu địa điểm thật từ database. */
export function formatPlaceLookupReply(params: {
  category: PlaceCategory;
  mode: 'nearby' | 'far' | 'none';
  radiusM: number;
  items: RankedPlace[];
}): string {
  const { category, mode, radiusM, items } = params;
  const label = PLACE_CATEGORY_TITLE[category];
  const radiusKm = Math.round(radiusM / 1000);

  if (mode === 'none' || items.length === 0) {
    return `Mình đã kiểm tra dữ liệu ResQ quanh vị trí của bạn nhưng hiện chưa tìm thấy ${label} nào phù hợp. Bạn có thể mở ReMaps để tìm kiếm trực tiếp trên bản đồ nhé.`;
  }

  const header =
    mode === 'far'
      ? `Trong bán kính ${radiusKm} km quanh bạn chưa có ${label} trong dữ liệu ResQ. Dưới đây là ${items.length} ${label} gần nhất:`
      : `Mình tìm thấy ${items.length} ${label} gần vị trí của bạn (trong bán kính ${radiusKm} km):`;

  const lines = items.map((r, i) => {
    const dist = formatDistanceLabel(r.distanceM);
    const openLabel =
      r.open.state === 'open'
        ? 'Đang mở'
        : r.open.state === 'closing-soon'
          ? 'Sắp đóng'
          : r.open.state === 'closed'
            ? 'Đóng cửa'
            : '';
    const meta = [dist, `~${r.etaMin} phút`, openLabel].filter(Boolean).join(' · ');
    return `${i + 1}. ${r.place.name} (${meta})\n   ${r.place.address}`;
  });

  return `${header}\n\n${lines.join('\n')}\n\nChạm vào thẻ bên dưới để mở ReMaps và chỉ đường ngay.`;
}
