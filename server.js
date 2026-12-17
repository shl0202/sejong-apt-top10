// 세종시 아파트 TOP10 - 서버 (외부 패키지 없이 Node.js 20.12 이상에서 실행)
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = __dirname;
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch {}
const KEY = process.env.DATA_GO_KR_KEY, PORT = +process.env.PORT || 3600;
if (!KEY) { console.error('DATA_GO_KR_KEY 가 없습니다. .env 파일이나 서버 환경변수에 넣어 주세요.'); process.exit(1); }
const API = 'https://apis.data.go.kr', LAWD = '36110';
const HOUR = 36e5, DAY = 24 * HOUR, HISTORY_MONTHS = 36;
const CACHE = path.join(ROOT, 'cache');
fs.mkdirSync(CACHE, { recursive: true });

/* ───────── 공통 도구 ───────── */
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const clean = v => { const s = String(v ?? '').trim(); return s || null; };
const arr = v => v == null || v === '' ? [] : Array.isArray(v) ? v : [v];
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dist = (y1, x1, y2, x2) => { const r = Math.PI / 180, a = Math.sin((y2 - y1) * r / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin((x2 - x1) * r / 2) ** 2; return Math.round(12742000 * Math.asin(Math.sqrt(a))); };
const groupBy = (a, f) => { const m = new Map(); for (const x of a) { const k = f(x); if (k == null) continue; (m.get(k) || m.set(k, []).get(k)).push(x); } return m; };
const countTop = (a, f, n = 10) => [...groupBy(a, f)].map(([name, v]) => ({ name, count: v.length })).sort((x, y) => y.count - x.count).slice(0, n);
// 한국 시간 기준 날짜
const kst = (t = Date.now()) => new Date(t + 9 * HOUR).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const addMonths = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10); };
const monthsBetween = (a, b) => { const out = []; let m = a.slice(0, 7) + '-01'; while (m <= b) { out.push(m.slice(0, 7).replace('-', '')); m = addMonths(m, 1); } return out; };

// 동시 호출 제한 (공공데이터포털 초당 제한 보호)
let active = 0; const queue = [];
const limited = async fn => { if (active >= 6) await new Promise(r => queue.push(r)); active++; try { return await fn(); } finally { active--; queue.shift()?.(); } };

class ApiError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
const callApi = (p, params) => limited(async () => {
  const url = `${API}/${p}?${new URLSearchParams({ serviceKey: KEY, _type: 'json', ...params })}`;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
      const text = await r.text();
      let j; try { j = JSON.parse(text); } catch { throw new ApiError(text.match(/<returnAuthMsg>([^<]+)/)?.[1] || `응답 오류 (${r.status})`, text.match(/<returnReasonCode>(\d+)/)?.[1]); }
      const err = j.OpenAPI_ServiceResponse?.cmmMsgHeader;
      if (err) throw new ApiError(err.returnAuthMsg || err.errMsg, String(err.returnReasonCode));
      const h = j.response?.header;
      if (h && !/^0+$/.test(h.resultCode)) throw new ApiError(h.resultMsg, h.resultCode);
      return j.response.body;
    } catch (e) {
      if (['30', '12', '20', '22', '31'].includes(e.code) || i >= 2) throw e;
      await new Promise(r => setTimeout(r, 700 * (i + 1)));
    }
  }
});
const callAll = async (p, params, size = 1000, maxPages = 20) => {
  const out = []; let total = Infinity;
  for (let page = 1; page <= maxPages && out.length < total; page++) {
    const b = await callApi(p, { ...params, numOfRows: size, pageNo: page });
    total = +b.totalCount || 0; const it = arr(b.items?.item); if (!it.length) break; out.push(...it);
  }
  return out;
};
// 파일 캐시 + 동일 요청 합치기 + 장애 시 이전 데이터 사용
const inflight = new Map();
function cached(key, ttl, load) {
  if (inflight.has(key)) return inflight.get(key);
  const f = path.join(CACHE, key + '.json');
  let old; try { old = readJson(f); } catch { try { old = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/seed', key + '.json.gz')))); } catch {} }
  if (old && Date.now() - old.at < ttl) return Promise.resolve(old.data);
  const p = load().then(data => { fs.writeFileSync(f, JSON.stringify({ at: Date.now(), data })); return data; })
    .catch(e => { if (old) return old.data; throw e; }).finally(() => inflight.delete(key));
  inflight.set(key, p);
  // 갱신이 오래 걸리면 이전 자료를 먼저 보여주고 갱신은 뒤에서 계속한다
  return old ? Promise.race([p, new Promise(res => setTimeout(res, 12000, old.data))]) : p;
}

/* ───────── 정적 데이터 (상가·시설) ───────── */
const STORES = readJson(path.join(ROOT, 'data/stores.json'));
const OSM = readJson(path.join(ROOT, 'data/osm.json'));
STORES.rows.forEach(s => { if (/^업소명\s*없음/.test(s.n)) s.n = `${s.s} (상호 미등록)`; });
const storesByPnu = groupBy(STORES.rows, s => s.pnu);
const umdCode = new Map(), storesByRoad = groupBy(STORES.rows, s => s.ra.replace(/^\S+[읍면]\s+/, '').replace(/\s+[\d-]+$/, ''));
for (const s of STORES.rows) { const m = s.ja.match(/^(.*?)\s+(산\s*)?\d+(-\d+)?$/); if (m) umdCode.set(m[1], s.pnu.slice(0, 10)); }

/* ───────── 실거래가 ───────── */
const mem = new Map(); // YYYYMM -> {at, deals}
const monthTtl = ym => { const age = (Date.now() - Date.UTC(+ym.slice(0, 4), +ym.slice(4) - 1, 1)) / DAY; return age < 100 ? 6 * HOUR : age < 400 ? 7 * DAY : 60 * DAY; };
async function month(ym) {
  const ttl = monthTtl(ym), m = mem.get(ym);
  if (m && Date.now() - m.at < Math.min(ttl, 6 * HOUR)) return m.deals;
  const q = { LAWD_CD: LAWD, DEAL_YMD: ym };
  const [trade, rent] = await Promise.all([
    cached(`trade-${ym}`, ttl, () => callAll('1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev', q)),
    cached(`rent-${ym}`, ttl, () => callAll('1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent', q)),
  ]);
  const date = r => `${r.dealYear}-${String(r.dealMonth).padStart(2, '0')}-${String(r.dealDay).padStart(2, '0')}`;
  const base = r => ({ seq: clean(r.aptSeq) || `${r.umdNm}|${r.aptNm}`, date: date(r), area: num(r.excluUseAr), floor: num(r.floor) });
  const deals = [];
  for (const r of trade) {
    register(r); if (r.umdCd) umdCode.set(String(r.umdNm).trim(), LAWD + r.umdCd);
    if (clean(r.cdealType)) continue; // 계약 해제 건 제외
    deals.push({ ...base(r), type: 'sale', price: num(r.dealAmount), dong: clean(r.aptDong), how: clean(r.dealingGbn) });
  }
  for (const r of rent) {
    register(r); const w = num(r.monthlyRent);
    deals.push({ ...base(r), type: w > 0 ? 'wolse' : 'jeonse', price: w > 0 ? w : num(r.deposit), deposit: num(r.deposit), how: clean(r.contractType) });
  }
  mem.set(ym, { at: Date.now(), deals }); return deals;
}
const range = async (from, to) => (await Promise.all(monthsBetween(from, to).map(month))).flat().filter(d => d.date >= from && d.date <= to);

/* ───────── 단지 목록과 좌표 ───────── */
const apts = new Map();
function register(r) {
  const seq = clean(r.aptSeq) || `${r.umdNm}|${r.aptNm}`; let a = apts.get(seq);
  if (!a) apts.set(seq, a = { seq, name: String(r.aptNm).trim(), umd: String(r.umdNm).trim(), jibun: String(r.jibun ?? '').trim(), built: num(r.buildYear) || null });
  if (!a.road) { const rn = clean(r.roadNm); if (rn) a.road = `${rn} ${num(r.roadNmBonbun)}${num(r.roadNmBubun) ? '-' + num(r.roadNmBubun) : ''}`; else if (clean(r.roadnm)) a.road = clean(r.roadnm); }
}
const pnuOf = a => { const c = umdCode.get(a.umd), m = a.jibun.match(/^(산)?\s*(\d+)(?:-(\d+))?$/); return c && m ? { code: c, san: !!m[1], bun: m[2].padStart(4, '0'), ji: (m[3] || '0').padStart(4, '0') } : null; };
const norm = s => s.replace(/\(.*?\)/g, '').replace(/아파트|세종시|세종|[^가-힣a-zA-Z0-9]/g, '').toLowerCase();
const osmApts = OSM.rows.filter(r => r.t.name && (r.t.landuse === 'residential' || r.t.building === 'apartments' || r.t.residential) && !/^\d+동?$/.test(r.t.name)).map(r => ({ ...r, k: norm(r.t.name), v: r.t.name.match(/([가-힣]+마을)\s*(\d+)\s*단지/)?.slice(1).join('') }));
const SEJONG = [36.40, 36.74, 127.12, 127.42];
function locate(a) {
  if (a.loc) return a.loc;
  const p = pnuOf(a), here = p && storesByPnu.get(p.code + (p.san ? '2' : '1') + p.bun + p.ji);
  const st = here?.length ? { y: median(here.map(s => s.y)), x: median(here.map(s => s.x)) } : null;
  const v = a.name.match(/([가-힣]+마을)\s*(\d+)\s*단지/)?.slice(1).join(''), k = norm(a.name);
  // 같은 법정동 상가들의 중심: 이름만 같은 다른 동네 단지를 걸러내는 기준
  a.umdC ??= (() => { const c = umdCode.get(a.umd); const s = c ? STORES.rows.filter(r => r.pnu.startsWith(c)) : []; return s.length ? { y: median(s.map(r => r.y)), x: median(s.map(r => r.x)) } : null; })();
  const ref = st || a.umdC, lim = st ? 500 : 2500;
  let o = osmApts.filter(r => (v ? r.v === v : r.k === k || (k.length >= 5 && r.k.length >= 5 && (r.k.includes(k) || k.includes(r.k)))) && ref && dist(ref.y, ref.x, r.y, r.x) < lim);
  if (o.length) return a.loc = { y: o[0].y, x: o[0].x, exact: true };
  if (st) return a.loc = { ...st, exact: true };
  // 같은 도로의 가장 가까운 건물번호 → 같은 동의 중심 순으로 추정
  const rm = a.road?.match(/^(.*?)\s*(\d+)/), same = rm && storesByRoad.get(rm[1].trim());
  if (same) { const n = s => Math.abs(num(s.ra.match(/([\d-]+)$/)?.[1]) - rm[2]); const b = same.reduce((x, y) => n(y) < n(x) ? y : x); if (n(b) <= 60) return a.loc = { y: b.y, x: b.x, exact: n(b) === 0 }; }
  if (p) { const near = STORES.rows.filter(s => s.pnu.startsWith(p.code)); const n = s => Math.abs(+s.pnu.slice(11, 15) - +p.bun); if (near.length) { const b = near.reduce((x, y) => n(y) < n(x) ? y : x); if (n(b) <= 15) return a.loc = { y: b.y, x: b.x, exact: false }; } }
  return a.loc = a.umdC ? { ...a.umdC, exact: false } : null;
}

/* ───────── TOP10 ───────── */
async function top(q) {
  const type = ['sale', 'jeonse', 'wolse'].includes(q.type) ? q.type : 'sale', today = kst();
  const sort = ['price', 'unit', 'count'].includes(q.sort) ? q.sort : 'price';
  const valid = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && !isNaN(Date.parse(d)) && d >= '2012-07-01';
  let base = valid(q.base) && q.base <= today ? q.base : today, from, to, note = null;
  if (q.mode === 'range') {
    if (!valid(q.from) || !valid(q.to)) throw new ApiError('기간을 확인해 주세요.', '400');
    [from, to] = [q.from, q.to].sort(); if (to > today) to = today; if (from > to) from = to;
    if (monthsBetween(from, to).length > 61) throw new ApiError('기간은 최대 5년까지 선택할 수 있습니다.', '400');
  } else if (q.mode === 'day') {
    if (!q.base) { // 신고 지연(계약 후 30일) 때문에 오늘 거래가 없으면 가장 최근 거래일로
      const recent = (await range(addDays(today, -45), today)).filter(d => d.type === type);
      const last = recent.reduce((m, d) => d.date > m ? d.date : m, ''); if (last && last !== today) { base = last; note = '오늘 계약분은 아직 신고되지 않아 가장 최근 거래일을 보여드립니다.'; }
    }
    from = to = base;
  } else if (q.mode === 'week') { to = base; from = addDays(base, -6); }
  else { to = base; from = addDays(addMonths(base, -1), 1); }
  const deals = (await range(from, to)).filter(d => d.type === type && d.price > 0);
  const val = { price: d => d.price, unit: d => d.price / d.area, count: d => d.price }[sort];
  const list = [...groupBy(deals, d => d.seq)].map(([seq, ds]) => {
    const best = ds.reduce((m, d) => val(d) > val(m) || (val(d) === val(m) && (d.deposit || 0) > (m.deposit || 0)) ? d : m);
    return { seq, count: ds.length, best, rank: sort === 'count' ? ds.length : val(best) };
  }).sort((a, b) => b.rank - a.rank || (b.best.deposit || 0) - (a.best.deposit || 0) || b.best.price - a.best.price).slice(0, 10).map(r => {
    const a = apts.get(r.seq), l = locate(a);
    return { seq: r.seq, name: a.name, umd: a.umd, built: a.built, count: r.count, best: r.best, unit: r.best.price / r.best.area * 3.3058, lat: l?.y, lon: l?.x, exact: l?.exact };
  });
  return { type, sort, mode: q.mode, from, to, today, note, total: deals.length, complexes: new Set(deals.map(d => d.seq)).size, median: median(deals.map(d => d.price)), medianUnit: median(deals.map(d => d.price / d.area * 3.3058)), list };
}

/* ───────── 건축물대장 ───────── */
const COMMUNITY = [
  ['경로당', /경로당|노인정|노인/], ['어린이집', /어린이집|보육/], ['작은도서관', /도서관|문고|도서/], ['주민공동시설', /주민공동|커뮤니티|공동시설|복리시설/],
  ['피트니스', /피트니스|휘트니스|체력단련|헬스|운동시설|운동실/], ['골프연습장', /골프/], ['실내체육관', /체육관|다목적/], ['수영장', /수영/], ['사우나', /사우나|목욕/], ['GX·요가룸', /GX|G\.X|에어로빅|요가/i],
  ['독서실', /독서실|스터디|열람/], ['주민회의실', /회의실|대표회의/], ['카페·라운지', /카페|라운지|휴게/], ['게스트하우스', /게스트/], ['키즈룸·돌봄', /키즈|돌봄|놀이방|맘스|맘스테이션/], ['주민운동시설', /탁구|테니스|배드민턴/],
  ['관리사무소', /관리사무|관리실/], ['경비실', /경비/], ['방재실', /방재/], ['단지 내 상가', /근린생활|상가|소매점|판매시설/], ['지하주차장', /주차장/], ['무인택배', /택배/], ['자전거보관소', /자전거/], ['재활용·폐기물', /재활용|폐기물|쓰레기/],
];
async function ledger(a) {
  let p = pnuOf(a); const code = umdCode.get(a.umd); if (!code) return null;
  const S = '1613000/BldRgstHubService/';
  let raw = p && await ledgerRaw(p);
  if (!raw || !(raw.title.length || raw.recap.length)) { // 실거래 지번과 대장 지번이 다른 단지: 같은 동 총괄표제부에서 도로명·단지명으로 찾기
    const all = await cached(`bld-dong-${code}`, 90 * DAY, () => callAll(S + 'getBrRecapTitleInfo', { sigunguCd: LAWD, bjdongCd: code.slice(5) }, 100, 30));
    const vil = t => String(t).replace(/\s/g, '').match(/([가-힣]+마을)(\d+)단지/)?.slice(1).join('');
    const homes = all.filter(x => num(x.hhldCnt) > 0 || /공동주택/.test(x.mainPurpsCdNm)), hit = homes.find(x => a.road && String(x.newPlatPlc).replace(/\s*\(.*/, '').trim().endsWith(' ' + a.road)) || homes.find(x => vil(a.name) && vil(x.bldNm) === vil(a.name));
    if (!hit) return null;
    // 블록·로트로 등록된 단지(지번 0000)는 같은 동의 다른 단지가 함께 조회되므로 단지명으로 거른다
    const mine = x => x.bldNm === hit.bldNm;
    raw = await cached(`bld-x-${hit.mgmBldrgstPk}`, 90 * DAY, async () => {
      const q = { sigunguCd: LAWD, bjdongCd: code.slice(5), platGbCd: hit.platGbCd, bun: String(hit.bun).padStart(4, '0'), ji: String(hit.ji).padStart(4, '0') };
      const [title, floors] = await Promise.all([callAll(S + 'getBrTitleInfo', q, 100, 10), callAll(S + 'getBrFlrOulnInfo', q, 100, 40).catch(() => [])]);
      return { recap: [hit], title: title.filter(mine), floors: slimFloors(floors.filter(mine)) };
    });
  }
  return summarize(raw);
}
const slimFloors = l => l.filter(f => !/아파트|계단실|^공동주택$/.test(f.etcPurps || '')).map(f => ({ d: f.dongNm, f: f.flrNoNm, u: f.etcPurps || f.mainPurpsCdNm, a: num(f.area) }));
async function ledgerRaw(p) {
  const q = { sigunguCd: LAWD, bjdongCd: p.code.slice(5), platGbCd: p.san ? 1 : 0, bun: p.bun, ji: p.ji }, S = '1613000/BldRgstHubService/';
  return cached(`bld-${p.code}-${p.san ? 1 : 0}${p.bun}${p.ji}`, 90 * DAY, async () => {
    const [recap, title, floors] = await Promise.all([callAll(S + 'getBrRecapTitleInfo', q, 100, 1), callAll(S + 'getBrTitleInfo', q, 100, 3), callAll(S + 'getBrFlrOulnInfo', q, 100, 20).catch(() => [])]);
    return { recap, title, floors: slimFloors(floors) };
  });
}
function summarize(raw) {
  const t = raw.title, r = [...raw.recap].sort((x, y) => num(y.hhldCnt) - num(x.hhldCnt))[0];
  if (!t.length && !r) return null;
  const homes = t.filter(x => num(x.hhldCnt) > 0), sum = (l, k) => l.reduce((s, x) => s + num(x[k]), 0), max = (l, k) => l.reduce((m, x) => Math.max(m, num(x[k])), 0);
  const day = k => { const v = clean(r?.[k]) || t.map(x => clean(x[k])).filter(Boolean).sort().at(-1); return /^\d{8}$/.test(v || '') ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}` : null; };
  const main = homes[0] || t[0] || {};
  const parking = num(r?.totPkngCnt) || ['indrAutoUtcnt', 'oudrAutoUtcnt', 'indrMechUtcnt', 'oudrMechUtcnt'].reduce((s, k) => s + (num(r?.[k]) || sum(t, k)), 0);
  const households = num(r?.hhldCnt) || sum(homes, 'hhldCnt');
  const parts = [...t.filter(x => !num(x.hhldCnt)).map(x => ({ d: x.dongNm, f: '', u: x.etcPurps || x.mainPurpsCdNm, a: 0 })), ...raw.floors];
  const community = COMMUNITY.map(([name, re]) => {
    const hit = parts.filter(x => re.test(x.u || '')); if (!hit.length) return null;
    const own = hit.filter(x => x.a && !/[,，·\/]/.test(x.u)); // 단독 용도로 적힌 층만 면적 합산
    return { name, area: own.length ? Math.round(own.reduce((s, x) => s + x.a, 0)) : null };
  }).filter(Boolean);
  return {
    name: clean(r?.bldNm) || clean(main.bldNm), address: clean(main.newPlatPlc) || clean(r?.newPlatPlc), lot: clean(r?.platPlc) || clean(main.platPlc),
    approved: day('useAprDay'), started: day('stcnsDay'), permitted: day('pmsDay'), households: households || null, buildings: homes.length || num(r?.mainBldCnt) || null,
    maxFloor: max(homes.length ? homes : t, 'grndFlrCnt') || null, minFloor: homes.length ? Math.min(...homes.map(x => num(x.grndFlrCnt)).filter(Boolean)) : null, underground: max(t, 'ugrndFlrCnt') || null,
    parking: parking || null, parkingIn: num(r?.indrAutoUtcnt) + num(r?.indrMechUtcnt) || null, parkingOut: num(r?.oudrAutoUtcnt) + num(r?.oudrMechUtcnt) || null, elevators: sum(t, 'rideUseElvtCnt') || null, emergencyElevators: sum(t, 'emgenUseElvtCnt') || null,
    far: num(r?.vlRat) || num(main.vlRat) || null, bcr: num(r?.bcRat) || num(main.bcRat) || null, landArea: num(r?.platArea) || num(main.platArea) || null, totalArea: num(r?.totArea) || sum(t, 'totArea') || null,
    structure: clean(main.strctCdNm), height: max(homes.length ? homes : t, 'heit') || null, seismic: homes.some(x => x.rserthqkDsgnApplyYn === '1') ? (clean(homes.find(x => clean(x.rserthqkAblty))?.rserthqkAblty) || '적용') : null,
    energy: clean(r?.engrGrade), epi: num(r?.engrEpi) || null, community,
  };
}

/* ───────── K-apt (활용신청 승인 시 자동 활성화) ─────────
   공식 명세(V4/V6/V3)에 맞춰 두었으며, 승인 전에는 '등록되지 않은 서비스키' 응답이 오므로 빈 값으로 처리합니다. */
let kaptBlocked = 0;
const COMMON = ['LaborCost', 'Taxdue', 'VhcleMntncCost', 'EtcCost', 'OfcrkCost', 'ClothingCost', 'EduTraingCost', 'CleaningCost', 'GuardCost', 'DisinfectionCost', 'ElevatorMntncCost', 'HomeNetworkMntncCost', 'RepairsCost', 'FacilityMntncCost', 'SafetyCheckUpCost', 'DisasterPreventionCost', 'ConsignManageFee'].map(x => `getHsmp${x}InfoV3`);
const INDIV = ['HeatCost', 'HotWaterCost', 'GasRentalFee', 'ElectricityCost', 'WaterCost', 'DomesticWasteFee', 'MovingInRepresentationMtg', 'BuildingInsuranceFee', 'ElectionOrpns'].map(x => `getHsmp${x}InfoV2`).concat('getHsmpWaterPurifierTankFeeInfoV3');
async function kapt(a) {
  if (Date.now() - kaptBlocked < HOUR) return { status: 'need-approval' };
  const p = pnuOf(a); if (!p) return { status: 'none' };
  try {
    const list = await cached('kapt-list', 30 * DAY, () => callAll('1613000/AptListService4/getSigunguAptList4', { sigunguCode: LAWD }));
    const v = s => String(s).match(/([가-힣]+마을)\s*(\d+)\s*단지/)?.slice(1).join(''), k = norm(a.name);
    const inDong = list.filter(x => String(x.bjdCode) === p.code);
    const hit = inDong.find(x => v(a.name) && v(x.kaptName) === v(a.name)) || inDong.find(x => norm(x.kaptName) === k) || inDong.find(x => norm(x.kaptName).includes(k) || k.includes(norm(x.kaptName)));
    if (!hit) return { status: 'none' };
    const kaptCode = hit.kaptCode, B = '1613000/AptBasisInfoServiceV6/';
    const info = await cached(`kapt-${kaptCode}`, 30 * DAY, async () => ({ basic: (await callApi(B + 'getAphusBassInfoV6', { kaptCode })).item, detail: (await callApi(B + 'getAphusDtlInfoV6', { kaptCode })).item }));
    let fee = null, feeStatus = 'ok';
    try {
      const searchDate = addMonths(kst(), -3).slice(0, 7).replace('-', '');
      const sums = await cached(`fee-${kaptCode}-${searchDate}`, 30 * DAY, async () => {
        const one = async (svc, op) => { const it = (await callApi(`1613000/${svc}/${op}`, { kaptCode, searchDate })).item || {}; return Object.entries(it).reduce((s, [key, val]) => /^kapt/.test(key) ? s : s + num(val), 0); };
        const [c, i] = await Promise.all([Promise.all(COMMON.map(o => one('AptCmnuseManageCostServiceV3', o))), Promise.all(INDIV.map(o => one('AptIndvdlzManageCostServiceV3', o)))]);
        return { common: c.reduce((x, y) => x + y, 0), indiv: i.reduce((x, y) => x + y, 0) };
      });
      const m = num(info.basic.kaptMarea), n = num(info.basic.kaptdaCnt);
      if (sums.common + sums.indiv > 0 && m) fee = { month: searchDate, perArea: Math.round((sums.common + sums.indiv) / m), commonPerArea: Math.round(sums.common / m), indivPerArea: Math.round(sums.indiv / m), perHome: n ? Math.round((sums.common + sums.indiv) / n) : null };
      else feeStatus = 'none';
    } catch (e) { feeStatus = e.code === '30' ? 'need-approval' : 'error'; }
    return { status: 'ok', kaptCode, ...info, fee, feeStatus };
  } catch (e) { if (['30', '20'].includes(e.code)) { kaptBlocked = Date.now(); return { status: 'need-approval' }; } return { status: 'error' }; }
}

/* ───────── 생활 인프라 ───────── */
const A = (...v) => r => v.includes(r.t.amenity), SH = (...v) => r => v.includes(r.t.shop), nm = r => r.t.name || '';
const BIG = /^(이마트(?!\s*(24|에브리데이))|E-?mart|Costco|코스트코|홈플러스(?!\s*익스프레스)|롯데마트|AK ?플라자|현대프리미엄|트레이더스)/i, LOCAL = /하나로마트|Hanaro|싱싱장터|로컬푸드|자연드림|한살림|초록마을/i;
const REAL_RAIL = ['오송', '조치원', '전의', '부강'];
const INFRA = [ // [그룹, 항목, 반경, OSM 조건, 상가 조건]
  ['교통', '버스정류장', 1500, r => r.t.highway === 'bus_stop'],
  ['교통', '철도역', 40000, r => r.t.railway === 'station' && REAL_RAIL.includes(nm(r))],
  ['교통', '버스터미널', 30000, r => r.t.amenity === 'bus_station' && /터미널|청사/.test(nm(r))],
  ['교통', '주차장', 1000, r => r.t.amenity === 'parking' && nm(r) && !/private|no/.test(r.t.access || '')],
  ['교통', '주유·충전소', 4000, A('fuel', 'charging_station'), s => /주유소|가스 충전소/.test(s.s)],
  ['교육', '유치원', 1500, r => r.t.amenity === 'kindergarten' && !/어린이집/.test(nm(r))],
  ['교육', '초등학교', 3000, r => r.t.amenity === 'school' && /초등학교|초$/.test(nm(r))],
  ['교육', '중학교', 3000, r => r.t.amenity === 'school' && /중학교|중$/.test(nm(r))],
  ['교육', '고등학교', 5000, r => r.t.amenity === 'school' && /고등학교|고$|국제고|영재학교/.test(nm(r))],
  ['교육', '어린이집', 1000, r => r.t.amenity === 'childcare' || (r.t.amenity === 'kindergarten' && /어린이집/.test(nm(r)))],
  ['교육', '도서관', 3000, A('library')],
  ['교육', '입시·교과학원', 1000, null, s => s.s === '입시·교과학원'],
  ['장보기', '대형마트·쇼핑몰', 12000, r => r.t.shop && BIG.test(nm(r))],
  ['장보기', '로컬푸드·농협', 4000, r => r.t.shop && LOCAL.test(nm(r))],
  ['장보기', '슈퍼·식료품', 1000, SH('supermarket'), s => s.s === '슈퍼마켓' || s.s === '채소/과일 소매업' || s.s === '정육점'],
  ['장보기', '편의점', 1000, null, s => s.s === '편의점'],
  ['의료', '병원·종합병원', 8000, A('hospital'), s => /종합병원|일반병원|한방병원/.test(s.s)],
  ['의료', '내과·소아과', 2500, null, s => s.s === '내과/소아과 의원'],
  ['의료', '치과', 1500, null, s => /치과/.test(s.s)],
  ['의료', '한의원', 1500, null, s => s.s === '한의원'],
  ['의료', '약국', 1500, A('pharmacy'), s => s.s === '약국'],
  ['의료', '동물병원', 3000, null, s => s.s === '동물병원'],
  ['생활·행정', '은행', 2000, A('bank')],
  ['생활·행정', '우체국', 4000, A('post_office')],
  ['생활·행정', '주민센터·복컴', 4000, r => ['townhall', 'community_centre'].includes(r.t.amenity) && /복합커뮤니티|주민센터|행정복지|읍사무소|면사무소/.test(nm(r))],
  ['생활·행정', '경찰·지구대', 5000, A('police')],
  ['생활·행정', '소방서', 8000, A('fire_station')],
  ['여가', '공원', 2000, r => r.t.leisure === 'park' && nm(r)],
  ['여가', '영화관', 10000, A('cinema')],
  ['여가', '공연·전시', 8000, r => ['theatre', 'arts_centre'].includes(r.t.amenity) || r.t.tourism === 'museum'],
  ['여가', '헬스·필라테스', 1000, null, s => /헬스장|요가\/필라테스/.test(s.s)],
  ['여가', '수영장', 5000, r => r.t.leisure === 'swimming_pool' && nm(r), s => s.s === '수영장'],
];
const infraPts = INFRA.map(([g, name, radius, o, s]) => {
  const pts = [...(o ? OSM.rows.filter(o).map(r => ({ n: nm(r) || name, y: r.y, x: r.x })) : []), ...(s ? STORES.rows.filter(s).map(r => ({ n: r.n + (r.b ? ` ${r.b}` : ''), y: r.y, x: r.x })) : [])];
  return { g, name, radius, pts };
});
const walkMin = m => Math.max(1, Math.round(m * 1.3 / 67)); // 직선거리에 우회계수 1.3, 분속 67m
function infra(y, x) {
  return infraPts.map(({ g, name, radius, pts }) => {
    const near = pts.map(p => ({ ...p, d: dist(y, x, p.y, p.x) })).filter(p => p.d <= radius).sort((a, b) => a.d - b.d), seen = [];
    // 같은 시설의 중복 표기(OSM·상가DB, 길 양쪽 정류장) 정리
    for (const p of near) if (!seen.some(q => norm(q.n) === norm(p.n) && dist(p.y, p.x, q.y, q.x) < 150)) seen.push(p);
    return { group: g, name, radius, count: seen.length, within1k: seen.filter(p => p.d <= 1000).length, items: seen.slice(0, 5).map(p => ({ ...p, walk: walkMin(p.d) })) };
  });
}

/* ───────── 상권 ───────── */
const BRANDS = { '스타벅스': /스타벅스/, '투썸플레이스': /투썸/, '이디야': /이디야/, '메가커피': /메가(엠지씨|MGC)?커피|메가엠지씨|메가MGC/i, '컴포즈커피': /컴포즈/, '빽다방': /빽다방/, '파리바게뜨': /파리바게/, '뚜레쥬르': /뚜레쥬르/, '배스킨라빈스': /배스킨|베스킨/, '던킨': /던킨/, 'CU': /^(씨유|CU)/i, 'GS25': /지에스25|GS25/i, '세븐일레븐': /세븐일레븐/, '이마트24': /이마트24/, '맥도날드': /맥도날드/, '롯데리아': /롯데리아/, '버거킹': /버거킹/, '맘스터치': /맘스터치/, '써브웨이': /써브웨이|서브웨이/, 'BBQ': /비비큐|BBQ/i, 'BHC': /비에이치씨|BHC/i, '교촌치킨': /교촌/, '본죽': /본죽/, '올리브영': /올리브영/, '다이소': /다이소/, '노브랜드': /노브랜드/ };
const KEYBIZ = [['음식점', s => s.l === '음식' && !/카페|주점|주류|맥주|빵|아이스크림/.test(s.s)], ['카페', s => s.s === '카페'], ['베이커리·디저트', s => /빵\/도넛|아이스크림|떡\/한과/.test(s.s)], ['치킨·피자·버거', s => /^(치킨|피자|버거)$/.test(s.s)], ['주점', s => s.m === '주점'], ['편의점', s => s.s === '편의점'], ['슈퍼·식료품', s => s.s === '슈퍼마켓' || s.m === '식료품 소매'], ['교과학원', s => s.s === '입시·교과학원'], ['예체능·기타학원', s => s.m === '기타 교육'], ['독서실·스터디카페', s => /독서실/.test(s.s)], ['미용·네일·피부', s => s.m === '이용·미용'], ['세탁소', s => s.m === '세탁'], ['병·의원', s => s.l === '보건의료'], ['약국', s => s.s === '약국'], ['헬스·필라테스', s => /헬스장|필라테스/.test(s.s)], ['골프·스포츠', s => s.m === '스포츠 서비스' && !/헬스/.test(s.s)], ['노래방·PC방·오락', s => s.m === '유원지·오락'], ['반려동물', s => /애완|동물병원/.test(s.s)], ['자동차 정비·세차', s => s.m === '자동차 수리·세차'], ['부동산', s => s.l === '부동산']];
const cityMix = groupBy(STORES.rows, s => s.l), dongRank = countTop(STORES.rows, s => s.ad, 50);
function commerce(y, x, radius) {
  const all = STORES.rows.map(s => ({ s, d: dist(y, x, s.y, s.x) })).filter(e => e.d <= 1000).sort((a, b) => a.d - b.d);
  const inR = all.filter(e => e.d <= radius), rows = inR.map(e => e.s), n = rows.length, food = rows.filter(s => s.l === '음식');
  const firstFloor = rows.filter(s => s.f), floorName = f => /^(-|B|지)/i.test(f) ? '지하' : +f === 1 ? '1층' : +f === 2 ? '2층' : +f === 3 ? '3층' : +f >= 4 ? '4층 이상' : null;
  const dong = rows.length ? countTop(rows, s => s.ad, 1)[0].name : null;
  return {
    radius, stdrYm: STORES.stdrYm, total: n, density: Math.round(n / (Math.PI * (radius / 1000) ** 2)), rings: [300, 500, 1000].map(r => ({ r, count: all.filter(e => e.d <= r).length })),
    large: [...groupBy(rows, s => s.l)].map(([name, v]) => ({ name, count: v.length, share: v.length / n, city: (cityMix.get(name)?.length || 0) / STORES.rows.length })).sort((a, b) => b.count - a.count),
    small: countTop(rows, s => s.s, 12), food: countTop(food, s => s.m.trim(), 9), foodTotal: food.length,
    key: KEYBIZ.map(([name, f]) => { const e = inR.filter(q => f(q.s)); return { name, count: e.length, near: e[0] ? { n: e[0].s.n, d: e[0].d } : null }; }),
    brands: Object.entries(BRANDS).map(([name, re]) => { const e = inR.filter(q => re.test(q.s.n)); return { name, count: e.length, d: e[0]?.d }; }).filter(b => b.count).sort((a, b) => b.count - a.count || a.d - b.d),
    buildings: countTop(rows, s => s.bd || null, 8).map(b => { const s = inR.find(e => e.s.bd === b.name); return { ...b, d: s.d, ra: s.s.ra }; }),
    streets: countTop(rows, s => s.ra.replace(/^\S+[읍면]\s+/, '').replace(/\s+[\d-]+$/, '') || null, 6),
    floors: ['지하', '1층', '2층', '3층', '4층 이상'].map(name => ({ name, count: firstFloor.filter(s => floorName(s.f) === name).length })), floorKnown: firstFloor.length,
    dong: dong && { name: dong, count: dongRank.find(d => d.name === dong).count, rank: dongRank.findIndex(d => d.name === dong) + 1, of: dongRank.length, list: dongRank.slice(0, 10) },
    stores: inR.map(({ s, d }) => [s.n + (s.b ? ` ${s.b}` : ''), s.l, s.s, s.ra + (s.bd ? ` (${s.bd})` : ''), s.f ? s.f + '층' : '', d, s.y, s.x]),
  };
}

/* ───────── 단지 상세 ───────── */
async function detail(seq) {
  const today = kst(), from = addMonths(today, -HISTORY_MONTHS + 1).slice(0, 8) + '01';
  const all = await range(from, today), a = apts.get(seq); if (!a) throw new ApiError('단지를 찾을 수 없습니다.', '404');
  const l = locate(a), history = all.filter(d => d.seq === seq).sort((x, y) => x.date < y.date ? 1 : -1);
  let led = null, ledErr = false; const [k] = await Promise.all([kapt(a), ledger(a).then(v => led = v, () => ledErr = true)]);
  const yr = addMonths(today, -12), in12 = history.filter(d => d.date > yr), sale12 = in12.filter(d => d.type === 'sale');
  const years = groupBy(all.filter(d => d.date > yr && d.type === 'sale'), d => apts.get(d.seq).umd === a.umd ? 'd' : null).get('d') || [];
  const unit = ds => median(ds.map(d => d.price / d.area * 3.3058));
  // 전세가율: 같은 면적(반올림)끼리 최근 12개월 중위값 비교 후 거래가 많은 면적 채택
  const ratio = [...groupBy(in12, d => Math.round(d.area))].map(([ar, ds]) => { const s = ds.filter(d => d.type === 'sale'), j = ds.filter(d => d.type === 'jeonse'); return s.length && j.length ? { area: ar, n: s.length + j.length, v: median(j.map(d => d.price)) / median(s.map(d => d.price)) } : null; }).filter(Boolean).sort((x, y) => y.n - x.n)[0] || null;
  return { seq, name: a.name, umd: a.umd, jibun: a.jibun, road: a.road, built: a.built, lat: l?.y, lon: l?.x, exact: l?.exact, ledger: led, ledgerError: ledErr, kapt: k, history, historyFrom: from,
    stats: { sale: sale12.length, jeonse: in12.filter(d => d.type === 'jeonse').length, wolse: in12.filter(d => d.type === 'wolse').length, unit: unit(sale12), umdUnit: unit(years), ratio },
    infra: l ? infra(l.y, l.x) : [] };
}

/* ───────── 웹 서버 ───────── */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };
const PUB = path.join(ROOT, 'public');
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), q = Object.fromEntries(u.searchParams);
  const send = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    if (u.pathname === '/api/top') return send(200, await top(q));
    if (u.pathname === '/api/apt') return send(200, await detail(q.seq));
    if (u.pathname === '/api/commerce') { const r = [300, 500, 1000].includes(+q.r) ? +q.r : 500, y = +q.lat, x = +q.lon; if (!(y > SEJONG[0] && y < SEJONG[1] && x > SEJONG[2] && x < SEJONG[3])) return send(400, { error: '위치가 올바르지 않습니다.' }); return send(200, commerce(y, x, r)); }
    if (u.pathname === '/api/office') return send(200, readJson(path.join(ROOT, 'data/office-area.json')));
    if (u.pathname.startsWith('/api/')) return send(404, { error: '없는 주소입니다.' });
    const f = path.normalize(path.join(PUB, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)));
    if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': (MIME[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' }); fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(u.pathname, e.message);
    const code = e.code === '400' ? 400 : e.code === '404' ? 404 : 502;
    send(code, { error: code === 502 ? '국토교통부 서버에서 데이터를 받지 못했습니다. 잠시 후 다시 시도해 주세요.' : e.message });
  }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? `이미 실행 중입니다. http://localhost:${PORT} 을 여세요.` : e.message); process.exit(1); }).listen(PORT, () => {
  console.log(`세종시 아파트 TOP10  ▶  http://localhost:${PORT}`);
  range(addMonths(kst(), -HISTORY_MONTHS + 1), kst()).then(d => console.log(`실거래 ${d.length.toLocaleString()}건 준비 완료`)).catch(e => console.error('사전 로딩 실패:', e.message));
});
