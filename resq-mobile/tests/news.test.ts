import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePaginationDots,
  formatNewsTime,
  newsCategoryLabel,
} from '../src/features/news/newsLogic.ts';

test('newsCategoryLabel: map category sang tiếng Việt gọn gàng', () => {
  assert.equal(newsCategoryLabel('automotive'), 'Ô tô');
  assert.equal(newsCategoryLabel('popular'), 'Xem nhiều');
  assert.equal(newsCategoryLabel('entertainment'), 'Giải trí');
  assert.equal(newsCategoryLabel('ev'), 'Xe điện');
  assert.equal(newsCategoryLabel(null), 'Tin xe');
  assert.equal(newsCategoryLabel('unknown'), 'Tin xe');
});

test('formatNewsTime: hiển thị thời gian tương đối chuẩn xác', () => {
  const now = Date.UTC(2026, 11, 1, 10, 0, 0);
  assert.equal(formatNewsTime(new Date(now - 20_000).toISOString(), now), 'Vừa xong');
  assert.equal(formatNewsTime(new Date(now - 15 * 60_000).toISOString(), now), '15 phút trước');
  assert.equal(formatNewsTime(new Date(now - 3 * 3600_000).toISOString(), now), '3 giờ trước');
  assert.equal(formatNewsTime(new Date(now - 2 * 86_400_000).toISOString(), now), '2 ngày trước');
  assert.equal(formatNewsTime(null, now), '');
  assert.equal(formatNewsTime('invalid', now), '');
});

test('computePaginationDots: giới hạn tối đa 6 dots khi có nhiều bài viết', () => {
  assert.deepEqual(computePaginationDots(0, 0, 6), { count: 0, activeDot: 0 });
  assert.deepEqual(computePaginationDots(4, 2, 6), { count: 4, activeDot: 2 });
  assert.deepEqual(computePaginationDots(10, 0, 6), { count: 6, activeDot: 0 });
  assert.deepEqual(computePaginationDots(10, 9, 6), { count: 6, activeDot: 5 });
});
