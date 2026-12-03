// qr-auth.test.ts — kiểm thử đăng nhập chế độ ô tô qua mã QR 1 lần.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness, type Harness } from './harness.ts';

let h: Harness;
before(async () => { h = await startHarness(); });
after(() => h.close());

test('1. create -> pending -> confirm -> status trả token 1 lần -> status lần 2 consumed không có token', async () => {
  const created = await h.call('POST', '/api/auth/qr/create');
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const { qrId, expiresAt, qrPayload } = created.body;
  assert.ok(typeof qrId === 'string' && qrId.length >= 16);
  assert.equal(expiresAt, h.clock.t + 180_000);
  assert.equal(qrPayload, `resq://qr-login?qrId=${qrId}`);

  // Chưa xác nhận -> pending, không có token
  const st1 = await h.call('GET', `/api/auth/qr/status?qrId=${encodeURIComponent(qrId)}`);
  assert.equal(st1.status, 200);
  assert.equal(st1.body.status, 'pending');
  assert.equal(st1.body.expiresAt, expiresAt);
  assert.equal(st1.body.token, undefined);
  assert.equal(st1.body.user, undefined);

  // Điện thoại đã đăng nhập xác nhận QR
  const phoneToken = await h.login('khachhang@resq.vn');
  const confirmed = await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.ok, true);
  assert.equal(confirmed.body.status, 'confirmed');

  // Lần gọi status đầu tiên sau khi confirm -> trả token + user
  const st2 = await h.call('GET', `/api/auth/qr/status?qrId=${encodeURIComponent(qrId)}`);
  assert.equal(st2.status, 200, JSON.stringify(st2.body));
  assert.equal(st2.body.status, 'confirmed');
  assert.ok(typeof st2.body.token === 'string' && st2.body.token.includes('.'));
  assert.equal(st2.body.user.email, 'khachhang@resq.vn');
  assert.equal(st2.body.user.role, 'customer');

  // Token mới hoạt động với /api/me và có deviceType = 'car'
  const payload = JSON.parse(Buffer.from(st2.body.token.split('.')[0], 'base64url').toString());
  assert.equal(payload.deviceType, 'car');
  const me = await h.call('GET', '/api/me', st2.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.email, 'khachhang@resq.vn');

  // Lần gọi status thứ 2 -> consumed, KHÔNG trả token hay user
  const st3 = await h.call('GET', `/api/auth/qr/status?qrId=${encodeURIComponent(qrId)}`);
  assert.equal(st3.status, 200);
  assert.equal(st3.body.status, 'consumed');
  assert.equal(st3.body.token, undefined);
  assert.equal(st3.body.user, undefined);
});

test('2. confirm lần 2 (đã confirmed hoặc đã consumed) đều bị từ chối 409', async () => {
  const phoneToken = await h.login('khachhang@resq.vn');

  // Trường hợp A: đã confirmed, chưa consumed -> confirm lần 2 -> 409
  const c1 = await h.call('POST', '/api/auth/qr/create');
  assert.equal((await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: c1.body.qrId })).status, 200);
  const dupConfirm1 = await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: c1.body.qrId });
  assert.equal(dupConfirm1.status, 409);
  assert.equal(dupConfirm1.body.error.code, 'qr_already_used');

  // Trường hợp B: đã consumed -> confirm lần 2 -> 409
  assert.equal((await h.call('GET', `/api/auth/qr/status?qrId=${encodeURIComponent(c1.body.qrId)}`)).body.status, 'confirmed');
  const dupConfirm2 = await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: c1.body.qrId });
  assert.equal(dupConfirm2.status, 409);
  assert.equal(dupConfirm2.body.error.code, 'qr_already_used');
});

test('3. QR hết hạn: status trả expired (không có token), confirm trả 410', async () => {
  const phoneToken = await h.login('khachhang@resq.vn');

  // Hết hạn trước khi confirm
  const c1 = await h.call('POST', '/api/auth/qr/create');
  h.clock.t += 180_000;
  const st1 = await h.call('GET', `/api/auth/qr/status?qrId=${encodeURIComponent(c1.body.qrId)}`);
  assert.equal(st1.status, 200);
  assert.equal(st1.body.status, 'expired');
  assert.equal(st1.body.token, undefined);

  const cf1 = await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: c1.body.qrId });
  assert.equal(cf1.status, 410);
  assert.equal(cf1.body.error.code, 'qr_expired');

  // Confirm trực tiếp khi mới hết hạn (chưa qua status) -> 410
  const c2 = await h.call('POST', '/api/auth/qr/create');
  h.clock.t += 180_000;
  const cf2 = await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: c2.body.qrId });
  assert.equal(cf2.status, 410);
  assert.equal(cf2.body.error.code, 'qr_expired');

  // Confirm trước hạn, nhưng hết hạn trước khi xe kịp poll status -> expired, không lộ token
  const c3 = await h.call('POST', '/api/auth/qr/create');
  assert.equal((await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: c3.body.qrId })).status, 200);
  h.clock.t += 180_000;
  const st3 = await h.call('GET', `/api/auth/qr/status?qrId=${encodeURIComponent(c3.body.qrId)}`);
  assert.equal(st3.status, 200);
  assert.equal(st3.body.status, 'expired');
  assert.equal(st3.body.token, undefined);
});

test('4. confirm không có token hoặc token sai -> 401; qrId thiếu -> 400; qrId không tồn tại -> 404', async () => {
  const c = await h.call('POST', '/api/auth/qr/create');
  const noAuth = await h.call('POST', '/api/auth/qr/confirm', undefined, { qrId: c.body.qrId });
  assert.equal(noAuth.status, 401);

  const badAuth = await h.call('POST', '/api/auth/qr/confirm', 'invalid.token.here', { qrId: c.body.qrId });
  assert.equal(badAuth.status, 401);

  const phoneToken = await h.login('khachhang@resq.vn');
  assert.equal((await h.call('POST', '/api/auth/qr/confirm', phoneToken, {})).status, 400);
  assert.equal((await h.call('GET', '/api/auth/qr/status')).status, 400);
  assert.equal((await h.call('GET', '/api/auth/qr/status?qrId=does-not-exist')).status, 404);
  assert.equal((await h.call('POST', '/api/auth/qr/confirm', phoneToken, { qrId: 'does-not-exist' })).status, 404);
});

test('5. rate limit POST /api/auth/qr/create theo IP -> 429 khi quá 20 lần / 10 phút', async () => {
  const ip = { 'x-forwarded-for': '203.0.113.55' };
  for (let i = 0; i < 20; i++) {
    const r = await h.call('POST', '/api/auth/qr/create', undefined, undefined, ip);
    assert.equal(r.status, 200, `request ${i + 1}`);
  }
  const blocked = await h.call('POST', '/api/auth/qr/create', undefined, undefined, ip);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'too_many_requests');
});
