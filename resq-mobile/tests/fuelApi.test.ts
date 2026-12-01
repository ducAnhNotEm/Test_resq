import test from 'node:test';
import assert from 'node:assert/strict';
import {
  categorizeFuel,
  formatFuelPrice,
  normalizeFuelData,
  VIETNAM_PROVINCES,
  PETROLIMEX_FALLBACK_SNAPSHOT,
} from '../src/features/fuel/fuelLogic.ts';

test('formatFuelPrice: định dạng giá tiền chuẩn Việt Nam theo đ/lít', () => {
  assert.equal(formatFuelPrice(23850), '23.850 đ/lít');
  assert.equal(formatFuelPrice(0), '0 đ/lít');
  assert.equal(formatFuelPrice(null), '-- đ/lít');
  assert.equal(formatFuelPrice(undefined), '-- đ/lít');
  assert.equal(formatFuelPrice(21000, 'đ/kg'), '21.000 đ/kg');
});

test('categorizeFuel: phân loại chính xác các loại nhiên liệu', () => {
  assert.equal(categorizeFuel('Xăng RON 95-V').category, 'ron95');
  assert.equal(categorizeFuel('Xăng RON 95-III').category, 'ron95');
  assert.equal(categorizeFuel('Xăng E10 RON 95-III').category, 'e10');
  assert.equal(categorizeFuel('Xăng sinh học E5 RON 92-II').category, 'ron92');
  assert.equal(categorizeFuel('Dầu Đi-ê-zen 0,05S-II').category, 'diesel');
  assert.equal(categorizeFuel('Dầu DO 0,001S-V').category, 'diesel');
  assert.equal(categorizeFuel('Dầu hỏa 2-K').category, 'kerosene');
  assert.equal(categorizeFuel('Dầu Mazut 180CST').category, 'mazut');
});

test('VIETNAM_PROVINCES: danh sách 63 tỉnh thành Việt Nam đầy đủ và hợp lệ', () => {
  assert.equal(VIETNAM_PROVINCES.length, 63);
  
  const hanoi = VIETNAM_PROVINCES.find(p => p.id === '01');
  assert.ok(hanoi);
  assert.equal(hanoi.name, 'Hà Nội');
  assert.equal(hanoi.region, '1');

  const hcm = VIETNAM_PROVINCES.find(p => p.id === '79');
  assert.ok(hcm);
  assert.equal(hcm.name, 'TP. Hồ Chí Minh');
  assert.equal(hcm.region, '1');

  const hagiang = VIETNAM_PROVINCES.find(p => p.id === '02');
  assert.ok(hagiang);
  assert.equal(hagiang.name, 'Hà Giang');
  assert.equal(hagiang.region, '2');
});

test('normalizeFuelData: chuẩn hóa dữ liệu an toàn kể cả khi API trả cấu trúc lạ hoặc null', () => {
  const normalized = normalizeFuelData(PETROLIMEX_FALLBACK_SNAPSHOT);
  assert.ok(normalized.items.length >= 5);
  assert.equal(normalized.meta.primarySource, 'Petrolimex');
  assert.ok(normalized.history.length > 0);

  // Thử dữ liệu rỗng / hỏng
  const fallback = normalizeFuelData(null);
  assert.ok(fallback.items.length >= 5);
  assert.equal(fallback.meta.isFallback, true);

  // Đảm bảo luôn có cả E10 và E5 ngay cả khi API nguồn chỉ trả RON 95
  const partial = normalizeFuelData({
    prices: [{ name: 'Xăng RON 95-III', zone1Price: 24000, zone2Price: 24480 }],
  });
  assert.ok(partial.items.some(x => x.category === 'e10'));
  assert.ok(partial.items.some(x => x.category === 'ron92' && x.name.includes('E5')));
});
