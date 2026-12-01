// ragRoutes.ts: REST API cho trợ lý Q-Bin RAG + quản trị tài liệu PDF kỹ thuật sửa xe.
import type { Role } from '../protocol.ts';
import type { Store } from '../db.ts';
import { ApiError } from '../orders.ts';
import { AttemptLimiter } from '../auth.ts';
import type { AddRoute } from '../storeApi.ts';
import { str } from '../validate.ts';
import type { PlaceCategory, RankedPlace } from '../places.ts';
import type { RagService } from './ragService.ts';
import type { ChatTurn, VehicleContext } from './llmService.ts';
import { detectPlaceIntent, formatPlaceLookupReply, PLACE_CATEGORY_TITLE } from './placeIntent.ts';

export interface QBinNearbyResult {
  mode: 'nearby' | 'far' | 'none';
  searchedRadiusM: number;
  items: RankedPlace[];
  dtos: unknown[];
}

export function registerRagRoutes(
  add: AddRoute,
  d: {
    store: Store;
    ragService: RagService;
    manualsDir: string;
    findNearby?: (p: { lat: number; lng: number; category: PlaceCategory; radiusM: number; limit: number }) => Promise<QBinNearbyResult>;
  },
): void {
  const { store, ragService, manualsDir, findNearby } = d;
  const ANY: Role[] = ['customer', 'staff', 'admin', 'garage'];
  const chatLimiter = new AttemptLimiter(40, 10 * 60_000); // tối đa 40 câu hỏi / 10 phút / user

  add('GET', '/api/qbin/knowledge', ANY, () => ({
    success: true,
    ...ragService.getKnowledgeSummary(),
  }));

  add('POST', '/api/qbin/chat', ANY, async ({ body, user }) => {
    if (chatLimiter.blocked(`qbin:${user.id}`)) {
      throw new ApiError(429, 'too_many_requests', 'Bạn hỏi quá nhanh, vui lòng thử lại sau ít phút');
    }
    chatLimiter.fail(`qbin:${user.id}`);

    const message = str(body.message, 'câu hỏi', { required: true, min: 1, max: 1500 })!;

    let vehicle: VehicleContext | null = null;
    if (body.vehicle && typeof body.vehicle === 'object' && !Array.isArray(body.vehicle)) {
      const v = body.vehicle as Record<string, unknown>;
      vehicle = {
        name: typeof v.name === 'string' ? v.name.slice(0, 80) : undefined,
        brand: typeof v.brand === 'string' ? v.brand.slice(0, 40) : undefined,
        model: typeof v.model === 'string' ? v.model.slice(0, 40) : undefined,
        year: typeof v.year === 'number' ? v.year : null,
        plate: typeof v.plate === 'string' ? v.plate.slice(0, 24) : undefined,
      };
    } else {
      const defaultVeh = store.db
        .prepare('SELECT name, plate FROM vehicles WHERE user_id = ? ORDER BY is_default DESC, created_at ASC LIMIT 1')
        .get(user.id) as { name?: string; plate?: string } | undefined;
      if (defaultVeh) vehicle = defaultVeh;
    }

    const history: ChatTurn[] = [];
    if (Array.isArray(body.history)) {
      for (const h of body.history.slice(-6)) {
        if (!h || typeof h !== 'object') continue;
        const item = h as Record<string, unknown>;
        const role = item.sender === 'user' || item.role === 'user' ? 'user' : 'model';
        const text = typeof item.text === 'string' ? item.text.slice(0, 1000) : '';
        if (text.trim()) history.push({ role, text });
      }
    }

    let userLoc: { lat: number; lng: number } | null = null;
    if (body.location && typeof body.location === 'object' && !Array.isArray(body.location)) {
      const locObj = body.location as Record<string, unknown>;
      const lat = Number(locObj.lat);
      const lng = Number(locObj.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        userLoc = { lat, lng };
      }
    }

    const intentCategory = detectPlaceIntent(message);
    if (intentCategory && findNearby) {
      const radiusM = 10_000;
      if (!userLoc) {
        const label = PLACE_CATEGORY_TITLE[intentCategory];
        return {
          success: true,
          reply: `Để tìm ${label} gần nhất và so sánh khoảng cách trong ${radiusM / 1000} km, mình cần vị trí GPS hiện tại của bạn. Hãy bật định vị rồi bấm nút bên dưới nhé.`,
          sources: [],
          mode: 'place_lookup' as const,
          places: [],
          placeIntent: { category: intentCategory, radiusM, needsLocation: true },
        };
      }

      try {
        const lookup = await findNearby({
          lat: userLoc.lat,
          lng: userLoc.lng,
          category: intentCategory,
          radiusM,
          limit: 5,
        });
        if (lookup.items.length > 0) {
          return {
            success: true,
            reply: formatPlaceLookupReply({
              category: intentCategory,
              mode: lookup.mode,
              radiusM: lookup.searchedRadiusM,
              items: lookup.items,
            }),
            sources: [],
            mode: 'place_lookup' as const,
            places: lookup.dtos,
            placeIntent: {
              category: intentCategory,
              radiusM: lookup.searchedRadiusM,
              mode: lookup.mode,
              needsLocation: false,
            },
          };
        }
      } catch {
        // Nếu truy vấn địa điểm lỗi, fallback sang RAG bình thường
      }
    }

    try {
      const result = await ragService.ask({ question: message, vehicle, history });
      return { success: true, ...result };
    } catch (err) {
      throw new ApiError(
        503,
        'qbin_unavailable',
        (err as Error)?.message || 'Trợ lý AI Q-Bin tạm thời chưa sẵn sàng',
      );
    }
  });

  add('POST', '/api/admin/qbin/reindex', ['admin'], async () => {
    const reports = await ragService.ingestDirectory(manualsDir);
    return {
      success: true,
      reports,
      ...ragService.getKnowledgeSummary(),
    };
  });
}
