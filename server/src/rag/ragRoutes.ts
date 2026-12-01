// ragRoutes.ts: REST API cho trợ lý Q-Bin RAG + quản trị tài liệu PDF kỹ thuật sửa xe.
import type { Role } from '../protocol.ts';
import type { Store } from '../db.ts';
import { ApiError } from '../orders.ts';
import { AttemptLimiter } from '../auth.ts';
import type { AddRoute } from '../storeApi.ts';
import { str } from '../validate.ts';
import type { RagService } from './ragService.ts';
import type { ChatTurn, VehicleContext } from './llmService.ts';

export function registerRagRoutes(
  add: AddRoute,
  d: { store: Store; ragService: RagService; manualsDir: string },
): void {
  const { store, ragService, manualsDir } = d;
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
