'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => Math.round(n).toLocaleString('ko-KR');
const TYPE = { sale: '매매', jeonse: '전세', wolse: '월세' };
// 만원 단위 → "13억 6,000"
const won = v => { v = Math.round(v); const e = Math.floor(v / 10000), m = v % 10000; return e ? `${e}억${m ? ' ' + nf(m) : ''}` : `${nf(m)}만`; };
const price = d => d.type === 'wolse' ? `${won(d.deposit)} / ${nf(d.price)}만` : won(d.price);
const wd = d => '일월화수목금토'[new Date(d + 'T00:00').getDay()];
const dot = d => d.replace(/-/g, '.'), dshort = d => `${+d.slice(5, 7)}.${+d.slice(8)}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (d, n, unit = 'd') => { const t = new Date(d + 'T00:00'); if (unit === 'd') t.setDate(t.getDate() + n); else { const day = t.getDate(); t.setDate(1); t.setMonth(t.getMonth() + n); t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); } return iso(t); };
const meters = m => m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`;
const api = async (p, q) => { if (window.staticApi) return staticApi(p, q); const r = await fetch(`/api/${p}?${new URLSearchParams(q)}`), j = await r.json().catch(() => ({ error: '응답을 읽지 못했습니다.' })); if (!r.ok) throw new Error(j.error); return j; };

const S = { type: 'sale', mode: 'month', sort: 'price', base: null, from: null, to: null, today: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(), top: null, seq: null, apt: null, scope: 'all', dong: '', pick: '' };

/* 지도 */
const tiles = m => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
const mk = (el, o = {}) => { const m = L.map(el, { scrollWheelZoom: false, ...o }); m.attributionControl.setPrefix(false); tiles(m); return m; };
const pin = (txt, cls, size) => L.divIcon({ className: '', html: `<div class="pin ${cls}">${esc(txt)}</div>`, iconSize: [size, size] });
// 보고 있는 단지: 끝이 그 자리를 가리키는 핀에 집 그림
const homePin = () => L.divIcon({ className: '', iconSize: [44, 56], iconAnchor: [22, 54], popupAnchor: [0, -36], html: '<svg width="44" height="56" viewBox="0 0 44 56" aria-hidden="true"><path d="M22 54C17 43 4 35 4 21a18 18 0 0 1 36 0c0 14-13 22-18 33z" fill="#13244a" stroke="#e0bb6c" stroke-width="3" stroke-linejoin="round"/><path d="M12 21.500 22 13l10 8.500" fill="none" stroke="#e0bb6c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 22.500 22 16.500l7 6V30H24.500V25h-5v5H15z" fill="#e0bb6c"/></svg>' });
const map = mk('map', { scrollWheelZoom: true }).setView([36.495, 127.265], 13);
const topLayer = L.layerGroup().addTo(map);
function drawTop(fly) {
  topLayer.clearLayers(); let cur;
  // 단지를 골랐을 때는 거래가 여러 건이어도 핀은 하나, 거래가 없어도 위치는 표시
  const one = S.pick && DIR.find(a => a.seq === S.pick), items = one ? [S.top.list[0] || one] : S.top.list;
  items.forEach((a, i) => {
    if (a.lat == null) return; const on = a.seq === S.seq;
    const m = L.marker([a.lat, a.lon], { icon: one ? homePin() : pin(i + 1, on ? 'on' : '', on ? 40 : 28), zIndexOffset: on ? 1000 : 0, title: a.name, alt: one ? a.name : `${i + 1}위 ${a.name}` }).addTo(topLayer);
    m.bindPopup(`<b>${esc(a.name)}</b><br>${esc(a.umd)}${a.exact ? '' : ' (대략적 위치)'}${a.best ? `<br>${TYPE[S.type]} ${price(a.best)}` : ''}`, { offset: [0, on ? -12 : -6] });
    m.on('click', () => select(a.seq)); if (on) cur = { m, a };
  });
  if (cur && fly) { map.invalidateSize({ animate: false, pan: false }); map.setView([cur.a.lat, cur.a.lon], 15, { animate: false }); cur.m.openPopup(); }
}

/* TOP10 */
let topReq = 0;
async function load() {
  const id = ++topReq; sync(); $('#list').classList.add('busy');
  if (!S.top) $('#sum').textContent = '실거래 자료를 불러오는 중입니다. 첫 실행은 조금 걸릴 수 있어요.';
  const q = { type: S.type, mode: S.mode, sort: S.sort }; if (S.pick) q.apt = S.pick; else if (S.dong) q.dong = S.dong; if (S.base) q.base = S.base; if (S.mode === 'range') Object.assign(q, { from: S.from, to: S.to });
  try {
    const t = await api('top', q); if (id !== topReq) return;
    S.top = t; S.today = t.today; S.shown = t; if (S.mode === 'range') { S.from = t.from; S.to = t.to; } renderTop(); sync();
    if (S.pick) select(S.pick, true); else if (t.list.length) select(t.list[0].seq, true); else { topLayer.clearLayers(); S.seq = null; $('#detail').innerHTML = ''; }
  } catch (e) { if (id !== topReq) return; $('#sum').textContent = ''; $('#list').innerHTML = `<li class="empty">${esc(e.message)}<br><button>다시 시도</button></li>`; $('#list button').onclick = load; }
  finally { if (id === topReq) $('#list').classList.remove('busy'); }
}
function renderTop() {
  const t = S.top, w = t.type === 'wolse';
  const one = DIR.find(a => a.seq === S.pick), fig = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  $('#headline').textContent = `${one ? one.name : S.dong || '세종시 전체'} ${TYPE[t.type]}`;
  $('#sum').innerHTML = t.total ? fig('거래', `${nf(t.total)}건`) + (S.pick ? '' : fig('단지', `${nf(t.complexes)}곳`)) + fig(w ? '중위 월세' : '중위 가격', won(t.median)) + (w ? '' : fig('평당', `${nf(t.medianUnit)}만`)) : '';
  $('#note').hidden = !t.note; $('#note').textContent = t.note || '';
  $('#list').innerHTML = t.list.length ? t.list.map((a, i) => `<li><button data-seq="${esc(a.seq)}"><span class="no">${i + 1}</span><span style="min-width:0"><span class="nm" style="display:block" title="${esc(a.name)}">${S.pick ? `전용 ${a.best.area.toFixed(0)}㎡ ${a.best.floor}층` : esc(a.name)}</span><span class="meta" style="display:block">${S.pick ? `${dot(a.best.date)} 계약` : `${esc(a.umd)} · <span class="hide-s">${a.built || '-'}년 · 전용 </span>${a.best.area.toFixed(0)}㎡ ${a.best.floor}층 · ${dshort(a.best.date)} 계약`}</span></span><span class="pr"><b>${price(a.best)}</b><small>${S.pick ? (w ? `${a.best.date.slice(0, 4)}년` : `평당 ${nf(a.unit)}만`) : t.sort === 'count' || w ? `거래 ${a.count}건` : `평당 ${nf(a.unit)}만 · ${a.count}건`}</small></span></button></li>`).join('')
    : `<li class="empty">이 기간에 신고된 ${TYPE[t.type]} 거래가 없습니다.<br><button>최근 한 달 보기</button></li>`;
  $$('#list [data-seq]').forEach(b => b.onclick = () => select(b.dataset.seq));
  if (!t.list.length) $('#list button').onclick = () => { S.mode = 'month'; S.base = null; load(); };
}
function sync() {
  for (const k of ['type', 'mode', 'sort']) $$(`#${k} button`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S[k]));
  $('#sort [data-v=unit]').hidden = S.type === 'wolse'; $('#sort [data-v=count]').hidden = !!S.pick;
  const t = S.shown?.mode === S.mode ? S.shown : null, f = S.mode === 'range' ? S.from : t?.from, to = S.mode === 'range' ? S.to : t?.to;
  $('#dateBtn').textContent = !f ? '불러오는 중' : f === to ? `${dot(f)} (${wd(f)})` : `${dot(f)} ~ ${dot(to)}`;
  $('#next').disabled = !to || to >= S.today; $('#prev').disabled = !f;
}
$('#type').onclick = e => { const v = e.target.dataset.v; if (!v || v === S.type) return; S.type = v; if (v === 'wolse' && S.sort === 'unit') S.sort = 'price'; load(); };
/* 동별·단지별 선택 */
let DIR = [];
const dongOf = a => a.umd.split(' ')[0], ko = (a, b) => a.localeCompare(b, 'ko', { numeric: true });
function drawScope() {
  $$('#scope button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.scope));
  const c = new Map(); DIR.forEach(a => c.set(dongOf(a), (c.get(dongOf(a)) || 0) + 1));
  // 펼치면 스크롤로 고르는 목록. 휴대폰에서는 기기의 돌림판으로 열린다
  const opt = (v, t, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(t)}</option>`;
  $('#picks').hidden = S.scope === 'all'; $('#danjis').hidden = S.scope !== 'apt';
  $('#dongs').innerHTML = [...c].sort((a, b) => ko(a[0], b[0])).map(([k, n]) => opt(k, `${k} (${n})`, k === S.dong)).join('');
  $('#danjis').innerHTML = DIR.filter(a => dongOf(a) === S.dong).sort((a, b) => ko(a.name, b.name)).map(a => opt(a.seq, a.name, a.seq === S.pick)).join('');
}
const firstApt = d => DIR.filter(a => dongOf(a) === d).sort((a, b) => ko(a.name, b.name))[0]?.seq || '';
function go() { if (S.pick && S.sort === 'count') S.sort = 'price'; drawScope(); load(); }
$('#scope').onclick = e => {
  const v = e.target.dataset.v; if (!v || v === S.scope || !DIR.length) return;
  const cur = DIR.find(a => a.seq === S.seq); S.scope = v; // 보고 있던 단지를 기준으로 시작
  S.dong = v === 'all' ? '' : S.dong || (cur ? dongOf(cur) : '다정동');
  S.pick = v !== 'apt' ? '' : cur && dongOf(cur) === S.dong ? cur.seq : firstApt(S.dong);
  go();
};
$('#dongs').onchange = e => { S.dong = e.target.value; S.pick = S.scope === 'apt' ? firstApt(S.dong) : ''; go(); };
$('#danjis').onchange = e => { S.pick = e.target.value; go(); };
api('apts', {}).then(l => { DIR = l; drawScope(); }).catch(() => { $('#scope').hidden = true; });

$('#sort').onclick = e => { const v = e.target.dataset.v; if (v && v !== S.sort) { S.sort = v; load(); } };
$('#mode').onclick = e => {
  const v = e.target.dataset.v; if (!v) return;
  if (v === 'range') { e.stopPropagation(); return openCal('range'); }
  closeCal(); S.mode = v; S.base = null; load();
};
function step(n) {
  const t = S.shown; if (!t) return; let b;
  if (S.mode === 'range') { const len = Math.round((new Date(S.to) - new Date(S.from)) / 864e5) + 1; S.from = shift(S.from, n * len); S.to = shift(S.to, n * len); if (S.to > S.today) { S.to = S.today; S.from = shift(S.today, 1 - len); } return load(); }
  b = S.mode === 'day' ? shift(t.to, n) : S.mode === 'week' ? shift(t.to, 7 * n) : shift(t.to, n, 'm');
  S.base = b > S.today ? S.today : b; load();
}
$('#prev').onclick = () => step(-1); $('#next').onclick = () => step(1);

/* 달력 */
const C = { mode: 'range', view: null, a: null, b: null };
function openCal(mode) {
  C.mode = mode; const t = S.shown; C.a = mode === 'range' ? (S.from || t?.from || shift(S.today, -29)) : (t?.to || S.today); C.b = mode === 'range' ? (S.to || t?.to || S.today) : C.a;
  C.view = (mode === 'range' ? shift(C.b.slice(0, 8) + '01', -1, 'm') : C.b.slice(0, 8) + '01'); $('#cal').hidden = false; $('#dateBtn').setAttribute('aria-expanded', 'true'); drawCal();
}
function closeCal() { $('#cal').hidden = true; $('#dateBtn').setAttribute('aria-expanded', 'false'); }
function drawCal() {
  const range = C.mode === 'range', narrow = innerWidth <= 600, MIN = window.STATIC_MIN || '2012-07-01';
  const mon = (first, i, n) => {
    const y = +first.slice(0, 4), m = +first.slice(5, 7), lead = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate(); let h = '';
    for (let k = 0; k < lead; k++) h += '<i></i>';
    for (let d = 1; d <= days; d++) { const v = `${first.slice(0, 8)}${String(d).padStart(2, '0')}`; h += `<button data-d="${v}" ${v > S.today || v < MIN ? 'disabled' : ''} class="${v === C.a || v === C.b ? 'end' : C.b && v > C.a && v < C.b ? 'in' : ''}" aria-label="${y}년 ${m}월 ${d}일">${d}</button>`; }
    return `<div class="month"><header>${i === 0 ? '<button data-nav="-12" aria-label="1년 전">«</button><button data-nav="-1" aria-label="이전 달">‹</button>' : ''}<span>${y}년 ${m}월</span>${i === n - 1 ? '<button data-nav="1" aria-label="다음 달">›</button><button data-nav="12" aria-label="1년 후">»</button>' : ''}</header><div class="grid">${[...'일월화수목금토'].map(x => `<span>${x}</span>`).join('')}${h}</div></div>`;
  };
  const n = range && !narrow ? 2 : 1, views = n === 2 ? [C.view, shift(C.view, 1, 'm')] : [C.view];
  $('#cal').innerHTML = `<div class="cals">${views.map((v, i) => mon(v, i, n)).join('')}</div><div class="calfoot">${range ? [['최근 3개월', 3], ['6개월', 6], ['1년', 12], ['3년', 36]].map(([t, m]) => `<button data-p="${m}">${t}</button>`).join('') + `<button class="go" ${C.b ? '' : 'disabled'}>${C.b ? '적용' : '종료일 선택'}</button>` : '<span class="mute" style="font-size:13px">기준일을 선택하세요</span>'}</div>`;
}
$('#cal').onclick = e => {
  e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.nav) C.view = shift(C.view, +b.dataset.nav, 'm');
  else if (b.dataset.d) {
    const d = b.dataset.d;
    if (C.mode === 'single') { closeCal(); S.base = d; return load(); }
    if (C.b) { C.a = d; C.b = null; } else if (d < C.a) { C.b = C.a; C.a = d; } else C.b = d;
  } else { if (b.dataset.p) { C.b = S.today; C.a = shift(shift(S.today, -b.dataset.p, 'm'), 1); } S.mode = 'range'; S.from = C.a; S.to = C.b; closeCal(); return load(); }
  drawCal();
};
$('#dateBtn').onclick = e => { e.stopPropagation(); $('#cal').hidden ? openCal(S.mode === 'range' ? 'range' : 'single') : closeCal(); };
document.addEventListener('click', e => { if (!e.target.closest('#cal')) closeCal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#cal').hidden) { closeCal(); $('#dateBtn').focus(); } });

/* 툴팁 */
const tip = $('#tip');
function showTip(e, head, sub) { tip.innerHTML = `<b>${esc(head)}</b>${esc(sub)}`; tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, e.clientX + 14)) + 'px'; tip.style.top = (e.clientY - r.height - 12 < 8 ? e.clientY + 18 : e.clientY - r.height - 12) + 'px'; }
const hideTip = () => tip.hidden = true; addEventListener('scroll', hideTip, { passive: true });
document.addEventListener('pointermove', e => { const h = e.target.closest?.('[data-tip]'); if (h) showTip(e, ...h.dataset.tip.split('|')); else if (!e.target.closest?.('.plot')) hideTip(); });

/* 단지 상세 */
let aptReq = 0, imap, cmap;
async function select(seq, fresh) {
  if (seq === S.seq && !fresh && S.apt) return; S.seq = seq; const id = ++aptReq;
  $$('#list [data-seq]').forEach(b => b.setAttribute('aria-current', !S.pick && b.dataset.seq === seq)); drawTop(true);
  const D = $('#detail'); D.firstElementChild ? D.classList.add('busy') : D.innerHTML = '<p class="empty">단지 정보를 불러오는 중입니다.</p>';
  try { const a = await api('apt', { seq }); if (id !== aptReq) return; S.apt = a; renderApt(); }
  catch (e) { if (id === aptReq) { D.innerHTML = `<p class="empty">${esc(e.message)}<br><button>다시 시도</button></p>`; $('button', D).onclick = () => select(seq, true); } }
  finally { if (id === aptReq) D.classList.remove('busy'); }
}
const ymd = d => d ? `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월 ${+d.slice(8)}일` : null;
const has = v => v != null && String(v).trim() !== '' && v !== 0 && v !== '0';
function facts(a) {
  const l = a.ledger || {}, b = a.kapt.basic || {}, d = a.kapt.detail || {}, f = a.kapt.fee, pk = l.parking || (+d.kaptdPcnt || 0) + (+d.kaptdPcntu || 0), hh = l.households || +b.kaptdaCnt;
  const ev = (+d.groundElChargerCnt || 0) + (+d.undergroundElChargerCnt || 0);
  const rows = [
    ['준공일', l.approved ? ymd(l.approved) : a.built ? `${a.built}년` : null, l.approved ? '사용승인일 기준' : ''],
    ['입주 시기', l.approved ? `${l.approved.slice(0, 4)}년 ${+l.approved.slice(5, 7)}월경` : null, l.approved ? `${Math.max(1, new Date(S.today).getFullYear() - +l.approved.slice(0, 4) + 1)}년차, 사용승인일로 추정` : ''],
    ['세대수', hh ? `${nf(hh)}세대` : null, l.buildings ? `${l.buildings}개 동` : ''],
    ['주차대수', pk ? `${nf(pk)}대` : null, pk && hh ? `세대당 ${(pk / hh).toFixed(2)}대${l.parkingIn && l.parkingIn === pk ? ', 전부 옥내' : ''}` : ''],
    ['관리비', f ? `㎡당 ${nf(f.perArea)}원` : null, f ? `세대 평균 ${nf(f.perHome)}원, ${f.month.slice(0, 4)}.${f.month.slice(4)} 부과분` : '', '<a href="https://www.k-apt.go.kr" target="_blank" rel="noopener">K-apt에서 확인</a>'],
    ['층수', l.maxFloor ? `최고 ${l.maxFloor}층` : null, [l.minFloor && l.minFloor !== l.maxFloor ? `최저 ${l.minFloor}층 동` : '', l.underground ? `지하 ${l.underground}층` : ''].filter(Boolean).join(', ')],
    ['난방 방식', b.codeHeatNm], ['시공사', b.kaptBcompany], ['시행사', b.kaptAcompany], ['복도 유형', b.codeHallNm], ['관리 방식', b.codeMgrNm], ['관리사무소', b.kaptTel],
    ['용적률', l.far ? `${l.far.toFixed(0)}%` : null], ['건폐율', l.bcr ? `${l.bcr.toFixed(0)}%` : null],
    ['대지면적', l.landArea ? `${nf(l.landArea)}㎡` : null], ['연면적', l.totalArea ? `${nf(l.totalArea)}㎡` : null],
    ['승강기', l.elevators || l.emergencyElevators ? `${nf((l.elevators || 0) + (l.emergencyElevators || 0))}대` : null, l.emergencyElevators ? `비상용 ${l.emergencyElevators}대 포함` : ''],
    ['CCTV', has(d.kaptdCccnt) ? `${nf(+d.kaptdCccnt)}대` : null], ['전기차 충전', ev ? `${ev}대` : null],
    ['건물 구조', l.structure], ['내진 설계', l.seismic], ['최고 높이', l.height ? `${l.height.toFixed(0)}m` : null], ['에너지 등급', l.energy], ['착공일', ymd(l.started)], ['건축허가일', ymd(l.permitted)],
  ].filter(r => has(r[1]) || r[3]);
  return `<dl class="facts">${rows.map(([k, v, s, alt]) => `<div><dt>${k}</dt><dd>${has(v) ? esc(v) : alt}${s ? `<small>${esc(s)}</small>` : ''}</dd></div>`).join('')}<div class="wide"><dt>주소</dt><dd>${esc(l.address || (a.road ? `세종특별자치시 ${a.road}` : `세종특별자치시 ${a.umd} ${a.jibun}`))}<small>지번 ${esc(a.umd)} ${esc(a.jibun)}</small></dd></div></dl>${a.ledger ? '' : `<p class="mute gap">${a.ledgerError ? '건축물대장 서버가 응답하지 않아 일부 항목을 표시하지 못했습니다.' : '건축물대장에서 이 지번의 자료를 찾지 못해 일부 항목이 빠져 있습니다.'}</p>`}`;
}
function renderApt() {
  const a = S.apt, st = a.stats, sales = a.history.filter(d => d.type === 'sale'), hi = sales.reduce((m, d) => !m || d.price > m.price ? d : m, null), last = t => a.history.find(d => d.type === t);
  const fig = (k, v, s) => v ? `<div><span>${k}</span><b>${v}</b><small>${s || ''}</small></div>` : '';
  const com = a.ledger?.community || [], play = com.filter(c => !['관리사무소', '경비실', '방재실', '지하주차장', '재활용·폐기물', '단지 내 상가'].includes(c.name)), etc = com.filter(c => !play.includes(c));
  const tag = c => `<li>${c.name}${c.area ? `<small>${nf(c.area)}㎡</small>` : ''}</li>`;
  const [ls, lj, lw] = ['sale', 'jeonse', 'wolse'].map(last), rank = S.pick ? 0 : S.top.list.findIndex(x => x.seq === a.seq) + 1;
  $('#detail').innerHTML = `
  <div class="dhead"><div><p class="mute">${esc(a.umd)}${rank ? ` · ${S.dong ? '동 안에서 ' : ''}${TYPE[S.type]} ${rank}위` : ''}</p><h2>${esc(a.name)}</h2></div><nav><a href="#info">단지 정보</a><a href="#price">시세</a><a href="#infra">생활 인프라</a><a href="#biz">상권</a></nav></div>
  <section class="sec" id="info"><header><h2>단지 정보</h2><p>국토교통부 건축물대장 기준</p></header>
    <div class="two"><div>${facts(a)}</div><div>
      <h3>커뮤니티 시설</h3>${play.length ? `<ul class="tags">${play.map(tag).join('')}</ul>` : '<p class="mute">건축물대장에 따로 기재된 커뮤니티 시설이 없습니다.</p>'}
      ${has(a.kapt.detail?.welfareFacility) ? `<p class="mute" style="margin-top:10px">K-apt 등록: ${esc(a.kapt.detail.welfareFacility)}</p>` : ''}
      ${etc.length ? `<h3 class="gap">관리·부대 시설</h3><ul class="tags">${etc.map(tag).join('')}</ul>` : ''}
      <h3 class="gap">전용면적별 거래<small>최근 3년</small></h3><div class="scroll">${areaTable(a)}</div>
    </div></div></section>
  <section class="sec" id="price"><header><h2>시세와 거래 내역</h2><p>${dot(a.historyFrom).slice(0, 7)} 이후 신고분, 해제 거래 제외</p></header>
    <div class="figs">${fig('최근 매매', ls && won(ls.price), ls && `${dot(ls.date)} · ${ls.area.toFixed(0)}㎡`)}${fig('3년 최고가', hi && won(hi.price), hi && `${dot(hi.date)} · ${hi.area.toFixed(0)}㎡`)}${fig('최근 전세', lj && won(lj.price), lj && `${dot(lj.date)} · ${lj.area.toFixed(0)}㎡`)}${fig('최근 월세', lw && price(lw), lw && `${dot(lw.date)} · ${lw.area.toFixed(0)}㎡`)}${fig('평당 매매가', st.unit && nf(st.unit) + '만', st.umdUnit && `${esc(a.umd)} 중위 ${nf(st.umdUnit)}만`)}${fig('전세가율', st.ratio && (st.ratio.v * 100).toFixed(0) + '%', st.ratio && `${st.ratio.area}㎡, 최근 1년 중위값`)}${fig('1년 거래량', nf(st.sale + st.jeonse + st.wolse) + '건', `매매 ${st.sale} · 전세 ${st.jeonse} · 월세 ${st.wolse}`)}</div>
    <div class="ctrl"><div class="seg small" id="ctype">${Object.entries(TYPE).map(([k, v]) => `<button data-v="${k}">${v}</button>`).join('')}</div><select id="carea" aria-label="전용면적"></select></div>
    <div class="two"><div><h3 id="ctitle"></h3><div class="chart" id="chart"></div></div><div><h3>거래 내역</h3><div class="scroll" id="deals"></div></div></div></section>
  <section class="sec" id="infra"><header><h2>생활 인프라</h2><p>직선거리 기준, 도보 시간은 추정치<span class="noprint">. 항목을 누르면 지도에 표시됩니다.</span></p></header>${a.infra.length ? '<div class="infra"><div class="groups"></div><div class="side"><div class="m" id="imap"></div><ol></ol></div></div>' : '<p class="mute">이 단지의 위치를 확인하지 못했습니다.</p>'}</section>
  <section class="sec" id="biz"></section>`;
  priceUI(a); if (a.infra.length) { infraUI(a); bizUI(a, 500); } else $('#biz').remove();
}
function areaTable(a) {
  const g = new Map(); for (const d of a.history) { const k = Math.round(d.area); (g.get(k) || g.set(k, []).get(k)).push(d); }
  const med = v => { const s = v.map(d => d.price).sort((x, y) => x - y), n = s.length; return n ? won(n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : '-'; };
  const rows = [...g].sort((x, y) => y[1].length - x[1].length).slice(0, 6).sort((x, y) => x[0] - y[0]);
  return rows.length ? `<table><thead><tr><th>전용면적</th><th class="r">매매 중위</th><th class="r">전세 중위</th><th class="r">거래</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${k}㎡ <span class="mute">(${(k / 3.3058).toFixed(0)}평)</span></td><td class="r">${med(v.filter(d => d.type === 'sale'))}</td><td class="r">${med(v.filter(d => d.type === 'jeonse'))}</td><td class="r">${v.length}건</td></tr>`).join('')}</tbody></table>` : '<p class="mute">거래 내역이 없습니다.</p>';
}

/* 시세 차트 */
function priceUI(a) {
  let type = a.history.some(d => d.type === S.type) ? S.type : a.history[0]?.type || 'sale', area = null, limit = 10;
  const fill = () => { const c = new Map(); a.history.filter(d => d.type === type).forEach(d => { const k = Math.round(d.area); c.set(k, (c.get(k) || 0) + 1); }); const s = [...c].sort((x, y) => y[1] - x[1]); if (!c.has(area)) area = s[0]?.[0] ?? null; $('#carea').innerHTML = [...c].sort((x, y) => x[0] - y[0]).map(([k, n]) => `<option value="${k}" ${k === area ? 'selected' : ''}>전용 ${k}㎡ (${n}건)</option>`).join(''); $('#carea').hidden = !c.size; };
  const draw = () => {
    $$('#ctype button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === type)); fill();
    const ds = a.history.filter(d => d.type === type && Math.round(d.area) === area);
    $('#ctitle').innerHTML = ds.length ? `전용 ${area}㎡ ${TYPE[type]} 추이<small>${type === 'wolse' ? '월세액 기준, ' : ''}선은 월별 중위값, 점은 개별 거래</small>` : `${TYPE[type]} 추이`; chart($('#chart'), ds, a.historyFrom);
    $('#deals').innerHTML = ds.length ? `<table><thead><tr><th>계약일</th><th class="r">${type === 'wolse' ? '보증금 / 월세' : '금액'}</th><th class="r">전용</th><th class="r">층</th><th class="hide-s">구분</th></tr></thead><tbody>${ds.slice(0, limit).map(d => `<tr><td class="n">${dot(d.date)}</td><td class="r b">${price(d)}</td><td class="r">${d.area.toFixed(1)}㎡</td><td class="r">${d.floor}층</td><td class="hide-s mute">${esc(d.how || '-')}</td></tr>`).join('')}</tbody></table>${ds.length > limit ? `<button class="more">더 보기 (${ds.length - limit}건)</button>` : ''}` : `<p class="mute">최근 3년간 신고된 ${TYPE[type]} 거래가 없습니다.</p>`;
    const m = $('#deals .more'); if (m) m.onclick = () => { limit += 20; draw(); };
  };
  $('#ctype').onclick = e => { if (e.target.dataset.v) { type = e.target.dataset.v; limit = 10; draw(); } }; $('#carea').onchange = e => { area = +e.target.value; limit = 10; draw(); }; draw();
}
function chart(el, ds, from) {
  if (!ds.length) { el.innerHTML = '<p class="mute">표시할 거래가 없습니다.</p>'; return; }
  const W = 640, H = 300, P = { l: 58, r: 12, t: 14, b: 28 }, y0 = +from.slice(0, 4), m0 = +from.slice(5, 7) - 1, N = (+S.today.slice(0, 4) - y0) * 12 + +S.today.slice(5, 7) - m0;
  const pos = d => (+d.slice(0, 4) - y0) * 12 + +d.slice(5, 7) - 1 - m0 + (+d.slice(8) - 1) / 31, x = v => P.l + v / N * (W - P.l - P.r);
  const vals = ds.map(d => d.price); let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * .12 || hi * .1; lo = Math.max(0, lo - pad); hi += pad;
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), stepV = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw); lo = Math.floor(lo / stepV) * stepV; hi = Math.ceil(hi / stepV) * stepV;
  const y = v => H - P.b - (v - lo) / (hi - lo) * (H - P.t - P.b); const lab = v => v >= 10000 ? `${+(v / 10000).toFixed(2)}억` : `${nf(v)}만`;
  let g = ''; for (let v = lo; v <= hi + 1e-6; v += stepV) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="#e6e6ea"/><text x="${P.l - 8}" y="${y(v) + 4}" text-anchor="end">${lab(v)}</text>`;
  for (let i = 0; i < N; i += 6) g += `<text x="${x(i)}" y="${H - 8}">${String(y0 + Math.floor((m0 + i) / 12)).slice(2)}.${(m0 + i) % 12 + 1}</text>`;
  const by = new Map(); ds.forEach(d => { const k = Math.floor(pos(d.date)); (by.get(k) || by.set(k, []).get(k)).push(d.price); });
  const pts = [...by].sort((a, b) => a[0] - b[0]).map(([k, v]) => { v.sort((a, b) => a - b); const n = v.length; return { k, n, v: n % 2 ? v[n >> 1] : (v[n / 2 - 1] + v[n / 2]) / 2, lo: v[0], hi: v[n - 1] }; });
  el.innerHTML = `<svg class="plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="월별 중위 가격 추이. 같은 내용이 거래 내역 표에 있습니다.">${g}${ds.map(d => `<circle cx="${x(pos(d.date))}" cy="${y(d.price)}" r="3" fill="#141b2d" opacity=".16"/>`).join('')}<polyline points="${pts.map(p => `${x(p.k + .5)},${y(p.v)}`).join(' ')}" fill="none" stroke="#2a4279" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><line class="cx" y1="${P.t}" y2="${H - P.b}" stroke="#5d6475" visibility="hidden"/><circle class="cd" r="5" fill="#c99d3f" stroke="#fff" stroke-width="2" cx="${x(pts.at(-1).k + .5)}" cy="${y(pts.at(-1).v)}"/></svg>`;
  const svg = $('svg', el), cx = $('.cx', svg), cd = $('.cd', svg), at = p => { const X = x(p.k + .5); cx.setAttribute('x1', X); cx.setAttribute('x2', X); cd.setAttribute('cx', X); cd.setAttribute('cy', y(p.v)); };
  svg.onpointermove = e => { const r = svg.getBoundingClientRect(), v = ((e.clientX - r.left) / r.width * W - P.l) / (W - P.l - P.r) * N - .5, p = pts.reduce((a, b) => Math.abs(b.k - v) < Math.abs(a.k - v) ? b : a); at(p); cx.setAttribute('visibility', 'visible'); const mm = m0 + p.k; showTip(e, won(p.v), `${y0 + Math.floor(mm / 12)}년 ${mm % 12 + 1}월 · ${p.n}건${p.n > 1 ? ` (${won(p.lo)} ~ ${won(p.hi)})` : ''}`); };
  svg.onpointerleave = () => { cx.setAttribute('visibility', 'hidden'); at(pts.at(-1)); hideTip(); };
}

/* 생활 인프라 */
function infraUI(a) {
  const G = $('#infra .groups'), names = [...new Set(a.infra.map(i => i.group))];
  G.innerHTML = names.map(g => `<section><h3>${g}</h3>${a.infra.map((i, k) => i.group !== g ? '' : i.items[0] ? `<button class="fac" data-k="${k}"><span>${i.name}</span><b title="${esc(i.items[0].n)}">${esc(i.items[0].n)}</b><em>${meters(i.items[0].d)}<small>${i.items[0].d <= 2500 ? `도보 ${i.items[0].walk}분` : '차량 이동'}</small></em></button>` : `<div class="fac"><span>${i.name}</span><b class="mute">${meters(i.radius)} 안에 없음</b><em></em></div>`).join('')}</section>`).join('');
  imap?.remove(); imap = mk('imap').setView([a.lat, a.lon], 15); const layer = L.layerGroup().addTo(imap);
  const show = k => {
    const i = a.infra[k]; $$('.fac[data-k]', G).forEach(b => b.setAttribute('aria-pressed', +b.dataset.k === k)); layer.clearLayers();
    L.marker([a.lat, a.lon], { icon: homePin(), title: a.name, zIndexOffset: 500 }).addTo(layer);
    i.items.forEach((p, n) => L.marker([p.y, p.x], { icon: pin(n + 1, 'poi', 28) }).addTo(layer).bindTooltip(`${esc(p.n)} ${meters(p.d)}`));
    imap.fitBounds([[a.lat, a.lon], ...i.items.map(p => [p.y, p.x])], { padding: [38, 38], maxZoom: 17 });
    $('#infra .side ol').innerHTML = i.items.map((p, n) => `<li><b>${n + 1}. ${esc(p.n)}</b><span class="n">${meters(p.d)}${p.d <= 2500 ? ` · 도보 ${p.walk}분` : ''}</span></li>`).join('') + `<li><span>반경 ${meters(i.radius)} 안 ${esc(i.name)}</span><span>총 ${nf(i.count)}곳</span></li>`;
  };
  G.onclick = e => { const b = e.target.closest('[data-k]'); if (b) show(+b.dataset.k); };
  const first = a.infra.findIndex(i => i.items.length); if (first >= 0) show(first);
}

/* 상권 */
let bizReq = 0;
async function bizUI(a, r) {
  const el = $('#biz'), id = ++bizReq; if (el.firstElementChild) el.classList.add('busy'); let c;
  try { c = await api('commerce', { lat: a.lat, lon: a.lon, r }); } catch (e) { if (id === bizReq) { el.innerHTML = `<p class="empty">${esc(e.message)}</p>`; el.classList.remove('busy'); } return; }
  if (id !== bizReq || S.apt !== a) return; el.classList.remove('busy');
  const bars = (rows, opt = {}) => { const mx = Math.max(...rows.map(x => Math.max(x.v, x.ref || 0)), 1e-9); return `<div class="bars">${rows.map(x => `<div class="hit ${x.me ? 'me' : ''}" data-tip="${esc(x.tip || `${opt.f ? opt.f(x) : nf(x.v)}|${x.name}`)}"><span>${esc(x.name)}</span><span class="t">${x.v ? `<i style="width:${x.v / mx * 100}%"></i>` : ''}${x.ref != null ? `<u style="left:${x.ref / mx * 100}%"></u>` : ''}</span><span class="v">${opt.f ? opt.f(x) : nf(x.v)}</span></div>`).join('')}</div>`; };
  const cnt = l => l.map(x => ({ name: x.name, v: x.count, tip: `${nf(x.count)}곳|${x.name}` })), pct = v => (v * 100).toFixed(v < .1 ? 1 : 0) + '%';
  const lead = c.large.filter(x => x.count >= 5).map(x => ({ ...x, k: x.share / x.city })).sort((x, y) => y.k - x.k)[0];
  el.innerHTML = `<header><div><h2>주변 상권</h2><p>소상공인시장진흥공단 상가업소 정보, ${c.stdrYm.slice(0, 4)}년 ${+c.stdrYm.slice(4)}월 기준</p></div><div class="seg small" id="crad">${[300, 500, 1000].map(v => `<button data-v="${v}" aria-pressed="${v === r}">반경 ${meters(v).replace('.0', '')}</button>`).join('')}</div></header>
  <div class="figs"><div><span>점포 수</span><b>${nf(c.total)}곳</b><small>반경 ${meters(r).replace('.0', '')}</small></div><div><span>점포 밀도</span><b>${nf(c.density)}곳</b><small>1㎢당</small></div><div><span>음식점·카페</span><b>${nf(c.foodTotal)}곳</b><small>전체의 ${c.total ? pct(c.foodTotal / c.total) : '-'}</small></div>${lead ? `<div><span>특화 업종</span><b>${esc(lead.name)}</b><small>세종시 평균 비중의 ${lead.k.toFixed(1)}배</small></div>` : ''}${c.dong ? `<div><span>${esc(c.dong.name)} 상권 규모</span><b>${c.dong.rank}위</b><small>${c.dong.of}개 읍면동 중, ${nf(c.dong.count)}곳</small></div>` : ''}<div><span>거리별 누적</span><b>${nf(c.rings[2].count)}곳</b><small>300m ${nf(c.rings[0].count)} · 500m ${nf(c.rings[1].count)} · 1km</small></div></div>
  ${c.total ? `<div class="two"><div><h3>업종별 비중</h3><div class="legend"><span>이 단지 주변</span><span>세종시 평균</span></div>${bars(c.large.map(x => ({ name: x.name, v: x.share, ref: x.city, n: x.count, tip: `${pct(x.share)} (${x.count}곳)|${x.name}, 세종시 평균 ${pct(x.city)}` })), { f: x => pct(x.v) })}</div><div><h3>점포 분포</h3><div class="ctrl"><select id="cfil" aria-label="지도 업종"><option value="">전체 업종</option>${c.large.map(x => `<option>${esc(x.name)}</option>`).join('')}</select></div><div id="cmap"></div></div></div>
  <h3 class="gap">생활밀착 업종</h3><div class="keys">${c.key.map(k => `<div class="${k.count ? '' : 'zero'}"><span>${k.name}</span><b>${nf(k.count)}</b><small>${k.near ? `${esc(k.near.n)} ${meters(k.near.d)}` : '반경 안에 없음'}</small></div>`).join('')}</div>
  <div class="three gap"><div><h3>많은 업종 12</h3>${bars(cnt(c.small))}</div><div><h3>음식 업종 구성</h3>${c.food.length ? bars(cnt(c.food.map(f => ({ ...f, name: f.name === '비알코올' ? '카페·음료' : f.name === '기타 간이' ? '분식·제과·간이' : f.name })))) : '<p class="mute">음식점이 없습니다.</p>'}<h3 class="gap">층별 점포<small>층 정보가 있는 ${nf(c.floorKnown)}곳</small></h3>${bars(cnt(c.floors))}</div><div><h3>읍면동 상권 규모<small>상위 10</small></h3>${bars(c.dong.list.map(x => ({ name: x.name, v: x.count, me: x.name === c.dong.name, tip: `${nf(x.count)}곳|${x.name}` })))}</div></div>
  <div class="two gap keep"><div><h3>점포가 많은 건물</h3><table><tbody>${c.buildings.map(b => `<tr><td><b>${esc(b.name)}</b><br><span class="mute">${esc(b.ra)} · ${meters(b.d)}</span></td><td class="r b">${nf(b.count)}곳</td></tr>`).join('') || '<tr><td class="mute">건물명 정보 없음</td></tr>'}</tbody></table></div><div><h3>점포가 많은 거리</h3>${bars(cnt(c.streets))}<h3 class="gap">주요 브랜드</h3>${c.brands.length ? `<ul class="tags">${c.brands.map(b => `<li>${b.name}<small>${b.count > 1 ? `${b.count}곳, ` : ''}${meters(b.d)}</small></li>`).join('')}</ul>` : '<p class="mute">반경 안에 확인된 주요 브랜드가 없습니다.</p>'}</div></div>
  <h3 class="gap noprint">점포 찾기</h3><div class="ctrl"><input type="search" id="sq" placeholder="상호·업종·건물 검색" aria-label="점포 검색"><select id="sc" aria-label="업종"><option value="">전체 업종</option>${c.large.map(x => `<option>${esc(x.name)}</option>`).join('')}</select></div><div class="scroll" id="slist"></div>` : '<p class="empty">반경 안에 등록된 점포가 없습니다. 반경을 넓혀 보세요.</p>'}`;
  $('#crad').onclick = e => { if (e.target.dataset.v) bizUI(a, +e.target.dataset.v); }; cmap?.remove(); cmap = null; if (!c.total) return;
  cmap = mk('cmap', { preferCanvas: true }); cmap.fitBounds(L.latLng(a.lat, a.lon).toBounds(r * 2), { padding: [6, 6] }); L.circle([a.lat, a.lon], { radius: r, color: '#141b2d', weight: 1.5, fill: false, interactive: false }).addTo(cmap); const lay = L.layerGroup().addTo(cmap);
  const dots = f => { lay.clearLayers(); const g = new Map(); c.stores.filter(s => !f || s[1] === f).forEach(s => { const k = `${s[6]},${s[7]}`; (g.get(k) || g.set(k, []).get(k)).push(s); }); // 같은 건물의 점포는 한 원으로, 면적을 점포 수에 비례
    g.forEach(v => L.circleMarker([v[0][6], v[0][7]], { radius: Math.min(22, 3.5 + Math.sqrt(v.length) * 1.5), color: '#fff', weight: 1.5, fillColor: '#2a4279', fillOpacity: .72 }).addTo(lay).bindTooltip(`${esc(v[0][3])}<br>${v.length}곳: ${esc(v.slice(0, 3).map(s => s[0]).join(', '))}${v.length > 3 ? ' 외' : ''}`)); L.marker([a.lat, a.lon], { icon: homePin(), interactive: false }).addTo(lay); };
  dots(''); $('#cfil').onchange = e => dots(e.target.value);
  let lim = 10; const list = () => { const q = $('#sq').value.trim().toLowerCase(), f = $('#sc').value, m = c.stores.filter(s => (!f || s[1] === f) && (!q || `${s[0]} ${s[2]} ${s[3]}`.toLowerCase().includes(q)));
    $('#slist').innerHTML = m.length ? `<table><thead><tr><th>상호</th><th>업종</th><th class="hide-s">주소</th><th class="r hide-s">층</th><th class="r">거리</th></tr></thead><tbody>${m.slice(0, lim).map(s => `<tr><td><b>${esc(s[0])}</b></td><td>${esc(s[2])}</td><td class="hide-s mute">${esc(s[3])}</td><td class="r hide-s">${esc(s[4] || '-')}</td><td class="r">${meters(s[5])}</td></tr>`).join('')}</tbody></table>${m.length > lim ? `<button class="more">더 보기 (${nf(m.length - lim)}곳)</button>` : ''}` : '<p class="mute">조건에 맞는 점포가 없습니다.</p>'; const b = $('#slist .more'); if (b) b.onclick = () => { lim += 30; list(); }; };
  $('#sq').oninput = $('#sc').onchange = () => { lim = 10; list(); }; list();
}

/* 인쇄·PDF: 용지 폭에 맞춘 화면으로 바꾼 뒤 지도를 다시 그리고 인쇄 창을 연다 */
const maps = () => [map, imap, cmap].filter(Boolean);
let views = null;
function printOn() {
  if (views) return; closeCal(); hideTip();
  views = maps().map(m => [m, m.getBounds(), m.getCenter(), m.getZoom()]);
  const t = S.shown, sort = $('#sort [aria-pressed=true]')?.textContent || '', pk = DIR.find(a => a.seq === S.pick);
  $('#pmeta').textContent = [pk ? pk.name : S.dong || '세종시 전체', TYPE[S.type], t ? (t.from === t.to ? dot(t.from) : `${dot(t.from)} ~ ${dot(t.to)}`) : '', sort, `출력일 ${dot(iso(new Date()))}`].filter(Boolean).join(' · ');
  document.body.classList.add('printing'); $$('img[loading]').forEach(i => i.loading = 'eager');
  views.forEach(([m, b, c, z]) => { m.invalidateSize({ animate: false, pan: false }); if (m === map) m.setView(c, z, { animate: false }); else m.fitBounds(b, { animate: false }); });
}
function printOff() { if (!views) return; document.body.classList.remove('printing'); views.forEach(([m, , c, z]) => { m.invalidateSize({ animate: false, pan: false }); m.setView(c, z, { animate: false }); }); views = null; }
async function ready() { // 지도 그림과 사진을 최대 4초 기다림
  const ok = () => maps().every(m => !$$('.leaflet-tile:not(.leaflet-tile-loaded)', m.getContainer()).length) && $$('footer img').every(i => i.complete);
  for (let i = 0; i < 40 && (i < 4 || !ok()); i++) await new Promise(r => setTimeout(r, 100));
}
async function doPrint(title) {
  const old = document.title, top = scrollY; document.title = title; printOn(); await ready();
  try { print(); } finally { setTimeout(() => { printOff(); document.title = old; scrollTo({ top, behavior: 'instant' }); }, 300); }
}
/* PDF 파일을 바로 만들어 내려받기: 용지 화면을 쪽마다 그림으로 찍어 A4에 담는다 */
const script = src => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => no(new Error(src)); document.head.append(e); });
const PW = 718, PH = 1039; // 본문 190x275mm
function cuts() {
  const y0 = document.body.getBoundingClientRect().top, box = e => { const r = e.getBoundingClientRect(); return [r.top - y0, r.bottom - y0]; };
  const get = q => $$(q).map(box).filter(([a, b]) => b > a), end = box($('footer'))[1];
  const atoms = get('.mapbox,.side,.three>div,.keep,.chart,figure,.who,footer,tr,.bars,.bars>*,.keys>div,.figs>div,.facts>div,.fac,.tags li,#list li,h2,h3,p').filter(([a, b]) => b - a < PH);
  const heads = get('.sec>header,.sec h3'), force = get('.dhead').map(x => x[0]), out = [0];
  while (end - out.at(-1) > 2 && out.length < 40) {
    const from = out.at(-1); let cut = from + PH;
    const f = force.find(y => y > from + 1 && y < cut);
    if (f) cut = f; else if (cut >= end) cut = end; else for (let moved = true; moved;) {
      moved = false;
      for (const [a, b] of atoms) if (a < cut - .5 && b > cut + .5 && a > from + 1) { cut = a; moved = true; }
      for (const [a, b] of heads) if (b <= cut + 1 && b > cut - 24 && a > from + 1) { cut = a; moved = true; }
    }
    out.push(cut);
  }
  return out;
}
async function makePdf() {
  const b = $('#pdf'), label = b.textContent, top = scrollY; b.disabled = true; b.textContent = '만드는 중';
  const wait = document.createElement('div'); wait.id = 'making'; wait.setAttribute('role', 'status'); wait.textContent = 'PDF를 만들고 있습니다'; document.body.append(wait);
  try {
    if (!window.html2canvas) await script('https://cdn.jsdelivr.net/npm/html2canvas-pro@1.5.8/dist/html2canvas-pro.min.js');
    if (!window.jspdf) await script('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
    const name = fileName(); printOn(); scrollTo({ top: 0, behavior: 'instant' }); await ready(); await document.fonts.ready;
    // 그림으로 찍을 때 차트·약도의 색이 빠지지 않도록 계산된 모양을 직접 적어 준다
    const P = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'paint-order', 'display'];
    const look = $$('svg *').map(e => { const c = getComputedStyle(e); return P.map(p => `${p}:${c.getPropertyValue(p)}`).join(';'); });
    const ys = cuts(), doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    for (let i = 0; i < ys.length - 1; i++) {
      wait.textContent = `PDF를 만들고 있습니다 (${i + 1}/${ys.length - 1})`;
      const h = ys[i + 1] - ys[i];
      const c = await window.html2canvas(document.body, { x: 0, y: ys[i], width: PW, height: h, windowWidth: 1000, windowHeight: 1200, scale: 2, useCORS: true, backgroundColor: '#fff', logging: false, ignoreElements: e => e.id === 'making',
        onclone: d => [...d.querySelectorAll('svg *')].forEach((e, k) => { if (look[k]) e.style.cssText += ';' + look[k]; }) });
      if (i) doc.addPage();
      doc.addImage(c.toDataURL('image/jpeg', .88), 'JPEG', 10, 11, 190, h * 190 / PW); c.width = 0;
    }
    doc.save(name + '.pdf');
  } catch (err) { console.warn('PDF 만들기 실패', err); $('#pdfhelp').showModal(); }
  finally { printOff(); wait.remove(); b.disabled = false; b.textContent = label; scrollTo({ top, behavior: 'instant' }); }
}
addEventListener('beforeprint', printOn);
const fileName = () => ['세종시 아파트 TOP10', DIR.find(a => a.seq === S.pick)?.name || S.dong, TYPE[S.type], S.shown?.to].filter(Boolean).join('_').replace(/[\\/:*?"<>|]/g, '');
$('#print').onclick = () => doPrint(document.title);
$('#pdf').onclick = makePdf;
$('#pdfhelp').onclose = e => { if (e.target.returnValue === 'ok') doPrint(fileName()); e.target.returnValue = ''; };

/* 약도: OpenStreetMap 실제 도로·건물로 그린 그림 */
async function sketch() {
  const o = await api('office', {}), W = 720, H = 440, sc = 111320 * .74, kx = Math.cos(o.y * Math.PI / 180), X = p => W / 2 + (p.lon - o.x) * kx * sc, Y = p => H / 2 + 20 - (p.lat - o.y) * sc;
  const path = e => e.geometry.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)} ${Y(p).toFixed(1)}`).join(''), ways = e => e.type === 'way' && e.geometry, ctr = e => { const xs = e.geometry.map(X), ys = e.geometry.map(Y); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
  const w = o.elements.filter(ways), roadW = { primary: 20, secondary: 17, tertiary: 14, residential: 9, unclassified: 9, living_street: 8, service: 4 }, roads = w.filter(e => roadW[e.tags?.highway]).sort((a, b) => roadW[a.tags.highway] - roadW[b.tags.highway]);
  const inside = ([x, y], m = 40) => x > m && x < W - m && y > m && y < H - m, boxes = [[W / 2 - 100, H / 2 - 55, 200, 85], [W - 110, H - 34, 110, 34]], place = (x, y, t, s, a = 0) => { const tw = t.length * s, th = s * 1.5, c = Math.abs(Math.cos(a)), z = Math.abs(Math.sin(a)), bw = tw * c + th * z, bh = tw * z + th * c, b = [x - bw / 2, y - bh / 2, bw, bh]; if (boxes.some(q => b[0] < q[0] + q[2] && b[0] + b[2] > q[0] && b[1] < q[1] + q[3] && b[1] + b[3] > q[1])) return false; boxes.push(b); return true; };
  let lab = ''; const done = new Set();
  for (const e of [...w].sort((a, b) => (b.tags?.amenity === 'school') - (a.tags?.amenity === 'school'))) { const t = e.tags || {}, n = t.name; if (!n || t.highway || done.has(n) || !(t.amenity === 'school' || t.leisure === 'park' || t.landuse === 'residential' || (t.building && !/^\d+동?$/.test(n)))) continue; const c = ctr(e), s = n.replace(/\s+/g, ' ').replace(/(단지).*/, '$1'); if (!inside(c, 50) || done.has(s) || !place(...c, s, 13)) continue; done.add(n).add(s); lab += `<text x="${c[0]}" y="${c[1]}" text-anchor="middle" font-size="13" font-weight="600" fill="#3c4860" paint-order="stroke" stroke="#fff" stroke-width="3.500">${esc(s)}</text>`; }
  for (const e of [...roads].reverse()) { const n = e.tags.name; if (!n || done.has(n) || roadW[e.tags.highway] < 9) continue; const g = e.geometry.map(p => [X(p), Y(p)]); let best; for (let i = 1; i < g.length; i++) { const c = [(g[i][0] + g[i - 1][0]) / 2, (g[i][1] + g[i - 1][1]) / 2], l = Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]); if (inside(c, 50) && (!best || l > best.l)) best = { c, l, a: Math.atan2(g[i][1] - g[i - 1][1], g[i][0] - g[i - 1][0]) * 180 / Math.PI }; } if (!best || !place(...best.c, n, 12, best.a * Math.PI / 180)) continue; done.add(n); const a = best.a > 90 ? best.a - 180 : best.a < -90 ? best.a + 180 : best.a; lab += `<text transform="translate(${best.c[0]} ${best.c[1]}) rotate(${a})" y="4" text-anchor="middle" font-size="12" font-weight="700" fill="#5a6579">${esc(n)}</text>`; }
  const stops = new Map(o.elements.filter(e => e.type === 'node' && e.tags?.highway === 'bus_stop').map(e => [`${e.lat}`, e]));
  $('#sketch').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="가온생생공인중개사사무소 약도. 세종시 다정중앙로 77 가온마을6단지 상가"><rect width="${W}" height="${H}" fill="#f1f3f7"/>${w.filter(e => e.tags?.landuse === 'residential').map(e => `<path d="${path(e)}Z" fill="#e9edf4"/>`).join('')}${w.filter(e => e.tags?.leisure === 'park').map(e => `<path d="${path(e)}Z" fill="#d9ecd6"/>`).join('')}${w.filter(e => e.tags?.amenity === 'school').map(e => `<path d="${path(e)}Z" fill="#fdf0c8"/>`).join('')}${w.filter(e => e.tags?.waterway).map(e => `<path d="${path(e)}" fill="none" stroke="#bcd9f0" stroke-width="7"/>`).join('')}${roads.map(e => `<path d="${path(e)}" fill="none" stroke="#d3d9e4" stroke-width="${roadW[e.tags.highway] + 2.5}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}${roads.map(e => `<path d="${path(e)}" fill="none" stroke="#fff" stroke-width="${roadW[e.tags.highway]}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}${w.filter(e => e.tags?.building).map(e => `<path d="${path(e)}Z" fill="#cdd5e3"/>`).join('')}${[...stops.values()].map(e => `<g transform="translate(${X(e)} ${Y(e)})"><circle r="8" fill="#1d3f8a" stroke="#fff" stroke-width="1.500"/><text y="3.500" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">B</text></g>`).join('')}${lab}<g transform="translate(${W / 2} ${H / 2 + 20})"><path d="M0 0-9-13H9z" fill="#13244a"/><rect x="-92" y="-57" width="184" height="45" rx="10" fill="#13244a"/><text y="-38" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">가온생생부동산</text><text y="-21" text-anchor="middle" font-size="11.500" fill="#fff">가온마을6단지 상가 1층</text><circle r="4" fill="#13244a" stroke="#fff" stroke-width="2"/></g><g font-size="11.500" fill="#5a6579"><circle cx="${W - 92}" cy="${H - 18}" r="7" fill="#1d3f8a"/><text x="${W - 92}" y="${H - 14.5}" text-anchor="middle" font-size="8.500" font-weight="700" fill="#fff">B</text><text x="${W - 80}" y="${H - 14}">버스정류장</text></g></svg>`;
}
$('#src').innerHTML = (window.STATIC_NOTE || '') + '실거래가·건축물대장: 국토교통부 (공공데이터포털) · 상가: 소상공인시장진흥공단 · 시설 위치와 지도: © OpenStreetMap contributors<br>매매·전월세는 계약 후 30일 이내에 신고되므로 최근 거래는 뒤늦게 추가될 수 있습니다. 순위는 단지별 최고 거래 1건을 기준으로 하며 평당가는 전용면적 3.3㎡당 금액입니다. 참고용 자료로 법적 효력이 없습니다.';
load(); sketch().catch(() => { $('.sketch').hidden = true; });
