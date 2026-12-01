// fuelApi.ts: dịch vụ tra cứu giá xăng dầu thời gian thực từ VietFuelAPI (vietfuel-api.tranqui.workers.dev),
// phân vùng 1 & 2 và hỗ trợ 63 tỉnh thành Việt Nam. Có cơ chế fallback 3 tầng đảm bảo luôn hiển thị an toàn.
import { getApiUrl } from '../config';
import {
  categorizeFuel,
  formatFuelPrice,
  FuelHistoryPoint,
  FuelItem,
  FuelMeta,
  FuelPricesData,
  FuelProvince,
  normalizeFuelData,
  PETROLIMEX_FALLBACK_SNAPSHOT,
  VIETFUEL_ENDPOINT,
  VIETNAM_PROVINCES,
} from '../features/fuel/fuelLogic';

export type {
  FuelHistoryPoint,
  FuelItem,
  FuelMeta,
  FuelPricesData,
  FuelProvince,
};

export {
  categorizeFuel,
  formatFuelPrice,
  normalizeFuelData,
  PETROLIMEX_FALLBACK_SNAPSHOT,
  VIETFUEL_ENDPOINT,
  VIETNAM_PROVINCES,
};

// Cache trong RAM để tránh gọi liên tục khi người dùng chuyển màn hình
let memoryCache: { data: FuelPricesData; cachedAt: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 phút

export const fuelApi = {
  /**
   * Lấy bảng giá xăng dầu mới nhất
   * Thứ tự:
   * 1. RAM Cache (nếu chưa quá 5 phút)
   * 2. VietFuel API (Cloudflare Worker)
   * 3. Server ResQ (/api/fuel-prices)
   * 4. Petrolimex Snapshot (dữ liệu chính thức chuẩn)
   */
  async getPrices(provinceSlug?: string, forceRefresh = false): Promise<FuelPricesData> {
    const now = Date.now();
    if (!forceRefresh && !provinceSlug && memoryCache && (now - memoryCache.cachedAt < CACHE_TTL_MS)) {
      return memoryCache.data;
    }

    const url = provinceSlug
      ? `https://vietfuel-api.tranqui.workers.dev/api/fuel-prices/province/${encodeURIComponent(provinceSlug)}`
      : VIETFUEL_ENDPOINT;

    // 1. Thử gọi VietFuel API chính
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 4500);
      const res = await fetch(url, {
        signal: ac.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);

      if (res.ok) {
        const json = await res.json() as Record<string, unknown>;
        const data = normalizeFuelData(json);
        if (!provinceSlug) {
          memoryCache = { data, cachedAt: now };
        }
        return data;
      }
    } catch {
      // Chuyển sang tầng 2
    }

    // 2. Thử gọi server ResQ nội bộ
    try {
      const serverUrl = getApiUrl();
      if (serverUrl) {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 3000);
        const res = await fetch(`${serverUrl}/api/fuel-prices${provinceSlug ? `?province=${encodeURIComponent(provinceSlug)}` : ''}`, {
          signal: ac.signal,
          headers: { Accept: 'application/json' },
        });
        clearTimeout(timer);

        if (res.ok) {
          const json = await res.json() as Record<string, unknown>;
          const data = normalizeFuelData(json);
          return data;
        }
      }
    } catch {
      // Chuyển sang tầng 3
    }

    // 3. Tầng dự phòng an toàn (luôn có dữ liệu Petrolimex mới nhất)
    const fallbackData: FuelPricesData = {
      ...PETROLIMEX_FALLBACK_SNAPSHOT,
      meta: {
        ...PETROLIMEX_FALLBACK_SNAPSHOT.meta,
        isFallback: true,
      },
    };

    if (!provinceSlug) {
      memoryCache = { data: fallbackData, cachedAt: now };
    }
    return fallbackData;
  },

  /** Lấy danh sách 63 tỉnh thành kèm phân vùng */
  getProvinces(): FuelProvince[] {
    return VIETNAM_PROVINCES;
  },

  /** Tìm tỉnh theo từ khóa tên hoặc slug */
  findProvince(query: string): FuelProvince | undefined {
    const q = query.trim().toLowerCase();
    if (!q) return undefined;
    return VIETNAM_PROVINCES.find(
      p => p.slug === q || p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase())
    );
  },
};
