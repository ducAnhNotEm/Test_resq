import test from 'node:test';
import assert from 'node:assert/strict';
import { mapWeatherCode, weatherCacheKey } from '../src/features/weather/weatherLogic.ts';

test('mapWeatherCode: ánh xạ WMO code sang mô tả tiếng Việt & Ionicons', () => {
  assert.deepEqual(mapWeatherCode(0, true), { label: 'Trời nắng', icon: 'sunny', tint: '#F59E0B' });
  assert.deepEqual(mapWeatherCode(0, false), { label: 'Trời quang', icon: 'moon', tint: '#60A5FA' });
  assert.equal(mapWeatherCode(2, true).label, 'Ít mây');
  assert.equal(mapWeatherCode(3, true).label, 'Nhiều mây');
  assert.equal(mapWeatherCode(45, true).label, 'Có sương mù');
  assert.equal(mapWeatherCode(53, true).label, 'Mưa phùn');
  assert.equal(mapWeatherCode(63, true).label, 'Có mưa');
  assert.equal(mapWeatherCode(95, true).label, 'Có dông');
});

test('weatherCacheKey: làm tròn tọa độ 2 chữ số thập phân', () => {
  assert.equal(weatherCacheKey(21.028511, 105.854167), '21.03,105.85');
  assert.equal(weatherCacheKey(10.776889, 106.700806), '10.78,106.70');
});
