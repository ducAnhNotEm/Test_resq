// ResQ Admin — vanilla JS, không cần build. Phục vụ bởi server tại /admin.
// Mọi dữ liệu do người dùng nhập (tên, ghi chú, địa chỉ) đi qua esc() trước khi vào innerHTML.

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (t) => t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—';
const fmtDur = (s) => s == null ? '—' : s < 60 ? `${Math.round(s)} giây` : s < 3600 ? `${Math.round(s / 60)} phút` : `${(s / 3600).toFixed(1).replace('.', ',')} giờ`;
const fmtPct = (x) => x == null ? '—' : `${Math.round(x * 100)}%`;
const fmtDist = (m) => m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s} giây trước` : s < 3600 ? `${Math.round(s / 60)} phút trước` : fmtTime(t); };

const STATUS = {
  requested: 'Chờ điều phối', assigned: 'Chờ gara nhận', enroute: 'Đang đến', arrived: 'Đã tới nơi',
  in_service: 'Đang hỗ trợ', completed: 'Hoàn thành', cancelled: 'Đã hủy',
};
const ISSUE = { tire: 'Thủng/nổ lốp', battery: 'Hết ắc quy', tow: 'Cần kéo xe', fuel: 'Hết nhiên liệu', lockout: 'Kẹt chìa', accident: 'Va chạm', engine: 'Hỏng máy', unknown: 'Chưa rõ' };
const ROLE = { customer: 'Khách hàng', staff: 'Nhân viên gara', garage: 'Chủ gara', admin: 'Điều phối viên' };
const EVENT = {
  created: 'Khách tạo đơn', created_by_dispatcher: 'Tổng đài tạo hộ', assigned: 'Đã điều phối', accepted: 'Gara nhận đơn',
  declined: 'Gara từ chối', offer_timeout: 'Gara không phản hồi (hết 90 giây)', unassigned: 'Điều phối rút đơn',
  arrived: 'Xe tới hiện trường', in_service: 'Bắt đầu hỗ trợ', completed: 'Hoàn thành', cancelled: 'Đã hủy', rated: 'Khách đánh giá', edited: 'Sửa thông tin',
  held: 'Chưa tự giao — chờ xử lý', override: 'Điều phối vượt điều kiện (có lý do)', alternative_accepted: 'Khách đồng ý đổi gara',
};
// trực THEO GIỜ ĐĂNG KÝ: trong giờ mở cửa gara tự nhận đơn; tạm ngưng có hạn; chưa khai giờ → bật tay như cũ
const DUTY = { schedule: '🟢 Trong giờ — tự nhận đơn', paused: '⏸ Tạm ngưng', closed: '⚪ Ngoài giờ', manual: 'Chưa khai giờ (bật tay)' };
const STORE_STATUS = { pending: 'Chờ duyệt', active: 'Đang hoạt động', suspended: 'Tạm khóa' };
const SERVICE = { repair: 'Sửa chữa', tire: 'Lốp', battery: 'Ắc quy', tow: 'Kéo xe', diagnostics: 'Kiểm tra lỗi' };
const SOURCE = { store: 'Ảnh do cửa hàng cung cấp', google: 'Ảnh từ Google Maps' };
const ACTOR = { customer: 'khách', staff: 'gara', garage: 'gara', admin: 'điều phối', system: 'hệ thống' };

// Hạn gói: admin chọn NGÀY → lưu 23:59:59.999 giờ Việt Nam (UTC+7) của ngày đó; hiển thị ngược lại theo giờ VN.
const VN_OFFSET = 7 * 3600_000;
const dateToVnEnd = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return Date.UTC(y, m - 1, d, 23, 59, 59, 999) - VN_OFFSET; };
const vnDate = (t) => t == null ? '' : new Date(t + VN_OFFSET).toISOString().slice(0, 10);
const fmtVnDate = (t) => { const s = vnDate(t); return s ? s.split('-').reverse().join('/') : ''; };
const planChip = (u) => {
  if (u.premiumActive) return `<span class="chip plan-premium">Premium${u.planExpiresAt ? ` · đến ${fmtVnDate(u.planExpiresAt)}` : ''}</span>`;
  if (u.plan === 'resos') {
    const expired = u.planExpiresAt != null && u.planExpiresAt <= Date.now();
    return expired
      ? `<span class="chip off">ReSOS hết hạn ${fmtVnDate(u.planExpiresAt)}</span>`
      : `<span class="chip plan-premium">ReSOS${u.planExpiresAt ? ` · đến ${fmtVnDate(u.planExpiresAt)}` : ''}</span>`;
  }
  return u.plan === 'premium' ? `<span class="chip off">Premium hết hạn ${fmtVnDate(u.planExpiresAt)}</span>` : '<span class="chip off">Free</span>';
};

const statusChip = (s) => `<span class="chip ${esc(s)}">${esc(STATUS[s] ?? s)}</span>`;
const sosChip = (o) => o.priority === 'sos' ? `<span class="chip sos">SOS${o.injured ? ' · bị thương' : ''}</span>` : '';

// ======================= API =======================
const state = {
  token: sessionStorage.getItem('resq.token'),
  me: null,
  config: null,
  ws: null,
  wsTimer: null,
  autoFocusOrder: true,
  pendingFocus: null,
  live: { orders: new Map(), stores: new Map(), presences: new Map(), frames: new Map(), routes: new Map() },
};

const validLngLatPair = (lng, lat) =>
  Number.isFinite(lng) && Number.isFinite(lat)
  && !(Math.abs(lng) < 1e-6 && Math.abs(lat) < 1e-6)
  && Math.abs(lng) <= 180 && Math.abs(lat) <= 90;

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && path !== '/api/auth/login') { logout(); throw new Error('Phiên đăng nhập hết hạn'); }
  if (!res.ok) throw new Error(data?.error?.message ?? `Lỗi ${res.status}`);
  return data;
}

function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = `toast${err ? ' err' : ''}`; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

// ======================= AUTH =======================
async function boot() {
  if (!state.token) return showLogin();
  try {
    state.me = await api('GET', '/api/me');
    if (state.me.role !== 'admin') { logout(); return showLogin('Tài khoản này không có quyền điều phối'); }
    state.config = await api('GET', '/api/config');
    $('#login').hidden = true; $('#app').hidden = false;
    $('#meName').textContent = `${state.me.name} · ${state.me.email}`;
    setDemoUi(!!state.config.demoMode);
    refreshStoreBadge();
    refreshSosBadge();
    // server chạy mã cũ (đã sửa code mà chưa khởi động lại) → nói rõ, thay vì để các tính năng mới lỗi 404 khó hiểu
    fetch('/api/health').then(r => r.json()).then(h => {
      if (h.stale) toast('⚠ Mã server đã đổi nhưng server CHƯA khởi động lại — tính năng mới có thể lỗi. Tắt rồi chạy lại server.', true);
      // ĐANG XEM MÁY CHỦ NÀO: app gửi tới laptop mà mở admin Render (hoặc ngược lại) = "không thấy SOS / đăng ký"
      const st = h.storage;
      $('#serverInfo').textContent = `Máy chủ: ${location.host}${st ? ` · ${st.server}` : ''}`;
      const bar = $('#storageBanner');
      bar.hidden = !st || st.persistent;
      if (st && !st.persistent) bar.innerHTML = `⚠ <b>Dữ liệu trên máy chủ này là TẠM THỜI</b> (${esc(st.server)} gói free): tài khoản đăng ký, gara, SOS <b>bị xóa khi server ngủ (~15 phút không dùng) hoặc deploy lại</b>. App phải trỏ đúng địa chỉ <b>${esc(location.origin)}</b> thì dữ liệu mới hiện ở đây.`;
    }).catch(() => {});
    clearInterval(state.sosTimer);
    state.sosTimer = setInterval(refreshSosBadge, 15_000);      // dự phòng khi mất realtime
    connectWs();
    route();
  } catch { showLogin(); }
}
function showLogin(msg = '') { $('#app').hidden = true; $('#login').hidden = false; $('#loginError').textContent = msg; }
function logout() {
  sessionStorage.removeItem('resq.token'); state.token = null;
  if (state.ws) { state.ws.onclose = null; state.ws.close(); state.ws = null; }
  clearTimeout(state.wsTimer);
  showLogin();
}
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    const r = await api('POST', '/api/auth/login', { identifier: f.get('email'), email: f.get('email'), password: f.get('password') });
    if (r.user.role !== 'admin') { $('#loginError').textContent = 'Tài khoản này không có quyền điều phối'; return; }
    state.token = r.token; sessionStorage.setItem('resq.token', r.token);
    boot();
  } catch (err) { $('#loginError').textContent = err.message; }
});
$('#logoutBtn').addEventListener('click', logout);
// CHẾ ĐỘ DEMO: cờ tường minh — bật mới có xe ảo (không bao giờ suy luận từ GPS)
function setDemoUi(on) { $('#demoMode').checked = on; $('.demo-toggle').classList.toggle('on', on); }
$('#demoMode').addEventListener('change', guard(async (e) => {
  const r = await api('POST', '/api/admin/settings', { demoMode: e.target.checked });
  setDemoUi(r.demoMode);
  toast(r.demoMode ? 'Đã BẬT chế độ demo: đơn mới chạy xe ảo từ gara được giao, gara mới tự duyệt' : 'Đã TẮT chế độ demo: dùng GPS thật, gara mới chờ duyệt');
}));
async function refreshStoreBadge() {
  try {
    const list = await api('GET', '/api/admin/stores');
    const n = list.filter(x => x.status === 'pending' || x.pending).length;
    $('#storeBadge').hidden = !n; $('#storeBadge').textContent = n;
  } catch { /* bỏ qua */ }
}
// "Đặt lại demo": tập 10 lần vẫn sạch như lần đầu (hủy đơn mở của tài khoản mẫu, dừng xe ảo, bật lại nhận đơn)
$('#demoResetBtn').addEventListener('click', guard(async () => {
  if (!confirm('Đặt lại demo?\n\n• Hủy mọi đơn đang mở của tài khoản mẫu\n• Dừng xe ảo đang chạy\n• Bật lại "Nhận đơn" cho nhân viên mẫu')) return;
  const r = await api('POST', '/api/admin/demo/reset');
  closeDrawer();
  const parts = [`Đã hủy ${r.cancelled.length} đơn`];
  if (r.staffReady.length) parts.push(`sẵn sàng: ${r.staffReady.join(', ')}`);
  if (r.staffOffline.length) parts.push(`chưa mở app: ${r.staffOffline.join(', ')}`);
  toast(`Demo đã sẵn sàng — ${parts.join(' · ')}`);
  emit('order');
}));
const virtualChip = (o) => (o.virtualDrive ? '<span class="chip virtual" title="Server lái xe ảo theo tuyến Goong thật (demo cùng phòng)">XE ẢO</span>' : '');
const storeLine = (o) => (o.store ? `<b>${esc(o.store.name)}</b>${o.store.distanceM != null ? ` · cách khách ${fmtDist(o.store.distanceM)}` : ''}${o.store.etaS ? ` · ~${Math.max(1, Math.round(o.store.etaS / 60))} phút` : ''}<div class="muted small">${esc(o.store.address || '')}</div>` : '');

// ======================= REALTIME (ops) =======================
let wsRetry = 0;
function connectWs() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws`);
  state.ws = ws;
  setWs('', 'Đang kết nối…');
  ws.onopen = () => { ws.send(JSON.stringify({ type: 'auth', token: state.token })); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'hello') { wsRetry = 0; ws.send(JSON.stringify({ type: 'ops' })); setWs('on', 'Realtime: trực tuyến'); }
    else if (m.type === 'presence') { state.live.presences.set(m.presence.userId, m.presence); emit('presence'); }
    else if (m.type === 'order') { onOrderUpdate(m.order); }
    else if (m.type === 'telemetry') { onTelemetry(m.msg); }
    else if (m.type === 'sos') { onSosMessage(m.sos); }
  };
  ws.onclose = () => {
    setWs('off', 'Mất kết nối realtime — đang thử lại');
    const delay = Math.min(30_000, 1000 * 2 ** wsRetry++) * (0.7 + Math.random() * 0.6);   // backoff + jitter
    state.wsTimer = setTimeout(connectWs, delay);
  };
}
function setWs(cls, text) { const el = $('#wsState'); el.className = `ws-state ${cls}`; $('span', el).textContent = text; }

const listeners = new Set();
const emit = (what) => listeners.forEach(l => l(what));
function onOrderUpdate(o) {
  const prev = state.live.orders.get(o.id);
  const hadValidPrevPos = prev && validLngLatPair(prev.location?.lng, prev.location?.lat);
  const hasValidPos = validLngLatPair(o.location?.lng, o.location?.lat);
  if (['completed', 'cancelled'].includes(o.status)) { state.live.orders.delete(o.id); state.live.frames.delete(o.id); state.live.routes.delete(o.id); }
  else {
    state.live.orders.set(o.id, o);
    if ((!prev || !hadValidPrevPos) && hasValidPos && (o.status === 'requested' || !prev)) {
      state.pendingFocus = { id: o.id, force: false };
    }
  }
  if (!prev && o.status === 'requested') toast(`Đơn mới ${o.id}${o.priority === 'sos' ? ' — SOS' : ''}`);
  emit('order');
  if (drawerOrderId === o.id) openOrder(o.id, true);
}
function onTelemetry(msg) {
  if (msg.type === 'frame') state.live.frames.set(msg.frame.orderId, msg.frame);
  else if (msg.type === 'route') state.live.routes.set(msg.orderId, msg.route);
  else if (msg.type === 'release') state.live.frames.delete(msg.orderId);
  emit('telemetry');
}

// ======================= ROUTER =======================
let cleanup = null;
function route() {
  const name = (location.hash.replace('#/', '') || 'overview').split('?')[0];
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('active', a.dataset.route === name));
  if (cleanup) { cleanup(); cleanup = null; }
  const view = $('#view');
  view.innerHTML = '';
  const pages = { overview: pageOverview, ops: pageOps, orders: pageOrders, stores: pageStores, users: pageUsers, sos: pageSos };
  cleanup = (pages[name] ?? pageOverview)(view) ?? null;
}
window.addEventListener('hashchange', () => { if (state.me) route(); });

// ======================= TỔNG QUAN =======================
function pageOverview(view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Tổng quan vận hành</h1><div class="muted small" id="genAt"></div></div></div>
    <div class="grid kpis" id="kpis"></div>
    <div class="grid two">
      <div class="card">
        <div class="chart-head"><h2>Đơn 7 ngày qua</h2><button class="btn small ghost" id="toggleTable">Xem bảng</button></div>
        <div class="legend" id="legend"></div>
        <div class="chart" id="chart"></div>
      </div>
      <div class="card"><h2>Cảnh báo cần xử lý</h2><div class="alerts" id="alerts"></div></div>
    </div>`;
  let showTable = false;
  let lastStats = null;
  $('#toggleTable').onclick = () => { showTable = !showTable; $('#toggleTable').textContent = showTable ? 'Xem biểu đồ' : 'Xem bảng'; if (lastStats) renderChart(lastStats.days, showTable); };

  const load = guard(async () => {
    const [s, alerts] = await Promise.all([api('GET', '/api/admin/stats'), api('GET', '/api/admin/alerts')]);
    lastStats = s;
    $('#genAt').textContent = `Cập nhật ${fmtTime(s.generatedAt)} · tự làm mới mỗi 10 giây`;
    const kpi = (label, value, sub = '') => `<div class="card kpi"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    $('#kpis').innerHTML = [
      kpi('Đơn đang mở', s.active.total, `${s.active.sos} SOS · ${s.active.byStatus.requested ?? 0} chờ điều phối`),
      kpi('Nhân viên gara sẵn sàng', s.staff.available, `${s.staff.busy} đang làm đơn · ${s.staff.total} trực tuyến`),
      kpi('Hôm nay', s.today.created, `${s.today.completed} hoàn thành · ${s.today.cancelled} hủy`),
      kpi('Thời gian có xe (P50)', fmtDur(s.week.responseP50S), `P90: ${fmtDur(s.week.responseP90S)} · 7 ngày`),
      kpi('Điều phối (P50)', fmtDur(s.week.assignP50S), `P90: ${fmtDur(s.week.assignP90S)}`),
      kpi('Đạt SLA 30 phút', fmtPct(s.week.slaHitRate), 'tỷ lệ đơn có xe trong 30 phút'),
      kpi('Tỷ lệ hủy', fmtPct(s.week.cancelRate), '7 ngày'),
      kpi('Đánh giá TB', s.week.avgRating ? s.week.avgRating.toFixed(1).replace('.', ',') + ' / 5' : '—', '7 ngày'),
    ].join('');
    renderChart(s.days, showTable);
    $('#alerts').innerHTML = alerts.length
      ? alerts.map(a => `<button class="alert ${a.level}" data-order="${esc(a.orderId ?? '')}"><span class="tag">${a.level === 'critical' ? 'KHẨN' : 'CHÚ Ý'}</span><span>${esc(a.message)}<br><span class="muted small">${ago(a.since)}</span></span></button>`).join('')
      : '<div class="empty">Không có cảnh báo. Mọi đơn đang trong ngưỡng SLA.</div>';
    $('#alerts').querySelectorAll('[data-order]').forEach(b => b.onclick = () => b.dataset.order && openOrder(b.dataset.order));
  });
  load();
  const t = setInterval(load, 10_000);
  return () => clearInterval(t);
}

// Biểu đồ cột chồng: mỗi ngày = tổng đơn tạo, chia theo kết quả (hoàn thành / hủy / đang xử lý)
const SERIES = [
  { key: 'completed', label: 'Hoàn thành', color: 'var(--series-1)' },
  { key: 'cancelled', label: 'Đã hủy', color: 'var(--series-2)' },
  { key: 'open', label: 'Đang xử lý', color: 'var(--series-3)' },
];
function renderChart(days, asTable) {
  const rows = days.map(d => ({ ...d, open: Math.max(0, d.created - d.completed - d.cancelled), label: new Date(d.day + 7 * 3600_000).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }) }));
  $('#legend').innerHTML = SERIES.map(s => `<span><i style="background:${s.color}"></i>${s.label}</span>`).join('');
  const box = $('#chart');
  if (asTable) {
    box.innerHTML = `<table><thead><tr><th>Ngày</th><th>Tổng</th>${SERIES.map(s => `<th>${s.label}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.label)}</td><td class="num">${r.created}</td>${SERIES.map(s => `<td class="num">${r[s.key]}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return;
  }
  const W = 560, H = 220, padL = 30, padB = 26, padT = 18;
  const max = Math.max(4, ...rows.map(r => r.created));
  const nice = Math.ceil(max / 4) * 4;
  const plotH = H - padB - padT;
  const band = (W - padL) / rows.length;
  const bw = Math.min(36, band * 0.56);
  const y = v => padT + plotH - (v / nice) * plotH;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Số đơn cứu hộ 7 ngày qua theo kết quả">`;
  for (let i = 0; i <= 4; i++) {
    const v = (nice / 4) * i;
    svg += `<line class="gridline" x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke-width="1"/><text class="axis" x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  rows.forEach((r, i) => {
    const x = padL + band * i + (band - bw) / 2;
    let acc = 0;
    const segs = SERIES.filter(s => r[s.key] > 0);
    segs.forEach((s, j) => {
      const v = r[s.key];
      const top = y(acc + v), bottom = y(acc);
      const h = Math.max(0, bottom - top - (j > 0 ? 2 : 0));     // khe 2px giữa các đoạn
      const isTop = j === segs.length - 1;
      const rr = isTop ? Math.min(4, h / 2, bw / 2) : 0;
      svg += isTop
        ? `<path d="M${x},${top + h} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${top + h} Z" fill="${s.color}"/>`
        : `<rect x="${x}" y="${top}" width="${bw}" height="${h}" fill="${s.color}"/>`;
      acc += v;
    });
    if (r.created > 0) svg += `<text class="total" x="${x + bw / 2}" y="${y(r.created) - 5}" text-anchor="middle">${r.created}</text>`;
    svg += `<text class="axis" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${esc(r.label)}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${padL + band * i}" y="${padT}" width="${band}" height="${plotH}" fill="transparent"/>`;
  });
  svg += `<line x1="${padL}" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--border)"/></svg><div class="tooltip" hidden></div>`;
  box.innerHTML = svg;
  const tip = $('.tooltip', box);
  box.querySelectorAll('.hit').forEach(h => {
    h.addEventListener('mousemove', (ev) => {
      const r = rows[Number(h.dataset.i)];
      tip.innerHTML = `<b>${esc(r.label)}</b> · ${r.created} đơn` + SERIES.map(s => `<div class="row"><span><i style="background:${s.color}"></i>${s.label}</span><b class="num">${r[s.key]}</b></div>`).join('');
      const b = box.getBoundingClientRect();
      tip.hidden = false;
      tip.style.left = `${Math.min(b.width - 170, ev.clientX - b.left + 12)}px`;
      tip.style.top = `${ev.clientY - b.top - 10}px`;
    });
    h.addEventListener('mouseleave', () => { tip.hidden = true; });
  });
}

// ======================= BẢN ĐỒ ĐIỀU HÀNH =======================
function makeMap(el, center = [105.8342, 21.0278], zoom = 12) {
  if (!window.goongjs || !state.config?.goongMapKey) {
    el.innerHTML = '<div class="map-missing">Chưa cấu hình GOONG_MAP_KEY trên server — bản đồ không hiển thị.<br>Dữ liệu vẫn cập nhật ở danh sách bên cạnh.</div>';
    return null;
  }
  goongjs.accessToken = state.config.goongMapKey;
  const map = new goongjs.Map({ container: el, style: 'https://tiles.goong.io/assets/goong_map_web.json', center, zoom });
  map.addControl(new goongjs.NavigationControl({ showCompass: true }), 'top-right');
  return map;
}
const emptyFC = () => ({ type: 'FeatureCollection', features: [] });

const REPAIRING_ORDER_STATUSES = new Set(['assigned', 'enroute', 'arrived', 'in_service']);

function storeVisualState(s, repairingByStore) {
  const activeOrders = repairingByStore.get(s.id);
  if (activeOrders?.length) {
    return {
      cls: 'repairing',
      label: 'Đang đi sửa',
      detail: `Đơn ${activeOrders.map(o => o.id).join(', ')}`,
      orderId: activeOrders[0].id,
    };
  }
  const active = !!s.active && s.status === 'active'
    && (s.dutyMode === 'schedule' || (s.dutyMode === 'manual' && (s.onDuty ?? 0) > 0));
  if (active) {
    return {
      cls: 'active',
      label: 'Hoạt động',
      detail: s.dutyMode === 'schedule' ? 'Đang trong giờ mở cửa' : `${s.onDuty} nhân viên đang trực`,
      orderId: null,
    };
  }
  const reason = s.status === 'pending' ? 'Chờ duyệt'
    : s.status === 'suspended' || !s.active ? 'Ngừng hoạt động / đã khóa'
    : s.dutyMode === 'paused' ? 'Đang tạm ngưng'
    : s.dutyMode === 'closed' ? 'Ngoài giờ làm việc'
    : 'Chưa có nhân viên trực';
  return { cls: 'inactive', label: 'Không hoạt động', detail: reason, orderId: null };
}

const STORE_PIN_COLOR = { active: '#16a34a', inactive: '#dc2626', repairing: '#6b7280' };

function storePinHtml(s, st) {
  const fill = STORE_PIN_COLOR[st.cls] ?? '#6b7280';
  return `<div class="mk-pin-inner"><span class="mk-store-tag">${esc(s.name)}</span><svg class="mk-store-pin" viewBox="0 0 36 44" aria-hidden="true">
    <path d="M18 1.5C9.4 1.5 2.5 8.4 2.5 17c0 11 13.1 24 14.8 25.7a1 1 0 0 0 1.4 0C20.4 41 33.5 28 33.5 17 33.5 8.4 26.6 1.5 18 1.5z" fill="${fill}" stroke="#ffffff" stroke-width="2.5"/>
    <path d="M22.7 13.3a4.2 4.2 0 0 1-5.5 4.9l-4.6 4.6a1.4 1.4 0 1 1-2-2l4.6-4.6a4.2 4.2 0 0 1 4.9-5.5l-2.3 2.3 1.7 1.7 2.3-2.3a4.2 4.2 0 0 1 .9.9z" fill="#ffffff"/>
  </svg></div>`;
}

function pinBadgeHtml(badge, fill = '#dc2626') {
  return `<div class="mk-pin-inner"><div class="mk-order-pulse"></div><span class="mk-order-tag">${esc(badge)}</span><svg class="mk-order-pin" viewBox="0 0 40 48" aria-hidden="true">
    <path d="M20 1.5C10.3 1.5 2.5 9.3 2.5 19c0 12.2 14.5 26 16.6 27.9a1.3 1.3 0 0 0 1.8 0C23 45 37.5 31.2 37.5 19 37.5 9.3 29.7 1.5 20 1.5z" fill="${fill}" stroke="#ffffff" stroke-width="2.8"/>
    <circle cx="20" cy="18.5" r="8.5" fill="#ffffff"/>
    <path d="M20 13.5v6m0 3.2h.01" stroke="${fill}" stroke-width="2.6" stroke-linecap="round"/>
  </svg></div>`;
}

function orderPinHtml(o) {
  const fill = o.priority === 'sos' ? '#dc2626' : '#ea580c';
  const badge = o.priority === 'sos' ? `SOS · ${o.id}` : `Cứu hộ · ${o.id}`;
  return pinBadgeHtml(badge, fill);
}

function pageOps(view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Bản đồ điều hành</h1><div class="muted small">Điểm gara trong cơ sở dữ liệu, đơn cứu hộ và xe đang chạy — cập nhật trực tiếp</div></div></div>
    <div class="ops">
      <div class="ops-map-col">
        <div class="map-tools">
          <label style="display:flex;flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="autoFocus" style="width:auto" ${state.autoFocusOrder ? 'checked' : ''}> Tự phóng tới đơn mới</label>
          <button type="button" class="btn small" id="fitAll">Toàn cảnh</button>
          <label style="display:flex;flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="heat" style="width:auto"> Bản đồ nhiệt sự cố 30 ngày</label>
          <span class="chip store-active">Hoạt động</span>
          <span class="chip store-inactive">Không hoạt động</span>
          <span class="chip store-repairing">Đang đi sửa</span>
          <span class="chip" style="background:var(--critical-bg);color:var(--critical)">Đơn cứu hộ</span>
        </div>
        <div class="map" id="opsMap"></div>
      </div>
      <div class="side-list" id="opsList"></div>
    </div>`;
  const mapEl = $('#opsMap');
  const map = makeMap(mapEl);
  const ro = map && window.ResizeObserver ? new ResizeObserver(() => map.resize()) : null;
  if (ro && mapEl) ro.observe(mapEl);
  if (map) requestAnimationFrame(() => map.resize());
  const markers = { store: new Map(), staff: new Map(), order: new Map(), veh: new Map() };
  let mapLoaded = false;
  let focusedOrderId = null;
  let orderPopup = null;
  let storePopup = null;
  // XE TẢI CỨU HỘ 3D (towtruck3d.js — cùng mô hình với app). Three.js tải song song: chưa xong / WebGL lỗi → mũi tên 2D.
  let truck3d = null;
  const use3d = () => !!(truck3d && truck3d.ready());
  const tryTruck = () => {
    if (truck3d || !map || !map.loaded() || !window.THREE || !window.ResQTruck3D) return;
    try { truck3d = ResQTruck3D.attach(map, goongjs, THREE, { px: 56, id: 'ops-trucks', onError: () => render() }); } catch { truck3d = null; }
  };
  const truckTimer = setInterval(() => { tryTruck(); if (truck3d) { clearInterval(truckTimer); render(); } }, 500);

  const loadStores = async () => {
    const stores = await api('GET', '/api/admin/stores');
    state.live.stores = new Map(stores.map(s => [s.id, s]));
  };

  const load = guard(async () => {
    const [live] = await Promise.all([api('GET', '/api/admin/live'), loadStores()]);
    state.live.orders = new Map(live.orders.map(o => [o.id, o]));
    state.live.presences = new Map(live.presences.map(p => [p.userId, p]));
    for (const m of live.telemetry) onTelemetry(m);
    render();
  });

  function syncMarkers(kind, items, keyOf, build, posOf, onClickOf, anchor = 'center') {
    if (!map) return;
    const seen = new Set();
    for (const it of items) {
      const k = keyOf(it); seen.add(k);
      const fresh = build(it);
      let mk = markers[kind].get(k);
      if (!mk) {
        fresh.dataset.sig = fresh.innerHTML;
        mk = new goongjs.Marker({ element: fresh, anchor }).setLngLat(posOf(it)).addTo(map);
        markers[kind].set(k, mk);
      } else {
        mk.setLngLat(posOf(it));
        const el = mk.getElement();
        // Giữ nguyên class định vị của Goong/Mapbox (mapboxgl-marker*) để marker luôn bám cứng vào tọa độ khi zoom/pan.
        const keep = [...el.classList].filter(c => c.startsWith('mapboxgl-') || c.startsWith('goongjs-'));
        el.className = [...keep, ...fresh.classList].join(' ');
        if (el.dataset.sig !== fresh.innerHTML) {
          el.innerHTML = fresh.innerHTML;
          el.dataset.sig = fresh.innerHTML;
        }
        if (el.title !== fresh.title) el.title = fresh.title;
      }
      mk.getElement().onclick = onClickOf ? (e) => { e.stopPropagation(); onClickOf(it); } : null;
    }
    for (const [k, mk] of markers[kind]) if (!seen.has(k)) { mk.remove(); markers[kind].delete(k); }
  }

  function showStorePopup(s, st) {
    if (!map || !Array.isArray(s.pos) || !validLngLatPair(s.pos[0], s.pos[1])) return;
    storePopup?.remove();
    const wrap = document.createElement('div');
    wrap.className = 'map-popup';
    wrap.innerHTML = `
      <div><b>${esc(s.name)}</b></div>
      <div style="margin:4px 0"><span class="chip store-${st.cls}">${esc(st.label)}</span></div>
      <div>${esc(st.detail)}</div>
      <div style="color:#4b5563;margin-top:4px">${esc(s.address || 'Chưa có địa chỉ')}${s.phone ? ` · ${esc(s.phone)}` : ''}</div>
      ${st.orderId ? `<button type="button" class="btn" data-open-order="${esc(st.orderId)}">Xem đơn ${esc(st.orderId)}</button>` : ''}`;
    const btn = wrap.querySelector('[data-open-order]');
    if (btn) btn.onclick = () => openOrder(btn.dataset.openOrder);
    storePopup = new goongjs.Popup({ offset: [0, -48], closeButton: true }).setLngLat(s.pos).setDOMContent(wrap).addTo(map);
  }

  function focusOrder(o, { openPopup = true } = {}) {
    if (!o || !validLngLatPair(o.location?.lng, o.location?.lat)) return;
    focusedOrderId = o.id;
    $('#opsList')?.querySelectorAll('.order-card').forEach(c => c.classList.toggle('focused', c.dataset.id === o.id));
    for (const [id, mk] of markers.order) mk.getElement().classList.toggle('focused', id === o.id);
    if (!map || !mapLoaded) return;
    map.flyTo({ center: [o.location.lng, o.location.lat], zoom: Math.max(map.getZoom(), 15.5), speed: 1.35, essential: true });
    if (openPopup) {
      orderPopup?.remove();
      const wrap = document.createElement('div');
      wrap.className = 'map-popup';
      wrap.innerHTML = `
        <div><b>${esc(o.id)}</b> ${statusChip(o.status)} ${sosChip(o)}</div>
        <div style="margin-top:3px">${esc(ISSUE[o.issue] ?? o.issue)} · ${esc(o.customer.name)}</div>
        <div style="color:#4b5563;margin-top:3px">${esc(o.address || `${o.location.lat.toFixed(5)}, ${o.location.lng.toFixed(5)}`)}</div>
        <button type="button" class="btn" data-detail="1">Chi tiết / Điều phối</button>`;
      wrap.querySelector('[data-detail]').onclick = () => openOrder(o.id);
      orderPopup = new goongjs.Popup({ offset: [0, -54], closeButton: true }).setLngLat([o.location.lng, o.location.lat]).setDOMContent(wrap).addTo(map);
    }
  }

  function render() {
    const orders = [...state.live.orders.values()].sort((a, b) => (b.priority === 'sos') - (a.priority === 'sos') || a.createdAt - b.createdAt);
    const busy = new Set(orders.map(o => o.staff?.id).filter(Boolean));
    const repairingByStore = new Map();
    for (const o of orders) {
      if (o.store?.id && REPAIRING_ORDER_STATUSES.has(o.status)) {
        const list = repairingByStore.get(o.store.id) ?? [];
        list.push(o);
        repairingByStore.set(o.store.id, list);
      }
    }

    $('#opsList').innerHTML = orders.length ? orders.map(o => {
      const f = state.live.frames.get(o.id);
      return `<div class="order-card ${o.priority === 'sos' ? 'sos' : ''} ${o.id === focusedOrderId ? 'focused' : ''}" data-id="${esc(o.id)}">
        <div class="top"><b class="mono">${esc(o.id)}</b>${statusChip(o.status)}</div>
        <div>${sosChip(o)} ${virtualChip(o)} ${esc(ISSUE[o.issue] ?? o.issue)} · ${esc(o.customer.name)}</div>
        ${o.store ? `<div class="small">Gara ReFix: ${esc(o.store.name)}</div>` : ''}
        <div class="muted small">${esc(o.address || `${o.location.lat.toFixed(5)}, ${o.location.lng.toFixed(5)}`)}</div>
        <div class="small">${o.staff ? `Gara: ${esc(o.staff.unit || o.staff.name)} · ${esc(o.staff.name)} (${esc(o.staff.vehiclePlate)})` : '<b style="color:var(--critical)">Chưa có gara nhận</b>'}${f ? ` · còn ${fmtDist(f.remainingM)}, ~${Math.max(1, Math.round(f.etaS / 60))} phút` : ''}</div>
        ${o.hold ? `<div class="small" style="color:var(--warning)">⚠ ${esc(o.hold.message)}</div>` : ''}
        <div class="muted small">Tạo ${ago(o.createdAt)}</div></div>`;
    }).join('') : '<div class="empty card">Không có đơn nào đang mở.</div>';
    $('#opsList').querySelectorAll('.order-card').forEach(c => c.onclick = () => {
      const o = state.live.orders.get(c.dataset.id);
      if (o) focusOrder(o);
      openOrder(c.dataset.id);
    });
    if (!map) return;

    const validStores = [...state.live.stores.values()].filter(s => Array.isArray(s.pos) && validLngLatPair(s.pos[0], s.pos[1]));
    syncMarkers(
      'store',
      validStores,
      s => s.id,
      s => {
        const st = storeVisualState(s, repairingByStore);
        const e = document.createElement('div');
        e.className = `mk-store ${st.cls}`;
        e.innerHTML = storePinHtml(s, st);
        e.title = `${s.name} · ${st.label} (${st.detail})`;
        return e;
      },
      s => s.pos,
      s => showStorePopup(s, storeVisualState(s, repairingByStore)),
      'bottom',
    );

    const validOrders = orders.filter(o => validLngLatPair(o.location?.lng, o.location?.lat));
    syncMarkers(
      'order',
      validOrders,
      o => o.id,
      o => {
        const e = document.createElement('div');
        e.className = `mk-order ${o.priority === 'sos' ? 'sos' : ''} ${o.id === focusedOrderId ? 'focused' : ''}`;
        e.innerHTML = orderPinHtml(o);
        e.title = `${o.id} · ${STATUS[o.status]}`;
        return e;
      },
      o => [o.location.lng, o.location.lat],
      o => { focusOrder(o); openOrder(o.id); },
      'bottom',
    );

    const now = Date.now();
    // nhân viên gara đang có xe chạy trực tiếp đã hiện bằng mũi tên xe → không vẽ thêm chấm vị trí
    const driving = new Set([...state.live.frames.keys()].map(id => state.live.orders.get(id)?.staff?.id).filter(Boolean));
    syncMarkers('staff', [...state.live.presences.values()].filter(p => !driving.has(p.userId) && Array.isArray(p.pos) && validLngLatPair(p.pos[0], p.pos[1])), p => p.userId, p => {
      const e = document.createElement('div');
      const stale = now - p.updatedAt > 5 * 60_000;
      e.className = `mk-staff ${stale ? 'stale' : busy.has(p.userId) ? 'busy' : p.available ? 'available' : 'stale'}`;
      e.textContent = (p.name || '?').trim().split(/\s+/).pop()[0] ?? '?';
      e.title = `${p.name} · ${p.available ? 'sẵn sàng' : 'tắt nhận đơn'} · ${ago(p.updatedAt)}`;
      return e;
    }, p => p.pos);
    const frames = [...state.live.frames.values()];
    if (use3d()) {
      for (const f of frames) truck3d.setPose(f.orderId, f.pos, f.heading, state.live.orders.get(f.orderId)?.priority === 'sos' ? 'alert' : 'normal', 600);
      const live = new Set(frames.map(f => f.orderId));
      for (const id of truck3d.ids()) if (!live.has(id)) truck3d.remove(id);
    }
    syncMarkers('veh', frames, f => f.orderId, f => {
      const e = document.createElement('div'); e.className = use3d() ? 'mk-veh is3d' : 'mk-veh'; e.title = `${f.simulated ? 'XE ẢO · ' : ''}Xe đơn ${f.orderId} · ${f.speedMps != null ? Math.round(f.speedMps * 3.6) + ' km/h' : ''}${f.timeScale ? ` · tua nhanh ×${f.timeScale}` : ''}`;
      e.innerHTML = `<span style="transform:rotate(${f.heading ?? 0}deg)"></span>`; return e;
    }, f => f.pos, f => openOrder(f.orderId));
    const src = map.getSource('routes');
    if (src) src.setData({ type: 'FeatureCollection', features: [...state.live.routes.entries()].filter(([id]) => state.live.orders.has(id)).map(([id, r]) => ({ type: 'Feature', properties: { id }, geometry: { type: 'LineString', coordinates: r.coords } })) });

    if (mapLoaded && state.pendingFocus) {
      const { id, force } = state.pendingFocus;
      const target = state.live.orders.get(id);
      if (target) {
        state.pendingFocus = null;
        if ((force || state.autoFocusOrder) && validLngLatPair(target.location?.lng, target.location?.lat)) {
          focusOrder(target);
        }
      }
    }
  }

  $('#autoFocus').onchange = (e) => { state.autoFocusOrder = e.target.checked; };
  $('#fitAll').onclick = () => {
    if (!map) return;
    const pts = [];
    for (const s of state.live.stores.values()) if (Array.isArray(s.pos) && validLngLatPair(s.pos[0], s.pos[1])) pts.push(s.pos);
    for (const o of state.live.orders.values()) if (validLngLatPair(o.location?.lng, o.location?.lat)) pts.push([o.location.lng, o.location.lat]);
    if (pts.length >= 2) {
      const b = new goongjs.LngLatBounds();
      pts.forEach(p => b.extend(p));
      map.fitBounds(b, { padding: 60, maxZoom: 15, duration: 700 });
    } else if (pts.length === 1) {
      map.flyTo({ center: pts[0], zoom: 14.5, essential: true });
    } else {
      map.flyTo({ center: [105.8342, 21.0278], zoom: 12, essential: true });
    }
  };

  if (map) map.on('load', () => {
    mapLoaded = true;
    map.resize();
    map.addSource('routes', { type: 'geojson', data: emptyFC() });
    map.addLayer({ id: 'routes-casing', type: 'line', source: 'routes', paint: { 'line-color': '#ffffff', 'line-width': 7 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'routes', type: 'line', source: 'routes', paint: { 'line-color': '#2a78d6', 'line-width': 4 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addSource('heat', { type: 'geojson', data: emptyFC() });
    map.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', layout: { visibility: 'none' }, paint: { 'heatmap-radius': 28, 'heatmap-opacity': 0.75, 'heatmap-weight': ['case', ['==', ['get', 'priority'], 'sos'], 2, 1] } });
    render();
  });
  $('#heat').onchange = guard(async (e) => {
    if (!map) return;
    if (e.target.checked) {
      const pts = await api('GET', '/api/admin/heatmap?days=30');
      map.getSource('heat')?.setData({ type: 'FeatureCollection', features: pts.map(p => ({ type: 'Feature', properties: { priority: p.priority }, geometry: { type: 'Point', coordinates: p.pos } })) });
    }
    map.setLayoutProperty('heat', 'visibility', e.target.checked ? 'visible' : 'none');
  });

  const onLive = () => render();
  listeners.add(onLive);
  load();
  const tick = setInterval(() => {
    loadStores().then(render).catch(() => render());
  }, 15_000);        // làm mới trạng thái gara + nhãn thời gian / màu mất tín hiệu
  return () => {
    listeners.delete(onLive);
    clearInterval(tick);
    clearInterval(truckTimer);
    ro?.disconnect();
    orderPopup?.remove();
    storePopup?.remove();
    truck3d?.clear();
    map?.remove();
  };
}

// ======================= ĐƠN CỨU HỘ =======================
function pageOrders(view) {
  let offset = 0;
  const limit = 25;
  view.innerHTML = `
    <div class="page-head"><div><h1>Đơn cứu hộ</h1><div class="muted small">Ưu tiên SOS lên đầu · bấm vào đơn để xem / điều phối</div></div>
      <button class="btn primary" id="newOrder">+ Tạo đơn hộ khách (tổng đài)</button></div>
    <div class="toolbar">
      <input id="q" placeholder="Tìm mã đơn, tên / SĐT khách, biển số, địa chỉ" />
      <select id="st"><option value="">Mọi trạng thái</option><option value="active">Đang mở</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Mã</th><th>Trạng thái</th><th>Khách</th><th>Sự cố</th><th>Gara</th><th>Địa chỉ</th><th>Tạo lúc</th></tr></thead><tbody id="rows"></tbody></table></div>
    <div class="pager"><span class="muted small" id="pageInfo"></span><button class="btn small" id="prev">‹ Trước</button><button class="btn small" id="next">Sau ›</button></div>`;
  const load = guard(async () => {
    const st = $('#st').value;
    const qs = new URLSearchParams({ limit, offset, ...(st === 'active' ? { active: '1' } : st ? { status: st } : {}), ...($('#q').value ? { q: $('#q').value } : {}) });
    const { items, total } = await api('GET', `/api/admin/orders?${qs}`);
    $('#rows').innerHTML = items.length ? items.map(o => `<tr data-id="${esc(o.id)}">
      <td class="mono">${esc(o.id)}</td><td>${statusChip(o.status)} ${sosChip(o)}</td>
      <td>${esc(o.customer.name)}<div class="muted small">${esc(o.customer.phone)}</div></td>
      <td>${esc(ISSUE[o.issue] ?? o.issue)}<div class="muted small mono">${esc(o.vehiclePlate)}</div></td>
      <td>${o.staff ? esc(o.staff.name) : '<span class="muted">—</span>'}</td>
      <td class="small">${esc(o.address || '—')}</td><td class="small">${fmtTime(o.createdAt)}</td></tr>`).join('')
      : '<tr><td colspan="7" class="empty">Không có đơn phù hợp.</td></tr>';
    $('#rows').querySelectorAll('tr[data-id]').forEach(r => r.onclick = () => openOrder(r.dataset.id));
    $('#pageInfo').textContent = total ? `${offset + 1}–${Math.min(offset + limit, total)} / ${total}` : '';
    $('#prev').disabled = offset === 0; $('#next').disabled = offset + limit >= total;
  });
  let deb;
  $('#q').oninput = () => { clearTimeout(deb); deb = setTimeout(() => { offset = 0; load(); }, 300); };
  $('#st').onchange = () => { offset = 0; load(); };
  $('#prev').onclick = () => { offset = Math.max(0, offset - limit); load(); };
  $('#next').onclick = () => { offset += limit; load(); };
  $('#newOrder').onclick = guard(newOrderModal);
  const onLive = (w) => { if (w === 'order') load(); };
  listeners.add(onLive);
  load();
  return () => listeners.delete(onLive);
}

async function newOrderModal() {
  const { items } = await api('GET', '/api/admin/users?role=customer&limit=200');
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog" id="f">
    <h2>Tạo đơn hộ khách</h2>
    <p class="muted small">Dùng khi khách gọi tổng đài (không có app, hết pin, không biết dùng). Hỏi khách mốc địa điểm, có người bị thương không.</p>
    <label>Khách hàng<select name="customerId" required>${items.map(u => `<option value="${u.id}">${esc(u.name)} · ${esc(u.phone)}</option>`).join('')}</select></label>
    <div class="row2"><label>Vĩ độ (lat)<input name="lat" required inputmode="decimal" placeholder="21.0020"></label><label>Kinh độ (lng)<input name="lng" required inputmode="decimal" placeholder="105.8157"></label></div>
    <label>Địa chỉ / mốc nhận biết<input name="address" maxlength="300"></label>
    <div class="row2"><label>Sự cố<select name="issue">${Object.entries(ISSUE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Có người bị thương?<select name="injured"><option value="false">Không</option><option value="true">CÓ — ưu tiên SOS</option></select></label></div>
    <label>Ghi chú<textarea name="note" rows="2" maxlength="1000"></textarea></label>
    <p class="error" id="ferr"></p>
    <div class="actions"><button class="btn primary" value="ok">Tạo đơn & điều phối</button><button class="btn" value="cancel" formnovalidate>Hủy</button></div></form>`;
  dlg.showModal();
  $('#f', dlg).onsubmit = async (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const injured = f.get('injured') === 'true';
      const o = await api('POST', '/api/admin/orders', {
        customerId: Number(f.get('customerId')), lat: Number(f.get('lat')), lng: Number(f.get('lng')), address: f.get('address'),
        issue: f.get('issue'), injured, priority: injured ? 'sos' : 'normal', note: f.get('note'),
      });
      dlg.close(); toast(`Đã tạo ${o.id} — ${STATUS[o.status]}`); openOrder(o.id);
    } catch (err) { $('#ferr', dlg).textContent = err.message; }
  };
}

let drawerOrderId = null;
let drawerMap = null;
async function openOrder(id, refresh = false) {
  try {
    const { order: o, events, track } = await api('GET', `/api/admin/orders/${encodeURIComponent(id)}`);
    drawerOrderId = o.id;
    const d = $('#drawer');
    const active = !['completed', 'cancelled'].includes(o.status);
    d.hidden = false;
    d.innerHTML = `
      <div class="head"><div><h1 class="mono">${esc(o.id)}</h1><div>${statusChip(o.status)} ${sosChip(o)} ${virtualChip(o)}</div></div><button class="btn ghost" id="closeDrawer" aria-label="Đóng">✕</button></div>
      ${o.hold && o.status === 'requested' ? `<div class="hold"><b>Chưa tự giao</b> — ${esc(o.hold.message)}${o.hold.best ? `<div class="small">Gợi ý: <b>${esc(o.hold.best.name)}</b> · ${fmtDist(o.hold.best.distanceM)} · ~${o.hold.best.etaMin} phút</div>` : ''}</div>` : ''}
      ${o.injured ? '<div class="alert critical"><span class="tag">AN TOÀN</span><span>Có người bị thương: xác nhận đã gọi 115 / hướng dẫn khách sơ cứu, không di chuyển nạn nhân.</span></div>' : ''}
      <dl class="kv">
        <dt>Khách</dt><dd>${esc(o.customer.name)} · <a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></dd>
        <dt>Sự cố</dt><dd>${esc(ISSUE[o.issue] ?? o.issue)} · <span class="mono">${esc(o.vehiclePlate)}</span></dd>
        <dt>Vị trí</dt><dd>${esc(o.address || '—')}<div class="muted small mono">${o.location.lat.toFixed(6)}, ${o.location.lng.toFixed(6)}${o.location.accuracyM != null ? ` · sai số ±${Math.round(o.location.accuracyM)} m` : ''}</div></dd>
        <dt>Ghi chú</dt><dd>${esc(o.note || '—')}</dd>
        ${o.requestedStore ? `<dt>Khách chọn</dt><dd><b>${esc(o.requestedStore.name)}</b> <span class="chip">đối tác</span>${o.store && o.store.id !== o.requestedStore.id ? ' <span class="chip off">khác gara được giao — xem nhật ký</span>' : ''}</dd>` : o.place ? `<dt>Khách chọn</dt><dd><b>${esc(o.place.name)}</b> <span class="muted small">(chưa là đối tác — không nhận đơn qua app)</span></dd>` : ''}
        ${o.store ? `<dt>Gara được giao</dt><dd>${storeLine(o)}${o.virtualDrive ? '<div class="muted small">Chế độ demo: server lái xe ảo từ ĐÚNG gara này theo tuyến Goong thật (~48–90 giây).</div>' : ''}</dd>` : ''}
        <dt>Gara</dt><dd>${o.staff ? `${esc(o.staff.name)} · ${esc(o.staff.vehiclePlate)} · <a href="tel:${esc(o.staff.phone)}">${esc(o.staff.phone)}</a>` : '<span class="muted">Chưa điều phối</span>'}</dd>
        ${o.cancelReason ? `<dt>Lý do hủy</dt><dd>${esc(o.cancelReason)}</dd>` : ''}
        ${o.rating ? `<dt>Đánh giá</dt><dd>${'★'.repeat(o.rating)}${'☆'.repeat(5 - o.rating)}</dd>` : ''}
      </dl>
      <div class="actions">
        ${active && validLngLatPair(o.location?.lng, o.location?.lat) ? '<button class="btn" id="aFocusMap">📍 Xem trên bản đồ</button>' : ''}
        ${active && ['requested', 'assigned'].includes(o.status) ? '<button class="btn primary" id="aAssign">Điều phối gara…</button>' : ''}
        ${active && ['assigned', 'enroute'].includes(o.status) ? '<button class="btn" id="aUnassign">Rút đơn khỏi gara</button>' : ''}
        ${o.status === 'arrived' ? '<button class="btn" id="aStart">Bắt đầu hỗ trợ</button>' : ''}
        ${o.status === 'in_service' ? '<button class="btn" id="aComplete">Hoàn thành</button>' : ''}
        ${active ? '<button class="btn" id="aEdit">Sửa</button><button class="btn danger" id="aCancel">Hủy đơn</button>' : ''}
        ${o.status === 'cancelled' ? '<button class="btn danger" id="aDelete">Xóa đơn</button>' : ''}
      </div>
      <div id="cands"></div>
      <div id="nearPlaces"></div>
      <div><h2>Hành trình xe ${track.length ? `<span class="muted small">(${track.length} điểm, lưu mỗi 10 giây)</span>` : ''}</h2><div class="mini-map" id="miniMap"></div></div>
      <div><h2>Nhật ký</h2><ul class="timeline">${events.map(e => `<li><b>${esc(EVENT[e.type] ?? e.type)}</b> <span class="muted small">· ${fmtTime(e.at)} · ${esc(ACTOR[e.actorRole] ?? e.actorRole)}</span>${e.data?.reason ? `<div class="muted small">${esc(e.data.reason)}</div>` : ''}${e.data?.message ? `<div class="muted small">${esc(e.data.message)}</div>` : ''}${e.data?.to ? `<div class="muted small">${esc(e.data.from ?? '—')} → ${esc(e.data.to)}</div>` : ''}${e.data?.staffName ? `<div class="muted small">→ ${esc(e.data.staffName)}${e.data.storeName ? ` · xuất phát từ ${esc(e.data.storeName)}` : ''}${e.data.virtualDrive ? ' · xe ảo' : ''}</div>` : ''}</li>`).join('')}</ul></div>`;
    $('#closeDrawer').onclick = closeDrawer;
    const act = (sel, fn) => { const b = $(sel, d); if (b) b.onclick = guard(fn); };
    act('#aFocusMap', () => {
      state.pendingFocus = { id: o.id, force: true };
      if ((location.hash.replace('#/', '') || 'overview').split('?')[0] === 'ops') emit('order');
      else location.hash = '#/ops';
    });
    act('#aAssign', () => showStoreOptions(o));
    act('#aUnassign', async () => { const r = prompt('Lý do rút đơn (xe hỏng, gara mất liên lạc…)'); if (r === null) return; await api('POST', `/api/admin/orders/${o.id}/unassign`, { reason: r }); toast('Đã đưa đơn về hàng chờ'); });
    act('#aStart', async () => { await api('POST', `/api/orders/${o.id}/start`); });
    act('#aComplete', async () => { await api('POST', `/api/orders/${o.id}/complete`, { note: 'Điều phối xác nhận hoàn thành' }); });
    act('#aCancel', async () => { const r = prompt('Lý do hủy đơn'); if (r === null) return; await api('POST', `/api/orders/${o.id}/cancel`, { reason: r }); toast('Đã hủy đơn'); });
    act('#aDelete', async () => { if (!confirm(`Xóa vĩnh viễn đơn ${o.id}?`)) return; await api('DELETE', `/api/admin/orders/${o.id}`); closeDrawer(); toast('Đã xóa đơn'); emit('order'); });
    act('#aEdit', () => editOrderModal(o));
    if (active) loadNearPlaces(o);

    if (!refresh || !drawerMap) {
      drawerMap?.remove();
      drawerMap = makeMap($('#miniMap'), [o.location.lng, o.location.lat], 14);
      if (drawerMap) drawerMap.on('load', () => {
        new goongjs.Marker({ color: o.priority === 'sos' ? '#c81e1e' : '#eb6834' }).setLngLat([o.location.lng, o.location.lat]).addTo(drawerMap);
        if (track.length >= 2) {
          drawerMap.addSource('trk', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: track.map(p => p.pos) } } });
          drawerMap.addLayer({ id: 'trk', type: 'line', source: 'trk', paint: { 'line-color': '#2a78d6', 'line-width': 4 }, layout: { 'line-cap': 'round' } });
          const b = new goongjs.LngLatBounds();
          [...track.map(p => p.pos), [o.location.lng, o.location.lat]].forEach(p => b.extend(p));
          drawerMap.fitBounds(b, { padding: 30, maxZoom: 16, duration: 0 });
        }
      });
    }
  } catch (e) { toast(e.message, true); }
}
/** Gara phù hợp nhất quanh vị trí khách (cùng thuật toán xếp hạng của app). */
async function loadNearPlaces(o) {
  const box = $('#nearPlaces');
  if (!box) return;
  try {
    const { items } = await api('GET', `/api/admin/orders/${encodeURIComponent(o.id)}/places`);
    if (!items.length) { box.innerHTML = '<h2>Gara gần khách</h2><div class="empty">Chưa có dữ liệu gara quanh vị trí này.</div>'; return; }
    box.innerHTML = '<h2>Gara phù hợp gần khách</h2>' + items.slice(0, 5).map((p, i) => `
      <div class="cand">
        <div style="display:flex;gap:10px;align-items:flex-start">
          ${p.images[0] ? `<img src="${esc(p.images[0])}" alt="" style="width:64px;height:48px;object-fit:cover;border-radius:6px">` : ''}
          <div><b>${i + 1}. ${esc(p.name)}</b>${p.trust === 'low' ? ' <span class="chip off">chưa xác minh</span>' : ''}
          <div class="muted small">${esc(p.reasons.join(' · '))}</div>
          <div class="muted small">${esc(p.address)}</div></div>
        </div>
        ${p.phone ? `<a class="btn small" href="tel:${esc(p.phone)}">Gọi</a>` : ''}
      </div>`).join('');
  } catch (e) {
    box.innerHTML = `<div class="muted small">Không tải được gara gần khách: ${esc(e.message)}</div>`;
  }
}

function closeDrawer() { $('#drawer').hidden = true; drawerOrderId = null; drawerMap?.remove(); drawerMap = null; }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#drawer').hidden && !$('#modal').open) closeDrawer(); });

async function showCandidates(o) {
  const box = $('#cands');
  box.innerHTML = '<div class="muted small">Đang tính nhân viên gara phù hợp…</div>';
  const cands = await api('GET', `/api/admin/orders/${o.id}/candidates`);
  box.innerHTML = `<h2>Nhân viên gara đề xuất</h2>` + (cands.length ? cands.map(c => `<div class="cand"><div><b>${esc(c.name)}</b>${c.declined ? ' <span class="chip off">đã từ chối / hết giờ</span>' : ''}<div class="muted small">cách ${fmtDist(c.distanceM)} · ETA ~${Math.max(1, Math.round(c.etaS / 60))} phút ${c.etaSource === 'goong' ? '(Goong, đường thật)' : '(ước lượng)'} · vị trí ${c.presenceAgeS} giây trước</div></div><button class="btn small primary" data-id="${c.staffId}">${c.declined ? 'Giao lại' : 'Giao'}</button></div>`).join('')
    : '<div class="empty">Không có nhân viên gara sẵn sàng trong bán kính 30 km (đang bận, tắt nhận đơn hoặc mất tín hiệu). Demo bị kẹt? Bấm <b>Đặt lại demo</b> ở thanh bên.</div>');
  box.querySelectorAll('button[data-id]').forEach(b => b.onclick = guard(async () => {
    await api('POST', `/api/admin/orders/${o.id}/assign`, { staffId: Number(b.dataset.id) });
    toast('Đã giao đơn — chờ gara nhận (90 giây)');
  }));
}

/** Gara cho đơn: đủ điều kiện? trong cam kết ETA? — giao vượt điều kiện bắt buộc lý do (ghi nhật ký). */
async function showStoreOptions(o) {
  const box = $('#cands');
  box.innerHTML = '<div class="muted small">Đang đánh giá các gara…</div>';
  const opts = await api('GET', `/api/admin/orders/${o.id}/stores`);
  box.innerHTML = '<h2>Gara phù hợp</h2>' + (opts.length ? opts.map(x => `<div class="opt">
      <div><b>${esc(x.name)}</b> ${x.requested ? '<span class="chip">khách chọn</span>' : ''}
        ${x.eligible ? (x.withinCommitment ? '<span class="chip completed">đủ điều kiện</span>' : '<span class="chip off">ngoài vùng phủ</span>') : '<span class="chip off">chưa đủ điều kiện</span>'}
        <div class="muted small">${esc(x.distanceText)} · ETA ~${esc(x.etaText)} · ${x.onDuty} người đang trực · ${x.open === 'closed' ? 'đang đóng cửa' : x.open === 'unknown' ? 'chưa khai giờ mở cửa' : 'đang mở'}</div>
        ${x.problems.length ? `<div class="small why">${esc(x.problems.join(' · '))}</div>` : ''}
      </div>
      <button class="btn small ${x.overrideReason ? '' : 'primary'}" data-id="${esc(x.storeId)}" ${x.staffId ? '' : 'disabled'}>${x.overrideReason ? 'Giao (cần lý do)' : 'Giao'}</button>
    </div>`).join('') : '<div class="empty">Chưa có gara đối tác nào đang hoạt động. Duyệt gara ở trang "Gara đối tác".</div>');
  box.querySelectorAll('button[data-id]').forEach(b => b.onclick = guard(async () => {
    const x = opts.find(y => y.storeId === b.dataset.id);
    let reason;
    if (x.overrideReason) {
      reason = prompt(`Giao vượt điều kiện: ${x.overrideReason}\n\nLý do (ghi vào nhật ký, khách sẽ thấy gara mới):`);
      if (!reason) return;
    }
    await api('POST', `/api/admin/orders/${o.id}/assign`, { storeId: x.storeId, reason });
    toast(`Đã giao cho ${x.name} — chờ nhân viên nhận (90 giây)`);
  }));
}

// ======================= GARA ĐỐI TÁC =======================
function pageStores(view) {
  view.innerHTML = `
    <div class="page-head"><div><h1>Gara đối tác</h1><div class="muted small">Gara là đơn vị được điều phối. Địa chỉ do gara tự sửa phải được duyệt trước khi dùng để tính khoảng cách.</div></div></div>
    <div id="tierQueue"></div>
    <div class="table-wrap"><table><thead><tr><th>Gara</th><th>Trạng thái</th><th>Cấp bậc</th><th>Địa chỉ (dùng để điều phối)</th><th>Dịch vụ · giờ mở cửa</th><th>Ảnh</th><th>Nhận đơn</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>`;
  const load = guard(async () => {
    const [list, tiers] = await Promise.all([api('GET', '/api/admin/stores'), api('GET', '/api/admin/store-plans').catch(() => null)]);
    renderTierQueue(tiers, load);
    $('#rows').innerHTML = list.length ? list.map(x => `<tr data-id="${esc(x.id)}">
      <td><b>${esc(x.name)}</b>${x.parentName ? `<div class="muted small">Chi nhánh của ${esc(x.parentName)}</div>` : ''}<div class="muted small">${esc(x.phone || '')}${x.email ? ' · ' + esc(x.email) : ''}</div>${x.ownerEmail ? `<div class="muted small">Chủ: ${esc(x.ownerName || '')}${x.ownerUsername ? ` · @${esc(x.ownerUsername)}` : ''}${x.ownerPhone ? ` · ${esc(x.ownerPhone)}` : ''} · ${esc(x.ownerEmail)}</div>` : ''}</td>
      <td><span class="chip ${x.status === 'active' ? 'completed' : 'off'}">${esc(STORE_STATUS[x.status] ?? x.status)}</span>${x.verifiedBy ? `<div class="muted small">duyệt: ${esc(x.verifiedBy === 'demo-auto' ? 'tự duyệt (chế độ demo)' : x.verifiedBy)}</div>` : ''}</td>
      <td class="small">${tierCell(x.planInfo)}<div><button class="btn small" data-act="tier">Cấp bậc…</button></div></td>
      <td class="small">${esc(x.address)}<div class="muted mono">${x.pos[1].toFixed(5)}, ${x.pos[0].toFixed(5)}</div>
        ${x.pending ? `<div class="pending-addr"><b>Chờ xác minh:</b> ${esc(x.pending.address)}<div class="muted mono">${x.pending.pos[1].toFixed(5)}, ${x.pending.pos[0].toFixed(5)} · cách địa chỉ cũ ${fmtDist(distM(x.pos, x.pending.pos))}</div>
          <button class="btn small primary" data-act="approve">Duyệt địa chỉ mới</button> <button class="btn small" data-act="reject">Từ chối</button></div>` : ''}</td>
      <td class="small">${(x.services || []).map(k => esc(SERVICE[k] ?? k)).join(', ') || '—'}<div class="muted">${(x.hoursLines || []).slice(0, 2).map(esc).join('<br>') || 'chưa khai giờ mở cửa'}</div></td>
      <td><div class="thumbs">${(x.images || []).slice(0, 3).map(i => `<figure><img src="${esc(i.url)}" alt=""><figcaption>${esc(i.source === 'store' ? 'cửa hàng' : 'Google')}</figcaption></figure>`).join('') || '<span class="muted small">—</span>'}</div></td>
      <td class="small">${DUTY[x.dutyMode] ?? ''}${x.dutyMode === 'paused' && x.pausedUntil ? ` tới ${fmtTime(x.pausedUntil)}` : ''}<div class="muted">${x.staffCount} người nhận đơn</div></td>
      <td style="white-space:nowrap">${x.status === 'pending' ? '<button class="btn small primary" data-act="approve">Duyệt gara</button> ' : ''}${x.status === 'suspended' ? '<button class="btn small" data-act="activate">Mở lại</button>' : '<button class="btn small" data-act="suspend">Tạm khóa</button>'}</td></tr>`).join('')
      : '<tr><td colspan="8" class="empty">Chưa có gara nào.</td></tr>';
    $('#rows').querySelectorAll('button[data-act]').forEach(b => b.onclick = guard(async () => {
      const id = b.closest('tr').dataset.id;
      const act = b.dataset.act;
      if (act === 'tier') { tierModal(list.find(y => y.id === id), load); return; }
      if (act === 'approve') await api('POST', `/api/admin/stores/${encodeURIComponent(id)}/approve`);
      if (act === 'reject') await api('POST', `/api/admin/stores/${encodeURIComponent(id)}/reject-address`);
      if (act === 'suspend') { if (!confirm('Tạm khóa gara này? Gara sẽ không nhận đơn mới.')) return; await api('POST', `/api/admin/stores/${encodeURIComponent(id)}/status`, { status: 'suspended' }); }
      if (act === 'activate') await api('POST', `/api/admin/stores/${encodeURIComponent(id)}/status`, { status: 'active' });
      toast('Đã cập nhật gara'); load(); refreshStoreBadge();
    }));
  });
  load();
  const t = setInterval(load, 15_000);
  return () => clearInterval(t);
}
// ---- CẤP BẬC ĐỐI TÁC (server/src/storePlans.ts): gói ĐÃ MUA do tổng đài kích hoạt; hạng THƯỞNG + tạm ngưng tự động ----
const TIER_LABEL = { free: 'Free', silver: 'Bạc', gold: 'Vàng', pre: 'Pre' };
const QUALITY = { good: ['completed', 'Chất lượng tốt'], warning: ['assigned', 'Cảnh báo sớm'], at_risk: ['sos', 'Dưới ngưỡng (ân hạn)'], suspended: ['sos', 'Tạm ngưng quyền lợi'] };
const tierChip = (p) => `<span class="chip tier-${esc(p)}">${esc(TIER_LABEL[p] ?? p)}</span>`;
function tierCell(pi) {
  if (!pi) return '<span class="muted">—</span>';
  const q = QUALITY[pi.quality] ?? QUALITY.good;
  return `${tierChip(pi.tier)}${pi.earned && pi.earned === pi.tier ? ` <span class="muted">thưởng tới ${fmtVnDate(pi.earnedUntil)}</span>` : ''}
    <div class="muted">Đã mua: ${esc(TIER_LABEL[pi.plan])}${pi.planUntil ? ` tới ${fmtVnDate(pi.planUntil)}` : ''}${pi.planLocked ? ' · 🔒 dừng tự động' : ''}</div>
    <div><span class="chip ${q[0]}">${q[1]}</span> <span class="muted">${pi.recentLow}/${pi.recentTotal} lượt 1–2★ · 60 ngày</span></div>
    ${pi.appReviewsCount ? `<div class="muted">ResQ ★${pi.appRating} (${pi.appReviewsCount})</div>` : ''}
    ${pi.pendingRequest ? `<div class="pending-addr">Yêu cầu gói ${esc(TIER_LABEL[pi.pendingRequest.plan])}</div>` : ''}`;
}
function renderTierQueue(t, reload) {
  const box = $('#tierQueue');
  if (!box) return;
  const reqs = (t?.requests || []).filter(r => r.status === 'pending');
  const dis = (t?.disputes || []).filter(d => d.status === 'pending');
  if (!reqs.length && !dis.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card tier-queue">
    ${reqs.length ? `<h3>Yêu cầu gói đang chờ (${reqs.length})</h3><div class="muted small">Gọi gara xác nhận thanh toán rồi mới kích hoạt. Gói đã mua không tự hạ vì đánh giá.</div>
      ${reqs.map(r => `<div class="tq-row" data-req="${esc(r.id)}"><div><b>${esc(r.storeName)}</b>: ${tierChip(r.currentPlan)} → ${tierChip(r.requestedPlan)} · ${r.months ?? 1} tháng
        <div class="muted small">${fmtTime(r.createdAt)}${r.note ? ` · “${esc(r.note)}”` : ''}</div></div>
        <div><button class="btn small primary" data-do="approve">Đã thu tiền · kích hoạt</button> <button class="btn small" data-do="reject">Từ chối</button></div></div>`).join('')}` : ''}
    ${dis.length ? `<h3>Kháng nghị đánh giá (${dis.length})</h3><div class="muted small">Chấp nhận → đánh giá không còn tính vào điểm / cấp bậc. Kiểm tra đơn trước khi quyết.</div>
      ${dis.map(d => `<div class="tq-row" data-dis="${esc(d.id)}"><div><b>${esc(d.storeName)}</b> · ${'★'.repeat(d.stars)} · đơn <span class="mono">${esc(d.orderId)}</span>
        <div class="small">Lý do của gara: “${esc(d.reason)}”</div><div class="muted small">khách đánh giá ${fmtTime(d.reviewedAt)} · kháng nghị ${fmtTime(d.disputedAt)}</div></div>
        <div><button class="btn small" data-do="open">Xem đơn</button> <button class="btn small primary" data-do="accept">Chấp nhận</button> <button class="btn small" data-do="reject">Bác bỏ</button></div></div>`).join('')}` : ''}
  </div>`;
  box.querySelectorAll('[data-req] button').forEach(b => b.onclick = guard(async () => {
    const id = b.closest('[data-req]').dataset.req;
    const r = reqs.find(x => x.id === id);
    if (b.dataset.do === 'approve' && !confirm(`Kích hoạt gói ${TIER_LABEL[r.requestedPlan]} ${r.months ?? 1} tháng cho ${r.storeName}? Chỉ bấm khi đã xác nhận thanh toán.`)) return;
    let note = '';
    if (b.dataset.do === 'reject') { note = prompt('Lý do từ chối (gara sẽ thấy):'); if (note === null) return; }
    await api('POST', `/api/admin/store-plans/requests/${encodeURIComponent(id)}`, { action: b.dataset.do, note });
    toast(b.dataset.do === 'approve' ? 'Đã kích hoạt gói' : 'Đã từ chối yêu cầu'); reload();
  }));
  box.querySelectorAll('[data-dis] button').forEach(b => b.onclick = guard(async () => {
    const id = b.closest('[data-dis]').dataset.dis;
    if (b.dataset.do === 'open') { openOrder(dis.find(x => x.id === id).orderId); return; }
    const note = prompt(b.dataset.do === 'accept' ? 'Ghi chú (gara sẽ thấy):' : 'Lý do bác bỏ (gara sẽ thấy):');
    if (note === null) return;
    await api('POST', `/api/admin/store-reviews/${encodeURIComponent(id)}/dispute`, { action: b.dataset.do, note });
    toast(b.dataset.do === 'accept' ? 'Đã loại đánh giá khỏi điểm' : 'Đã bác bỏ kháng nghị'); reload();
  }));
}
function tierModal(x, reload) {
  const pi = x.planInfo || {};
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog" id="f"><h2>Cấp bậc · ${esc(x.name)}</h2>
    <p class="muted small">Đặt <b>gói đã mua</b> (sau khi thu tiền). Hạng thưởng và tạm ngưng quyền lợi do hệ thống tự xét theo đánh giá thật. Cấp bậc KHÔNG ảnh hưởng điều phối đơn cứu hộ.</p>
    <div class="row2"><label>Gói đã mua<select name="plan">${Object.entries(TIER_LABEL).map(([k, v]) => `<option value="${k}" ${k === pi.plan ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Thời hạn (khi đổi gói)<select name="months"><option value="">Không thời hạn</option>${[1, 3, 6, 12].map(m => `<option value="${m}">${m} tháng</option>`).join('')}</select></label></div>
    <label class="check"><input type="checkbox" name="locked" ${pi.planLocked ? 'checked' : ''}> Tạm dừng xét tự động (thưởng / tạm ngưng) cho gara này</label>
    <label>Ghi chú (gara thấy trong nhật ký)<input name="note" maxlength="300"></label>
    <div class="muted small">Hiện tại: ${tierCell(pi)}</div>
    <p class="error" id="ferr"></p>
    <div class="actions"><button class="btn primary" value="ok">Lưu</button><button class="btn" value="cancel" formnovalidate>Hủy</button></div></form>`;
  dlg.showModal();
  $('#f', dlg).onsubmit = async (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const f = new FormData(e.target);
    const body = { locked: f.get('locked') === 'on' };
    if (f.get('plan') !== pi.plan || f.get('months')) {
      body.plan = f.get('plan'); body.months = f.get('months') ? Number(f.get('months')) : null; body.note = f.get('note') || '';
    }
    try { await api('POST', `/api/admin/stores/${encodeURIComponent(x.id)}/plan`, body); dlg.close(); toast('Đã cập nhật cấp bậc'); reload(); }
    catch (err) { $('#ferr', dlg).textContent = err.message; }
  };
}

const distM = (a, b) => { const R = 6371008.8, r = d => d * Math.PI / 180; const x = Math.sin(r(b[1] - a[1]) / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(r(b[0] - a[0]) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

function editOrderModal(o) {
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog" id="f"><h2>Sửa đơn ${esc(o.id)}</h2>
    <label>Địa chỉ<input name="address" value="${esc(o.address)}" maxlength="300"></label>
    <div class="row2"><label>Sự cố<select name="issue">${Object.entries(ISSUE).map(([k, v]) => `<option value="${k}" ${k === o.issue ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Ưu tiên<select name="priority"><option value="normal" ${o.priority === 'normal' ? 'selected' : ''}>Thường</option><option value="sos" ${o.priority === 'sos' ? 'selected' : ''}>SOS</option></select></label></div>
    <label>Biển số<input name="vehiclePlate" value="${esc(o.vehiclePlate)}" maxlength="20"></label>
    <label>Ghi chú<textarea name="note" rows="3" maxlength="1000">${esc(o.note)}</textarea></label>
    <p class="error" id="ferr"></p>
    <div class="actions"><button class="btn primary" value="ok">Lưu</button><button class="btn" value="cancel" formnovalidate>Hủy</button></div></form>`;
  dlg.showModal();
  $('#f', dlg).onsubmit = async (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await api('PATCH', `/api/admin/orders/${o.id}`, f); dlg.close(); toast('Đã lưu'); openOrder(o.id, true); }
    catch (err) { $('#ferr', dlg).textContent = err.message; }
  };
}

// ======================= NGƯỜI DÙNG =======================
function pageUsers(view) {
  let offset = 0;
  const limit = 25;
  view.innerHTML = `
    <div class="page-head"><div><h1>Người dùng</h1><div class="muted small">Khách hàng, gara và điều phối viên</div></div><button class="btn primary" id="newUser">+ Thêm người dùng</button></div>
    <div class="toolbar"><input id="q" placeholder="Tìm tên, email, tài khoản, SĐT, biển số" />
      <select id="role"><option value="">Mọi vai trò</option>${Object.entries(ROLE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="table-wrap"><table><thead><tr><th>Họ tên</th><th>Vai trò</th><th>Email · tài khoản</th><th>SĐT</th><th>Xe / Đơn vị</th><th>Gói</th><th>Trạng thái</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>
    <div class="pager"><span class="muted small" id="pageInfo"></span><button class="btn small" id="prev">‹ Trước</button><button class="btn small" id="next">Sau ›</button></div>`;
  const load = guard(async () => {
    const qs = new URLSearchParams({ limit, offset, ...($('#role').value ? { role: $('#role').value } : {}), ...($('#q').value ? { q: $('#q').value } : {}) });
    const { items, total } = await api('GET', `/api/admin/users?${qs}`);
    $('#rows').innerHTML = items.length ? items.map(u => `<tr data-id="${u.id}">
      <td><b>${esc(u.name)}</b></td><td><span class="chip role-${esc(u.role)}">${esc(ROLE[u.role])}</span></td>
      <td>${esc(u.email)}${u.username ? `<div class="muted small mono">@${esc(u.username)}</div>` : ''}</td><td>${esc(u.phone || '—')}</td>
      <td class="small"><span class="mono">${esc(u.vehiclePlate || '')}</span> ${esc(u.unit || '')}</td>
      <td>${planChip(u)}</td>
      <td>${u.active ? '<span class="chip completed">Hoạt động</span>' : '<span class="chip off">Đã khóa</span>'}</td>
      <td style="white-space:nowrap"><button class="btn small" data-act="edit">Sửa</button> <button class="btn small" data-act="toggle">${u.active ? 'Khóa' : 'Mở khóa'}</button> <button class="btn small danger" data-act="del">Xóa</button></td></tr>`).join('')
      : '<tr><td colspan="8" class="empty">Không có người dùng phù hợp.</td></tr>';
    $('#pageInfo').textContent = total ? `${offset + 1}–${Math.min(offset + limit, total)} / ${total}` : '';
    $('#prev').disabled = offset === 0; $('#next').disabled = offset + limit >= total;
    $('#rows').querySelectorAll('tr[data-id]').forEach(tr => {
      const u = items.find(x => String(x.id) === tr.dataset.id);
      tr.onclick = guard(async (e) => {
        const act = e.target.dataset?.act;
        if (act === 'toggle') { await api('PATCH', `/api/admin/users/${u.id}`, { active: !u.active }); toast(u.active ? `Đã khóa ${u.name} — phiên đăng nhập bị thu hồi ngay` : `Đã mở khóa ${u.name}`); load(); }
        else if (act === 'del') { if (!confirm(`Xóa ${u.name}?`)) return; await api('DELETE', `/api/admin/users/${u.id}`); toast('Đã xóa'); load(); }
        else userModal(u, load);
      });
    });
  });
  let deb;
  $('#q').oninput = () => { clearTimeout(deb); deb = setTimeout(() => { offset = 0; load(); }, 300); };
  $('#role').onchange = () => { offset = 0; load(); };
  $('#prev').onclick = () => { offset = Math.max(0, offset - limit); load(); };
  $('#next').onclick = () => { offset += limit; load(); };
  $('#newUser').onclick = () => userModal(null, load);
  load();
}

function userModal(u, done) {
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog" id="f"><h2>${u ? `Sửa ${esc(u.name)}` : 'Thêm người dùng'}</h2>
    <label>Họ tên<input name="name" required maxlength="120" value="${esc(u?.name)}"></label>
    <div class="row2"><label>Email<input name="email" type="email" required value="${esc(u?.email)}"></label>
      <label>Vai trò<select name="role">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${u?.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <div class="row2"><label>Số điện thoại<input name="phone" maxlength="20" value="${esc(u?.phone)}"></label>
      <label>Biển số xe<input name="vehiclePlate" maxlength="20" value="${esc(u?.vehiclePlate)}"></label></div>
    <div class="row2"><label>Tài khoản đăng nhập (không bắt buộc)<input name="username" maxlength="24" placeholder="vd: minh.nguyen" autocapitalize="none" spellcheck="false" value="${esc(u?.username)}"></label>
      <label>Tên gara / đơn vị<input name="unit" maxlength="120" value="${esc(u?.unit)}"></label></div>
    <div class="row2"><label>Gói<select name="plan"><option value="free" ${u?.plan !== 'premium' && u?.plan !== 'resos' ? 'selected' : ''}>Free</option><option value="resos" ${u?.plan === 'resos' ? 'selected' : ''}>ReSOS</option><option value="premium" ${u?.plan === 'premium' ? 'selected' : ''}>Premium</option></select></label>
      <label>Hết hạn (để trống = không hết hạn)<input name="planExpiresAt" type="date" value="${esc(vnDate(u?.planExpiresAt))}"></label></div>
    <p class="muted small">Gói do tổng đài đặt tay — ứng dụng chưa có thanh toán. Hạn tính tới hết ngày (giờ Việt Nam).</p>
    <label>${u ? 'Mật khẩu mới (để trống nếu không đổi)' : 'Mật khẩu (tối thiểu 8 ký tự)'}<input name="password" type="password" minlength="8" ${u ? '' : 'required'} autocomplete="new-password"></label>
    <p class="error" id="ferr"></p>
    <div class="actions"><button class="btn primary" value="ok">${u ? 'Lưu' : 'Tạo'}</button><button class="btn" value="cancel" formnovalidate>Hủy</button></div></form>`;
  dlg.showModal();
  $('#f', dlg).onsubmit = async (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    if (!body.password) delete body.password;
    body.username = body.username.trim();
    body.planExpiresAt = body.plan === 'free' ? null : dateToVnEnd(body.planExpiresAt);
    try {
      if (u) await api('PATCH', `/api/admin/users/${u.id}`, body); else await api('POST', '/api/admin/users', body);
      dlg.close(); toast(u ? 'Đã lưu' : 'Đã tạo người dùng'); done();
    } catch (err) { $('#ferr', dlg).textContent = err.message; }
  };
}

// ======================= SOS KHẨN CẤP =======================
// SOS đi thẳng tới tổng đài (không phải đơn gara). Quy trình gợi ý: Tiếp nhận → gọi nạn nhân → báo 115 nếu có nguy
// hiểm / bị thương → báo người thân → điều cứu hộ nếu cần kéo / sửa xe → đóng kèm kết quả. Mọi bước được ghi nhật ký,
// nạn nhân thấy ngay trên app. Chưa có cổng SMS / API 115: tổng đài gọi / nhắn từ máy mình bằng nội dung soạn sẵn.
const SOS_STATUS = { open: 'CHƯA TIẾP NHẬN', acknowledged: 'Đang xử lý', resolved: 'Đã đóng', cancelled: 'Nạn nhân báo an toàn' };
const SOS_EVENT = {
  created: 'Phát tín hiệu SOS', acknowledged: 'Tổng đài tiếp nhận', called_user: 'Đã gọi nạn nhân', reported_115: 'Đã báo 115',
  notified_contact: 'Đã báo người thân', dispatched_rescue: 'Điều cứu hộ', resolved: 'Đóng SOS', cancelled: 'Nạn nhân báo an toàn', note: 'Ghi chú',
};
const SOS_SOURCE = { hold: 'giữ nút SOS', crash: 'phát hiện va chạm', manual: 'tổng đài tạo' };
const sosStatusChip = (s) => `<span class="chip ${s.status === 'open' ? 'sos' : s.status === 'acknowledged' ? 'assigned' : 'completed'}">${esc(SOS_STATUS[s.status] ?? s.status)}</span>`;
const smsHref = (phone, body) => `sms:${encodeURIComponent(phone.replace(/\s/g, ''))}?body=${encodeURIComponent(body)}`;

// Còi báo + banner trên MỌI trang khi có SOS chưa tiếp nhận (không phụ thuộc đang mở trang nào)
let sosOpenCount = 0;
// ---- CÒI BÁO ĐỘNG SOS (còi xe cứu hỏa) ----
// Phát LẶP LIÊN TỤC file còi `/admin/sounds/sos-siren.mp3` khi còn SOS CHƯA TIẾP NHẬN; tự tắt khi tất cả đã được tiếp
// nhận. "Tắt chuông" chỉ tắt cho các SOS đang có — SOS MỚI đến là kêu lại. Trình duyệt chặn âm thanh khi trang chưa
// được bấm lần nào → hiện nút "Bật âm thanh". File không tải được → DỰ PHÒNG còi tự tạo (quét 650 ↔ 1450 Hz).
const SIREN_FILE = '/admin/sounds/sos-siren.mp3';
const alarm = {
  ctx: null, master: null, timer: null, muted: new Set(), openIds: [], titleTimer: null, baseTitle: document.title, notified: new Set(),
  audio: null, fileFailed: false, blocked: true, ringing: false,
};

function sirenAudio() {
  if (alarm.audio || alarm.fileFailed || typeof Audio === 'undefined') return alarm.audio;
  const a = new Audio(SIREN_FILE);
  a.loop = true; a.preload = 'auto'; a.volume = 1;
  a.addEventListener('error', () => {                     // mất file / định dạng lạ → còi tự tạo, không im lặng
    alarm.fileFailed = true; alarm.audio = null;
    if (alarm.ringing) startSynth();
  });
  alarm.audio = a;
  return a;
}

// ---- dự phòng: còi tự tạo bằng Web Audio ----
function alarmCtx() {
  if (!alarm.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const comp = ctx.createDynamicsCompressor();           // nén → âm lượng cảm nhận TO mà không vỡ tiếng
    comp.threshold.value = -18; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.2;
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(comp); comp.connect(ctx.destination);
    alarm.ctx = ctx; alarm.master = master;
  }
  return alarm.ctx;
}
function sirenCycle() {
  const ctx = alarmCtx();
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + 0.02;
  for (const [type, detune, vol] of [['sawtooth', 0, 0.55], ['square', 7, 0.35]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.detune.value = detune;
    for (let i = 0; i < 2; i++) {
      const s = t0 + i * 1.2;
      o.frequency.setValueAtTime(650, s);
      o.frequency.linearRampToValueAtTime(1450, s + 0.6);
      o.frequency.linearRampToValueAtTime(650, s + 1.2);
    }
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.03);
    g.gain.setValueAtTime(vol, t0 + 2.35);
    g.gain.linearRampToValueAtTime(0, t0 + 2.4);
    o.connect(g); g.connect(alarm.master);
    o.start(t0); o.stop(t0 + 2.42);
  }
}
function startSynth() {
  if (alarm.timer) return;
  sirenCycle();
  alarm.timer = setInterval(sirenCycle, 2600);
}

/** Âm thanh đang bị trình duyệt chặn (chưa có lần bấm nào trên trang)? */
const audioBlocked = () => (alarm.audio && !alarm.fileFailed ? alarm.blocked : (!alarm.ctx || alarm.ctx.state !== 'running'));

function playSiren() {
  const a = sirenAudio();
  if (!a) { startSynth(); return; }
  a.play().then(() => { alarm.blocked = false; }).catch(() => { alarm.blocked = true; refreshSosBadge(); });
}

function startAlarm() {
  if (alarm.ringing) return;
  alarm.ringing = true;
  playSiren();
  // tab đang ẩn: tiêu đề nhấp nháy để thấy từ thanh tab
  alarm.titleTimer = setInterval(() => { document.title = document.title.startsWith('🚨') ? alarm.baseTitle : '🚨 SOS — CẦN TIẾP NHẬN'; }, 900);
}
function stopAlarm() {
  alarm.ringing = false;
  if (alarm.audio) { alarm.audio.pause(); alarm.audio.currentTime = 0; }
  clearInterval(alarm.timer); alarm.timer = null;
  clearInterval(alarm.titleTimer); alarm.titleTimer = null;
  document.title = alarm.baseTitle;
}

/** Gọi mỗi khi danh sách SOS chưa tiếp nhận đổi. */
function syncAlarm(open) {
  alarm.openIds = open.map(x => x.id);
  for (const id of [...alarm.muted]) if (!alarm.openIds.includes(id)) alarm.muted.delete(id);   // SOS đã xử lý: bỏ khỏi danh sách tắt chuông
  const ringing = open.filter(x => !alarm.muted.has(x.id));
  // thông báo trên màn hình máy tính (1 lần / SOS) khi trình duyệt cho phép
  for (const s of ringing) {
    if (alarm.notified.has(s.id)) continue;
    alarm.notified.add(s.id);
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification('🚨 SOS khẩn cấp', { body: `${s.user?.name ?? 'Người dùng'} cần trợ giúp — mở trang điều phối để tiếp nhận`, requireInteraction: true, tag: s.id }); } catch { /* bỏ qua */ }
  }
  if (ringing.length) startAlarm(); else stopAlarm();
  return ringing.length;
}

// Lần bấm đầu tiên trên trang: mở khóa âm thanh + xin quyền thông báo (trình duyệt yêu cầu có thao tác của người dùng).
// Đang có SOS → phát còi ngay; chưa có → "mồi" im lặng để SOS đến sau phát được ngay không cần bấm.
document.addEventListener('pointerdown', () => {
  const a = sirenAudio();
  if (a && alarm.blocked) {
    if (alarm.ringing) a.play().then(() => { alarm.blocked = false; refreshSosBadge(); }).catch(() => {});
    else {
      a.muted = true;
      a.play().then(() => { if (!alarm.ringing) { a.pause(); a.currentTime = 0; } a.muted = false; alarm.blocked = false; })
        .catch(() => { a.muted = false; });
    }
  }
  const ctx = alarmCtx();
  if (ctx && ctx.state !== 'running') ctx.resume().then(() => { if (alarm.ringing && (!alarm.audio || alarm.fileFailed)) sirenCycle(); }).catch(() => {});
  try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* bỏ qua */ }
}, { capture: true });

async function refreshSosBadge() {
  try {
    const list = await api('GET', '/api/admin/sos');
    const open = list.filter(x => x.status === 'open');
    sosOpenCount = open.length;
    $('#sosBadge').hidden = !list.length; $('#sosBadge').textContent = list.length;
    const ringing = syncAlarm(open);
    const bar = $('#sosBanner');
    bar.hidden = !open.length;
    if (open.length) {
      bar.innerHTML = `🚨 <b>${open.length} tín hiệu SOS CHƯA TIẾP NHẬN</b> — ${open.map(x => esc(x.user?.name ?? x.id)).join(', ')} · <a href="#/sos">Mở ngay</a>
        <span class="sos-banner-actions">
          ${audioBlocked() ? '<button type="button" class="btn small" data-alarm="unlock">🔊 Bật âm thanh báo động</button>' : ''}
          ${ringing ? '<button type="button" class="btn small" data-alarm="mute">🔕 Tắt chuông</button>' : '<button type="button" class="btn small" data-alarm="unmute">🔔 Bật lại chuông</button>'}
        </span>`;
    }
  } catch { /* bỏ qua */ }
}
const sosToasted = new Set();
function onSosMessage(s) {
  // chỉ báo 1 lần / SOS mới (cập nhật vị trí của SOS đang mở không làm báo lại); còi do syncAlarm điều khiển
  if (s.status === 'open' && !s.acknowledgedAt && !sosToasted.has(s.id)) { sosToasted.add(s.id); toast(`🚨 SOS từ ${s.user?.name ?? 'người dùng'} — cần tiếp nhận ngay`, true); }
  refreshSosBadge();
  emit('sos');
}

function accuracyCircleFC(lng, lat, radiusM) {
  if (!validLngLatPair(lng, lat) || !(radiusM > 0)) return emptyFC();
  const r = Math.min(radiusM, 5000);
  const dLat = r / 111_320;
  const dLng = r / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const ring = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ring.push([lng + Math.cos(a) * dLng, lat + Math.sin(a) * dLat]);
  }
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } }] };
}

function sosTrackFC(s) {
  const pts = [...(s.track || [])].reverse()
    .filter(p => validLngLatPair(p.lng, p.lat))
    .map(p => [p.lng, p.lat]);
  const loc = s.location;
  if (loc && validLngLatPair(loc.lng, loc.lat)) {
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last[0] - loc.lng) > 1e-6 || Math.abs(last[1] - loc.lat) > 1e-6) pts.push([loc.lng, loc.lat]);
  }
  if (pts.length < 2) return emptyFC();
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts } }] };
}

function buildSosPopupEl(s) {
  const loc = s.location;
  const wrap = document.createElement('div');
  wrap.className = 'map-popup';
  wrap.innerHTML = `
    <div><b>${esc(s.id)}</b> ${sosStatusChip(s)}</div>
    <div style="margin-top:3px"><b>${esc(s.user?.name ?? 'Nạn nhân')}</b>${s.vehiclePlate ? ` · <span class="mono">${esc(s.vehiclePlate)}</span>` : ''}</div>
    <div style="color:#4b5563;margin-top:3px">${esc(s.address || 'Chưa có địa chỉ đường')}</div>
    <div class="mono" style="color:#374151;margin-top:2px">${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}</div>
    ${s.dms ? `<div class="mono" style="color:#6b7280">${esc(s.dms)}</div>` : ''}
    <div style="color:#6b7280;margin-top:2px">${loc.accuracyM != null ? `Sai số ±${Math.round(loc.accuracyM)} m · ` : ''}cập nhật ${ago(loc.at)}</div>`;
  return wrap;
}

function pageSos(view) {
  let selected = (location.hash.split('?id=')[1] || '') || null;
  let showAll = false;
  view.innerHTML = `
    <div class="page-head"><div><h1>SOS khẩn cấp</h1><div class="muted small">Tín hiệu SOS đến thẳng tổng đài. Tiếp nhận → gọi nạn nhân → báo 115 nếu nguy hiểm → báo người thân → điều cứu hộ nếu cần → đóng kèm kết quả.</div></div>
      <label class="small"><input type="checkbox" id="sosAll"> Hiện cả SOS đã đóng</label></div>
    <div class="sos-layout"><div class="table-wrap"><table><thead><tr><th>Mã</th><th>Trạng thái</th><th>Nạn nhân</th><th>Vị trí</th><th>Lúc</th></tr></thead><tbody id="sosRows"></tbody></table></div>
    <section id="sosDetail" class="card sos-detail"><p class="muted">Chọn một tín hiệu SOS để xử lý.</p></section></div>`;

  const mapState = { sosId: null, map: null, marker: null, popup: null, ro: null, loaded: false, latestSos: null };
  const destroySosMap = () => {
    mapState.popup?.remove(); mapState.popup = null;
    mapState.marker?.remove(); mapState.marker = null;
    mapState.ro?.disconnect(); mapState.ro = null;
    mapState.map?.remove(); mapState.map = null;
    mapState.loaded = false;
  };
  const applySosMapData = (s) => {
    const loc = s.location;
    if (!mapState.map || !loc || !validLngLatPair(loc.lng, loc.lat)) return;
    mapState.marker?.setLngLat([loc.lng, loc.lat]);
    const el = mapState.marker?.getElement();
    const badge = s.user?.name ? `SOS · ${s.user.name}` : s.id;
    if (el && el.dataset.badge !== badge) {
      el.innerHTML = pinBadgeHtml(badge, '#dc2626');
      el.dataset.badge = badge;
    }
    mapState.popup?.setLngLat([loc.lng, loc.lat]).setDOMContent(buildSosPopupEl(s));
    if (mapState.loaded) {
      mapState.map.getSource('sos-accuracy')?.setData(accuracyCircleFC(loc.lng, loc.lat, loc.accuracyM));
      mapState.map.getSource('sos-track')?.setData(sosTrackFC(s));
    }
  };
  const syncSosMap = (box, s) => {
    const loc = s.location;
    const hasLoc = !!(loc && validLngLatPair(loc.lng, loc.lat));
    const wrap = $('#sosMapWrap', box);
    const emptyEl = $('#sosLocEmpty', box);
    const mapEl = $('#sosMap', box);
    if (!hasLoc) {
      destroySosMap();
      wrap.hidden = true;
      emptyEl.hidden = false;
      emptyEl.innerHTML = '<p style="color:var(--critical);margin:0"><b>Chưa có GPS</b> — gọi nạn nhân hỏi địa chỉ / mốc gần nhất.</p>';
      mapState.sosId = s.id;
      return;
    }
    emptyEl.hidden = true;
    wrap.hidden = false;
    mapState.latestSos = s;
    const cap = $('#sosLocCaption', box);
    if (cap) {
      cap.innerHTML = `<span>${s.address ? esc(s.address) : '<span class="muted">Chưa có tên đường</span>'}</span>
        <span class="mono muted">${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}${s.dms ? ` · ${esc(s.dms)}` : ''}</span>`;
    }
    if (mapState.map && mapState.sosId === s.id) {
      applySosMapData(s);
      return;
    }
    destroySosMap();
    mapState.sosId = s.id;
    mapEl.innerHTML = '';
    const map = makeMap(mapEl, [loc.lng, loc.lat], 16);
    if (!map) return;
    mapState.map = map;
    if (window.ResizeObserver) {
      mapState.ro = new ResizeObserver(() => map.resize());
      mapState.ro.observe(mapEl);
    }
    requestAnimationFrame(() => map.resize());

    const pinEl = document.createElement('div');
    pinEl.className = 'mk-order sos focused';
    const badge = s.user?.name ? `SOS · ${s.user.name}` : s.id;
    pinEl.dataset.badge = badge;
    pinEl.innerHTML = pinBadgeHtml(badge, '#dc2626');
    pinEl.title = `${s.id} · ${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`;

    const popup = new goongjs.Popup({ offset: [0, -54], closeButton: true }).setLngLat([loc.lng, loc.lat]).setDOMContent(buildSosPopupEl(s));
    const marker = new goongjs.Marker({ element: pinEl, anchor: 'bottom' }).setLngLat([loc.lng, loc.lat]).addTo(map);
    pinEl.onclick = (e) => { e.stopPropagation(); if (popup.isOpen()) popup.remove(); else popup.addTo(map); };
    mapState.marker = marker;
    mapState.popup = popup;

    map.on('load', () => {
      if (mapState.map !== map) return;
      map.resize();
      map.addSource('sos-accuracy', { type: 'geojson', data: emptyFC() });
      map.addLayer({ id: 'sos-accuracy-fill', type: 'fill', source: 'sos-accuracy', paint: { 'fill-color': '#dc2626', 'fill-opacity': 0.14 } });
      map.addLayer({ id: 'sos-accuracy-line', type: 'line', source: 'sos-accuracy', paint: { 'line-color': '#dc2626', 'line-opacity': 0.45, 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      map.addSource('sos-track', { type: 'geojson', data: emptyFC() });
      map.addLayer({ id: 'sos-track-line', type: 'line', source: 'sos-track', paint: { 'line-color': '#dc2626', 'line-width': 3.5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      mapState.loaded = true;
      if (mapState.latestSos) applySosMapData(mapState.latestSos);
      popup.addTo(map);
    });
  };

  const loadList = guard(async () => {
    const list = await api('GET', `/api/admin/sos${showAll ? '?status=all' : ''}`);
    $('#sosRows').innerHTML = list.length ? list.map(s => `<tr data-id="${esc(s.id)}" class="${s.id === selected ? 'selected' : ''}${s.status === 'open' ? ' sos-row-open' : ''}">
      <td class="mono">${esc(s.id)}</td><td>${sosStatusChip(s)}</td>
      <td><b>${esc(s.user?.name ?? '—')}</b><div class="muted small">${esc(s.user?.phone || '')}</div></td>
      <td class="small">${s.location ? `${esc(s.address || '')}<div class="muted mono">${s.location.lat.toFixed(5)}, ${s.location.lng.toFixed(5)}</div>` : '<b style="color:var(--critical)">Chưa có GPS</b>'}</td>
      <td class="small">${ago(s.createdAt)}</td></tr>`).join('')
      : `<tr><td colspan="5" class="empty">${showAll ? 'Chưa có tín hiệu SOS nào.' : 'Không có SOS đang mở.'}</td></tr>`;
    $('#sosRows').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => { selected = tr.dataset.id; loadList(); loadDetail(); });
  });
  const act = (path, body) => guard(async () => { await api('POST', `/api/admin/sos/${encodeURIComponent(selected)}/${path}`, body); toast('Đã ghi nhận'); await loadDetail(); loadList(); refreshSosBadge(); });
  const loadDetail = guard(async () => {
    const box = $('#sosDetail');
    const reqId = selected;
    if (!reqId) return;
    const s = await api('GET', `/api/admin/sos/${encodeURIComponent(reqId)}`);
    if (selected !== reqId) return;
    const active = s.status === 'open' || s.status === 'acknowledged';
    const done = (type, pred = () => true) => s.events.find(e => e.type === type && pred(e));
    const loc = s.location;
    const sameSos = mapState.sosId === s.id;
    const prevNote = sameSos ? ($('#sNote', box)?.value ?? '') : '';
    const prevRef = sameSos ? ($('#s115ref', box)?.value ?? '') : '';
    const focusedId = sameSos ? document.activeElement?.id : null;

    if (!$('#sosTop', box)) {
      box.innerHTML = `
        <div id="sosTop"></div>
        <div id="sosLocBlock" class="sos-block">
          <div id="sosLocHead" class="sos-loc-head"></div>
          <div id="sosMapWrap" hidden>
            <div class="sos-map" id="sosMap"></div>
            <div id="sosLocCaption" class="sos-loc-caption small"></div>
          </div>
          <div id="sosLocEmpty" hidden></div>
        </div>
        <div id="sosBottom"></div>`;
    }

    $('#sosTop', box).innerHTML = `
      <div class="sos-head"><div><h2>${esc(s.id)} ${sosStatusChip(s)}</h2>
        <div class="muted small">Nguồn: ${esc(SOS_SOURCE[s.source] ?? s.source)} · phát lúc ${fmtTime(s.createdAt)}${s.handledBy ? ` · người xử lý: ${esc(s.handledBy)}` : ''}</div></div>
        ${s.status === 'open' ? '<button class="btn primary big" id="sAck">TIẾP NHẬN</button>' : ''}</div>
      <div><h3>Nạn nhân</h3>
        <p><b>${esc(s.user?.name ?? '—')}</b>${s.user?.phone ? ` · <a href="tel:${esc(s.user.phone)}">${esc(s.user.phone)}</a>` : ' · <span class="muted">không có SĐT</span>'}${s.vehiclePlate ? ` · Xe: <span class="mono">${esc(s.vehiclePlate)}</span>` : ''}</p>
        ${active ? `<button class="btn small" id="sCalled">${done('called_user') ? '✓ Đã gọi — gọi lại' : 'Đánh dấu đã gọi nạn nhân'}</button>` : ''}
        ${s.history.length ? `<p class="muted small">SOS trước đó: ${s.history.map(x => `${esc(x.id)} (${esc(SOS_STATUS[x.status] ?? x.status)})`).join(', ')}</p>` : ''}
      </div>`;

    $('#sosLocHead', box).innerHTML = `
      <h3>Vị trí ${loc ? `<span class="muted small">${loc.accuracyM != null ? `±${Math.round(loc.accuracyM)} m · ` : ''}cập nhật ${ago(loc.at)}</span>` : ''}</h3>
      ${loc ? `<div class="sos-loc-actions">
        <button type="button" class="btn small" id="sCenterMap">📍 Ghim SOS</button>
        <button type="button" class="btn small" id="sCopyCoords">Sao chép tọa độ</button>
        <a class="btn small" href="${esc(s.mapsUrl)}" target="_blank" rel="noopener">Mở bản đồ</a>
      </div>` : ''}`;

    syncSosMap(box, s);

    $('#sosBottom', box).innerHTML = `
      <div class="sos-block"><h3>Báo 115 ${done('reported_115') ? `<span class="chip completed">đã báo ${fmtTime(done('reported_115').at)}</span>` : ''}</h3>
        <p class="muted small">Chưa có kết nối tự động với 115 — gọi <a href="tel:115"><b>115</b></a> và đọc nội dung dưới đây, rồi đánh dấu đã báo.</p>
        <textarea readonly rows="5" id="s115">${esc(s.scripts?.call115 ?? '')}</textarea>
        <div class="actions"><button class="btn small" data-copy="#s115">Sao chép</button>
          ${active ? '<input id="s115ref" placeholder="Người tiếp nhận / mã cuộc gọi (không bắt buộc)" maxlength="80"><button class="btn small primary" id="s115done">Đánh dấu đã báo 115</button>' : ''}</div>
      </div>

      <div class="sos-block"><h3>Người thân (lúc phát SOS)</h3>
        ${s.contacts.length ? `<textarea readonly rows="3" id="sSms">${esc(s.scripts?.contactSms ?? '')}</textarea><div class="actions"><button class="btn small" data-copy="#sSms">Sao chép tin nhắn</button></div>
          <ul class="sos-contacts">${s.contacts.map(c => {
            const d = done('notified_contact', e => e.data.contactId === c.id);
            return `<li><b>${esc(c.name)}</b> <span class="muted small">${esc(c.relation)}${c.shareLocation ? '' : ' · không nhận vị trí'}</span>
              <div><a class="btn small" href="tel:${esc(c.phone)}">Gọi ${esc(c.phone)}</a> <a class="btn small" href="${smsHref(c.phone, s.scripts?.contactSms ?? '')}">Nhắn tin</a>
              ${active ? `<button class="btn small" data-notify="${esc(c.id)}" data-ch="call">Đã gọi</button> <button class="btn small" data-notify="${esc(c.id)}" data-ch="sms">Đã nhắn</button>` : ''}
              ${d ? `<span class="chip completed">đã báo ${fmtTime(d.at)}</span>` : ''}</div></li>`;
          }).join('')}</ul>`
          : '<p class="muted small">Nạn nhân chưa đăng ký người thân nào.</p>'}
      </div>

      <div class="sos-block"><h3>Cứu hộ xe</h3>
        ${s.rescueOrderId ? `<p>Đã điều cứu hộ: <a href="#/orders" data-order="${esc(s.rescueOrderId)}" class="mono">${esc(s.rescueOrderId)}</a></p>`
          : active ? `<p class="muted small">Chỉ khi cần kéo / sửa xe — tạo đơn ưu tiên SOS tại vị trí này, hệ thống tìm gara phù hợp.</p>
            <div class="actions"><select id="sIssue">${Object.entries(ISSUE).map(([k, v]) => `<option value="${k}" ${k === 'tow' ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <button class="btn small" id="sDispatch" ${loc ? '' : 'disabled title="Chưa có vị trí"'}>Điều cứu hộ</button></div>` : '<p class="muted small">Không điều cứu hộ.</p>'}
      </div>

      ${active ? `<div class="sos-block"><h3>Ghi chú / đóng SOS</h3>
        <textarea id="sNote" rows="2" maxlength="500" placeholder="Ghi chú nội bộ, hoặc kết quả xử lý khi đóng (vd. Nạn nhân an toàn, 115 đã tới hiện trường)"></textarea>
        <div class="actions"><button class="btn small" id="sAddNote">Lưu ghi chú</button><button class="btn small danger" id="sResolve">Đóng SOS (ghi kết quả)</button></div></div>`
        : s.resolution ? `<div class="sos-block"><h3>Kết quả</h3><p>${esc(s.resolution)}</p></div>` : ''}

      <div class="sos-block"><h3>Nhật ký</h3><ul class="timeline">${s.events.map(e => `<li><b>${esc(SOS_EVENT[e.type] ?? e.type)}</b> <span class="muted small">· ${fmtTime(e.at)}</span>
        ${e.data?.name ? `<div class="muted small">${esc(e.data.relation || '')} ${esc(e.data.name)} (${e.data.channel === 'sms' ? 'nhắn tin' : 'gọi'})</div>` : ''}
        ${e.data?.ref ? `<div class="muted small">${esc(e.data.ref)}</div>` : ''}${e.data?.note ? `<div class="muted small">${esc(e.data.note)}</div>` : ''}
        ${e.data?.resolution ? `<div class="muted small">${esc(e.data.resolution)}</div>` : ''}${e.data?.orderId ? `<div class="muted small">Đơn ${esc(e.data.orderId)}</div>` : ''}
        ${e.data?.reason ? `<div class="muted small">${esc(e.data.reason)}</div>` : ''}</li>`).join('')}</ul></div>`;

    if (prevNote && $('#sNote', box)) $('#sNote', box).value = prevNote;
    if (prevRef && $('#s115ref', box)) $('#s115ref', box).value = prevRef;
    if (focusedId === 'sNote' || focusedId === 's115ref') $(`#${focusedId}`, box)?.focus();

    const on = (sel, fn) => { const el = $(sel, box); if (el) el.onclick = fn; };
    on('#sCenterMap', () => {
      if (!mapState.map || !loc) return;
      mapState.map.flyTo({ center: [loc.lng, loc.lat], zoom: Math.max(mapState.map.getZoom(), 16), essential: true });
      if (mapState.popup && !mapState.popup.isOpen()) mapState.popup.addTo(mapState.map);
    });
    on('#sCopyCoords', () => {
      if (!loc) return;
      const coords = `${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`;
      navigator.clipboard?.writeText(coords).then(() => toast(`Đã sao chép ${coords}`), () => toast(coords));
    });
    on('#sAck', act('ack'));
    on('#sCalled', act('action', { type: 'called_user' }));
    on('#s115done', () => act('action', { type: 'reported_115', ref: $('#s115ref', box).value.trim() })());
    on('#sDispatch', () => { if (confirm('Tạo đơn cứu hộ ưu tiên SOS tại vị trí này?')) act('dispatch', { issue: $('#sIssue', box).value })(); });
    on('#sAddNote', () => { const n = $('#sNote', box).value.trim(); if (!n) return toast('Nhập ghi chú', true); act('action', { type: 'note', note: n })(); });
    on('#sResolve', () => {
      const r = $('#sNote', box).value.trim();
      if (r.length < 3) return toast('Ghi kết quả xử lý vào ô ghi chú trước khi đóng', true);
      if (confirm('Đóng tín hiệu SOS này?')) act('resolve', { resolution: r })();
    });
    box.querySelectorAll('[data-notify]').forEach(b => b.onclick = act('action', { type: 'notified_contact', contactId: b.dataset.notify, channel: b.dataset.ch }));
    box.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const t = $(b.dataset.copy, box); navigator.clipboard?.writeText(t.value).then(() => toast('Đã sao chép'), () => { t.select(); }); });
    box.querySelectorAll('[data-order]').forEach(a => a.onclick = (e) => { e.preventDefault(); openOrder(a.dataset.order); });
  });
  $('#sosAll').onchange = (e) => { showAll = e.target.checked; loadList(); };
  const l = (what) => { if (what === 'sos') { loadList(); if (selected) loadDetail(); } };
  listeners.add(l);
  loadList(); if (selected) loadDetail();
  const t = setInterval(() => { loadList(); if (selected) loadDetail(); }, 15_000);
  return () => { clearInterval(t); listeners.delete(l); destroySosMap(); };
}

boot();

// nút trên banner SOS: bật âm thanh (trình duyệt chặn khi chưa bấm) / tắt chuông cho các SOS hiện có / bật lại
$('#sosBanner').addEventListener('click', (e) => {
  const act = e.target?.dataset?.alarm;
  if (!act) return;
  e.preventDefault();
  if (act === 'mute') { alarm.openIds.forEach(id => alarm.muted.add(id)); stopAlarm(); }
  if (act === 'unmute') alarm.muted.clear();
  if (act === 'unlock') alarmCtx()?.resume().catch(() => {});
  setTimeout(refreshSosBadge, 50);
});

// ---- Nghe thử còi: kiểm tra loa / âm lượng bất kỳ lúc nào, không cần SOS thật ----
let sirenTestTimer = null;
$('#sirenTestBtn').addEventListener('click', () => {
  const btn = $('#sirenTestBtn');
  const stopTest = () => {
    clearTimeout(sirenTestTimer); sirenTestTimer = null;
    btn.textContent = '🔊 Nghe thử còi SOS';
    if (!alarm.ringing) { if (alarm.audio) { alarm.audio.pause(); alarm.audio.currentTime = 0; } clearInterval(alarm.timer); alarm.timer = null; }
  };
  if (sirenTestTimer) { stopTest(); return; }
  if (alarm.ringing) { toast('Còi đang kêu vì có SOS chưa tiếp nhận'); return; }
  const a = sirenAudio();
  btn.textContent = '⏹ Dừng thử';
  if (a) {
    a.currentTime = 0;
    a.play().then(() => { alarm.blocked = false; toast('Đang phát thử còi SOS (file sos-siren.mp3) — 5 giây'); })
      .catch(e => { toast(`Trình duyệt chặn âm thanh: ${e.message}`, true); stopTest(); });
  } else {
    alarmCtx()?.resume().then(() => { startSynth(); toast('Không tải được file còi — đang phát còi dự phòng', true); }).catch(() => {});
  }
  sirenTestTimer = setTimeout(stopTest, 5000);
});

// ---- Trang admin có BẢN MỚI (vừa cập nhật code) → nhắc tải lại; tab mở từ trước không còn chạy code cũ âm thầm ----
const ADMIN_VERSION = document.querySelector('meta[name="resq-admin-version"]')?.content ?? '';
async function checkAdminVersion() {
  try {
    const { version } = await (await fetch('/admin/__version', { cache: 'no-store' })).json();
    const bar = $('#updateBanner');
    const stale = ADMIN_VERSION && version && version !== ADMIN_VERSION;
    bar.hidden = !stale;
    if (stale) bar.innerHTML = '🔄 <b>Trang điều phối vừa được cập nhật</b> (còi SOS, giao diện…). Tải lại để dùng bản mới. <button type="button" class="btn small primary" id="reloadAdminBtn">Tải lại ngay</button>';
    const b = $('#reloadAdminBtn'); if (b) b.onclick = () => location.reload();
  } catch { /* mất mạng: bỏ qua */ }
}
setInterval(checkAdminVersion, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAdminVersion(); });
