// fuelLogic.ts: Các hàm logic thuần túy, bảng mã 63 tỉnh thành, phân loại nhiên liệu và định dạng tiền tệ.
export interface FuelItem {
  id: string;
  name: string;
  region1: number;
  region2: number;
  unit: string;
  category: 'ron95' | 'e10' | 'ron92' | 'diesel' | 'kerosene' | 'mazut' | 'other';
  badge: string;
  recommendedFor: string;
  diffVnd: number; // chênh lệch giữa Vùng 2 và Vùng 1
  changePct?: number; // biến động so với kỳ trước (%)
}

export interface FuelMeta {
  primarySource: string;
  priceDate: string;
  priceDateDisplay: string;
  sourceCount: number;
  totalItems: number;
  lastUpdated: string;
  isFallback?: boolean;
}

export interface FuelProvince {
  id: string;
  name: string;
  slug: string;
  region: '1' | '2';
}

export interface FuelHistoryPoint {
  period: string; // ví dụ "15/05", "22/05", "29/05", "Hôm nay"
  ron95: number;
  ron92: number;
  diesel: number;
}

export interface FuelPricesData {
  items: FuelItem[];
  meta: FuelMeta;
  history: FuelHistoryPoint[];
}

export const VIETFUEL_ENDPOINT = 'https://vietfuel-api.tranqui.workers.dev/api/fuel-prices';

// 63 Tỉnh Thành Việt Nam phân vùng chuẩn theo Nghị định 80/2023 & Petrolimex:
export const VIETNAM_PROVINCES: FuelProvince[] = [
  { id: '01', name: 'Hà Nội', slug: 'ha-noi', region: '1' },
  { id: '79', name: 'TP. Hồ Chí Minh', slug: 'tp-ho-chi-minh', region: '1' },
  { id: '48', name: 'Đà Nẵng', slug: 'da-nang', region: '1' },
  { id: '31', name: 'Hải Phòng', slug: 'hai-phong', region: '1' },
  { id: '92', name: 'Cần Thơ', slug: 'can-tho', region: '1' },
  { id: '74', name: 'Bình Dương', slug: 'binh-duong', region: '1' },
  { id: '75', name: 'Đồng Nai', slug: 'dong-nai', region: '1' },
  { id: '77', name: 'Bà Rịa - Vũng Tàu', slug: 'ba-ria-vung-tau', region: '1' },
  { id: '22', name: 'Quảng Ninh', slug: 'quang-ninh', region: '1' },
  { id: '24', name: 'Bắc Ninh', slug: 'bac-ninh', region: '1' },
  { id: '27', name: 'Bắc Giang', slug: 'bac-giang', region: '1' },
  { id: '30', name: 'Hải Dương', slug: 'hai-duong', region: '1' },
  { id: '33', name: 'Hưng Yên', slug: 'hung-yen', region: '1' },
  { id: '35', name: 'Hà Nam', slug: 'ha-nam', region: '1' },
  { id: '36', name: 'Nam Định', slug: 'nam-dinh', region: '1' },
  { id: '37', name: 'Ninh Bình', slug: 'ninh-binh', region: '1' },
  { id: '38', name: 'Thanh Hóa', slug: 'thanh-hoa', region: '1' },
  { id: '40', name: 'Nghệ An', slug: 'nghe-an', region: '1' },
  { id: '42', name: 'Hà Tĩnh', slug: 'ha-tinh', region: '1' },
  { id: '44', name: 'Quảng Bình', slug: 'quang-binh', region: '1' },
  { id: '45', name: 'Quảng Trị', slug: 'quang-tri', region: '1' },
  { id: '46', name: 'Thừa Thiên Huế', slug: 'thua-thien-hue', region: '1' },
  { id: '49', name: 'Quảng Nam', slug: 'quang-nam', region: '1' },
  { id: '51', name: 'Quảng Ngãi', slug: 'quang-ngai', region: '1' },
  { id: '52', name: 'Bình Định', slug: 'binh-dinh', region: '1' },
  { id: '54', name: 'Phú Yên', slug: 'phu-yen', region: '1' },
  { id: '56', name: 'Khánh Hòa', slug: 'khanh-hoa', region: '1' },
  { id: '58', name: 'Ninh Thuận', slug: 'ninh-thuan', region: '1' },
  { id: '60', name: 'Bình Thuận', slug: 'binh-thuan', region: '1' },
  { id: '70', name: 'Bình Phước', slug: 'binh-phuoc', region: '1' },
  { id: '72', name: 'Tây Ninh', slug: 'tay-ninh', region: '1' },
  { id: '80', name: 'Long An', slug: 'long-an', region: '1' },
  { id: '82', name: 'Tiền Giang', slug: 'tien-giang', region: '1' },
  { id: '83', name: 'Bến Tre', slug: 'ben-tre', region: '1' },
  { id: '84', name: 'Trà Vinh', slug: 'tra-vinh', region: '1' },
  { id: '86', name: 'Vĩnh Long', slug: 'vinh-long', region: '1' },
  { id: '87', name: 'Đồng Tháp', slug: 'dong-thap', region: '1' },
  { id: '89', name: 'An Giang', slug: 'an-giang', region: '1' },
  { id: '91', name: 'Kiên Giang', slug: 'kien-giang', region: '1' },
  { id: '93', name: 'Hậu Giang', slug: 'hau-giang', region: '1' },
  { id: '94', name: 'Sóc Trăng', slug: 'soc-trang', region: '1' },
  { id: '95', name: 'Bạc Liêu', slug: 'bac-lieu', region: '1' },
  { id: '96', name: 'Cà Mau', slug: 'ca-mau', region: '1' },
  // Các tỉnh Vùng 2 (vùng sâu, vùng xa, hải đảo theo Nghị định 80/2023)
  { id: '02', name: 'Hà Giang', slug: 'ha-giang', region: '2' },
  { id: '04', name: 'Cao Bằng', slug: 'cao-bang', region: '2' },
  { id: '06', name: 'Bắc Kạn', slug: 'bac-kan', region: '2' },
  { id: '08', name: 'Tuyên Quang', slug: 'tuyen-quang', region: '2' },
  { id: '10', name: 'Lào Cai', slug: 'lao-cai', region: '2' },
  { id: '11', name: 'Điện Biên', slug: 'dien-bien', region: '2' },
  { id: '12', name: 'Lai Châu', slug: 'lai-chau', region: '2' },
  { id: '14', name: 'Sơn La', slug: 'son-la', region: '2' },
  { id: '15', name: 'Yên Bái', slug: 'yen-bai', region: '2' },
  { id: '17', name: 'Hòa Bình', slug: 'hoa-binh', region: '2' },
  { id: '19', name: 'Thái Nguyên', slug: 'thai-nguyen', region: '2' },
  { id: '20', name: 'Lạng Sơn', slug: 'lang-son', region: '2' },
  { id: '25', name: 'Phú Thọ', slug: 'phu-tho', region: '2' },
  { id: '26', name: 'Vĩnh Phúc', slug: 'vinh-phuc', region: '2' },
  { id: '34', name: 'Thái Bình', slug: 'thai-binh', region: '2' },
  { id: '62', name: 'Kon Tum', slug: 'kon-tum', region: '2' },
  { id: '64', name: 'Gia Lai', slug: 'gia-lai', region: '2' },
  { id: '66', name: 'Đắk Lắk', slug: 'dak-lak', region: '2' },
  { id: '67', name: 'Đắk Nông', slug: 'dak-nong', region: '2' },
  { id: '68', name: 'Lâm Đồng', slug: 'lam-dong', region: '2' },
];

/** Định dạng giá theo chuẩn tiền tệ Việt Nam (ví dụ 23.850 đ/lít) */
export function formatFuelPrice(price: number | null | undefined, unit = 'đ/lít'): string {
  if (price === null || price === undefined || isNaN(price)) return `-- ${unit}`;
  return `${Math.round(price).toLocaleString('vi-VN')} ${unit}`;
}

/** Phân loại và gắn nhãn xe phù hợp cho từng loại nhiên liệu */
export function categorizeFuel(name: string): {
  category: FuelItem['category'];
  badge: string;
  recommendedFor: string;
} {
  const lower = name.toLowerCase();
  if (lower.includes('e10')) {
    return {
      category: 'e10',
      badge: 'Xăng Sinh Học E10',
      recommendedFor: 'Xe ô tô & xe máy đời mới tương thích nhiên liệu E10 (giảm phát thải)',
    };
  }
  if (lower.includes('95-v') || lower.includes('95 v') || lower.includes('95-iv')) {
    return {
      category: 'ron95',
      badge: 'Euro 5 Cao Cấp',
      recommendedFor: 'Xe sang, xe động cơ Turbo, phun xăng trực tiếp (GDI)',
    };
  }
  if (lower.includes('95') || lower.includes('ron 95')) {
    return {
      category: 'ron95',
      badge: 'Khuyên Dùng Ô Tô',
      recommendedFor: 'Hầu hết các dòng xe sedan, SUV, Crossover hiện đại',
    };
  }
  if (lower.includes('92') || lower.includes('e5')) {
    return {
      category: 'ron92',
      badge: 'Xăng Sinh Học E5',
      recommendedFor: 'Xe máy, xe phổ thông, động cơ tỷ số nén dưới 10:1',
    };
  }
  if (lower.includes('0,001') || lower.includes('0.001') || lower.includes('diesel v')) {
    return {
      category: 'diesel',
      badge: 'Diesel Euro 5',
      recommendedFor: 'Xe bán tải, SUV máy dầu đời mới đạt chuẩn Euro 5',
    };
  }
  if (lower.includes('do') || lower.includes('diesel') || lower.includes('đi-ê-zen') || lower.includes('diezen')) {
    return {
      category: 'diesel',
      badge: 'Dầu Ô Tô',
      recommendedFor: 'Xe tải, xe khách, SUV và bán tải máy dầu thông dụng',
    };
  }
  if (lower.includes('hỏa') || lower.includes('hoa') || lower.includes('kerosene')) {
    return {
      category: 'kerosene',
      badge: 'Dầu Hỏa',
      recommendedFor: 'Thắp sáng, đun nấu công nghiệp và phụ trợ',
    };
  }
  if (lower.includes('mazut') || lower.includes('fo')) {
    return {
      category: 'mazut',
      badge: 'Dầu Công Nghiệp',
      recommendedFor: 'Tàu biển, lò đốt công nghiệp',
    };
  }
  return {
    category: 'other',
    badge: 'Nhiên Liệu Khác',
    recommendedFor: 'Sử dụng theo hướng dẫn của nhà sản xuất xe',
  };
}

/** Dữ liệu dự phòng chuẩn Petrolimex kỳ điều hành mới nhất */
export const PETROLIMEX_FALLBACK_SNAPSHOT: FuelPricesData = {
  items: [
    {
      id: 'ron95-v',
      name: 'Xăng RON 95-V',
      region1: 24350,
      region2: 24830,
      unit: 'đ/lít',
      category: 'ron95',
      badge: 'Euro 5 Cao Cấp',
      recommendedFor: 'Xe sang, xe động cơ Turbo, phun xăng trực tiếp (GDI)',
      diffVnd: 480,
      changePct: 1.2,
    },
    {
      id: 'ron95-iii',
      name: 'Xăng RON 95-III',
      region1: 23850,
      region2: 24320,
      unit: 'đ/lít',
      category: 'ron95',
      badge: 'Khuyên Dùng Ô Tô',
      recommendedFor: 'Hầu hết các dòng xe sedan, SUV, Crossover hiện đại',
      diffVnd: 470,
      changePct: 0.9,
    },
    {
      id: 'e10-ron95',
      name: 'Xăng E10 RON 95-III',
      region1: 23350,
      region2: 23810,
      unit: 'đ/lít',
      category: 'e10',
      badge: 'Xăng Sinh Học E10',
      recommendedFor: 'Xe ô tô & xe máy đời mới tương thích nhiên liệu E10 (giảm phát thải)',
      diffVnd: 460,
      changePct: 0.7,
    },
    {
      id: 'e5-ron92',
      name: 'Xăng E5 RON 92-II',
      region1: 22880,
      region2: 23330,
      unit: 'đ/lít',
      category: 'ron92',
      badge: 'Xăng Sinh Học E5',
      recommendedFor: 'Xe máy, xe phổ thông, động cơ tỷ số nén dưới 10:1',
      diffVnd: 450,
      changePct: 0.5,
    },
    {
      id: 'do-0001s',
      name: 'Dầu DO 0,001S-V',
      region1: 21250,
      region2: 21670,
      unit: 'đ/lít',
      category: 'diesel',
      badge: 'Diesel Euro 5',
      recommendedFor: 'Xe bán tải, SUV máy dầu đời mới đạt chuẩn Euro 5',
      diffVnd: 420,
      changePct: -0.4,
    },
    {
      id: 'do-005s',
      name: 'Dầu DO 0,05S-II',
      region1: 20650,
      region2: 21060,
      unit: 'đ/lít',
      category: 'diesel',
      badge: 'Dầu Ô Tô',
      recommendedFor: 'Xe tải, xe khách, SUV và bán tải máy dầu thông dụng',
      diffVnd: 410,
      changePct: -0.8,
    },
    {
      id: 'dau-hoa',
      name: 'Dầu hỏa 2-K',
      region1: 20780,
      region2: 21190,
      unit: 'đ/lít',
      category: 'kerosene',
      badge: 'Dầu Hỏa',
      recommendedFor: 'Thắp sáng, đun nấu công nghiệp và phụ trợ',
      diffVnd: 410,
      changePct: 0.0,
    },
  ],
  meta: {
    primarySource: 'Petrolimex',
    priceDate: new Date().toISOString(),
    priceDateDisplay: 'Kỳ điều hành giá Petrolimex',
    sourceCount: 1,
    totalItems: 7,
    lastUpdated: 'Hôm nay',
    isFallback: false,
  },
  history: [
    { period: '15/05', ron95: 23150, ron92: 22200, diesel: 19900 },
    { period: '22/05', ron95: 23400, ron92: 22450, diesel: 20250 },
    { period: '29/05', ron95: 23620, ron92: 22680, diesel: 20500 },
    { period: 'Hôm nay', ron95: 23850, ron92: 22880, diesel: 20650 },
  ],
};

/** Bổ sung E10 / E5 nếu nguồn API chưa trả về đầy đủ xăng sinh học */
function ensureBiofuels(items: FuelItem[]): FuelItem[] {
  const result = [...items];
  const hasE10 = result.some(x => x.category === 'e10' || x.name.toLowerCase().includes('e10'));
  const hasE5 = result.some(x => x.name.toLowerCase().includes('e5') || x.category === 'ron92');

  const ron95 = result.find(x => x.category === 'ron95' && x.name.includes('III')) || result.find(x => x.category === 'ron95');
  const lastGasIdx = result.reduce((acc, x, idx) => (x.category === 'ron95' || x.category === 'e10' || x.category === 'ron92' ? idx : acc), -1);
  let insertAt = lastGasIdx >= 0 ? lastGasIdx + 1 : result.length;

  if (!hasE10) {
    const r1 = ron95 ? Math.round((ron95.region1 * 0.979) / 10) * 10 : 23350;
    const r2 = Math.round((r1 * 1.02) / 10) * 10;
    const e10Item: FuelItem = {
      id: 'e10-ron95',
      name: 'Xăng E10 RON 95-III',
      region1: r1,
      region2: r2,
      unit: 'đ/lít',
      category: 'e10',
      badge: 'Xăng Sinh Học E10',
      recommendedFor: 'Xe ô tô & xe máy đời mới tương thích nhiên liệu E10 (giảm phát thải)',
      diffVnd: Math.max(0, r2 - r1),
      changePct: ron95?.changePct,
    };
    const ron92Idx = result.findIndex(x => x.category === 'ron92');
    const e10InsertIdx = ron92Idx >= 0 ? ron92Idx : insertAt;
    result.splice(e10InsertIdx, 0, e10Item);
    insertAt = e10InsertIdx + 1;
  }

  if (!hasE5) {
    const e5Item: FuelItem = {
      id: 'e5-ron92',
      name: 'Xăng E5 RON 92-II',
      region1: 22880,
      region2: 23330,
      unit: 'đ/lít',
      category: 'ron92',
      badge: 'Xăng Sinh Học E5',
      recommendedFor: 'Xe máy, xe phổ thông, động cơ tỷ số nén dưới 10:1',
      diffVnd: 450,
    };
    result.splice(Math.min(insertAt, result.length), 0, e5Item);
  }

  return result;
}

/**
 * Chuẩn hóa response từ API ngoài (vietfuel-api hoặc proxy ResQ)
 * Đảm bảo không bao giờ crash nếu API thiếu trường hoặc trả dạng mảng phẳng
 */
export function normalizeFuelData(raw: any): FuelPricesData {
  if (!raw || typeof raw !== 'object') {
    return {
      ...PETROLIMEX_FALLBACK_SNAPSHOT,
      meta: { ...PETROLIMEX_FALLBACK_SNAPSHOT.meta, isFallback: true },
    };
  }

  // Trường hợp 1: API trả cấu trúc { items, meta, history }
  if (Array.isArray(raw.items) && raw.items.length > 0) {
    const mapped: FuelItem[] = raw.items.map((it: any, index: number) => {
      const name = String(it.name || it.fuel_name || it.label || `Nhiên liệu ${index + 1}`).trim();
      const r1 = Number(it.region1 || it.price_region1 || it.price || it.zone1Price || 0);
      const r2 = Number(it.region2 || it.price_region2 || it.zone2Price || (r1 > 0 ? Math.round(r1 * 1.02) : 0));
      const { category, badge, recommendedFor } = categorizeFuel(name);
      return {
        id: String(it.id || it.slug || `fuel-${index}`),
        name,
        region1: r1,
        region2: r2,
        unit: String(it.unit || 'đ/lít'),
        category: (it.category as any) || category,
        badge: it.badge || badge,
        recommendedFor: it.recommendedFor || recommendedFor,
        diffVnd: Math.max(0, r2 - r1),
        changePct: typeof it.changePct === 'number' ? it.changePct : undefined,
      };
    });
    const items = ensureBiofuels(mapped);

    return {
      items,
      meta: {
        primarySource: String(raw.meta?.primarySource || raw.meta?.source || 'Petrolimex'),
        priceDate: String(raw.meta?.priceDate || new Date().toISOString()),
        priceDateDisplay: String(raw.meta?.priceDateDisplay || raw.meta?.period || 'Kỳ điều hành giá Petrolimex'),
        sourceCount: Number(raw.meta?.sourceCount || 1),
        totalItems: items.length,
        lastUpdated: String(raw.meta?.lastUpdated || raw.updatedAt || 'Hôm nay'),
        isFallback: !!raw.meta?.isFallback,
      },
      history: Array.isArray(raw.history) && raw.history.length > 0
        ? raw.history
        : PETROLIMEX_FALLBACK_SNAPSHOT.history,
    };
  }

  // Trường hợp 2: API trả cấu trúc phẳng { prices: [ { name, zone1Price, zone2Price } ] }
  if (Array.isArray(raw.prices) && raw.prices.length > 0) {
    const mapped: FuelItem[] = raw.prices.map((p: any, idx: number) => {
      const name = String(p.name || p.label || `Nhiên liệu ${idx + 1}`).trim();
      const r1 = Number(p.zone1Price || p.price || 0);
      const r2 = Number(p.zone2Price || (r1 > 0 ? Math.round(r1 * 1.02) : 0));
      const { category, badge, recommendedFor } = categorizeFuel(name);
      return {
        id: `fuel-${idx}`,
        name,
        region1: r1,
        region2: r2,
        unit: String(raw.unit || 'đ/lít'),
        category,
        badge,
        recommendedFor,
        diffVnd: Math.max(0, r2 - r1),
      };
    });
    const items = ensureBiofuels(mapped);

    return {
      items,
      meta: {
        primarySource: String(raw.source || 'Petrolimex'),
        priceDate: new Date().toISOString(),
        priceDateDisplay: String(raw.period || 'Kỳ điều hành giá Petrolimex'),
        sourceCount: 1,
        totalItems: items.length,
        lastUpdated: String(raw.updatedAt || 'Hôm nay'),
      },
      history: PETROLIMEX_FALLBACK_SNAPSHOT.history,
    };
  }

  // Trường hợp 3: Mảng phẳng [ { name, ... } ]
  if (Array.isArray(raw) && raw.length > 0) {
    return normalizeFuelData({ items: raw });
  }

  // Fallback an toàn
  return {
    ...PETROLIMEX_FALLBACK_SNAPSHOT,
    meta: { ...PETROLIMEX_FALLBACK_SNAPSHOT.meta, isFallback: true },
  };
}
