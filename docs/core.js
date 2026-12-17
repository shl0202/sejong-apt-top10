// 서버(server.js)와 공개 웹페이지(docs/)가 함께 쓰는 계산 코드
(function (root, make) { const c = make(); if (typeof module === 'object' && module.exports) module.exports = c; else root.core = c; })(typeof self !== 'undefined' ? self : this, () => {
const DAY = 864e5;
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dist = (y1, x1, y2, x2) => { const r = Math.PI / 180, a = Math.sin((y2 - y1) * r / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin((x2 - x1) * r / 2) ** 2; return Math.round(12742000 * Math.asin(Math.sqrt(a))); };
const groupBy = (a, f) => { const m = new Map(); for (const x of a) { const k = f(x); if (k == null) continue; (m.get(k) || m.set(k, []).get(k)).push(x); } return m; };
const countTop = (a, f, n = 10) => [...groupBy(a, f)].map(([name, v]) => ({ name, count: v.length })).sort((x, y) => y.count - x.count).slice(0, n);
const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const addMonths = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10); };
const monthsBetween = (a, b) => { const out = []; let m = a.slice(0, 7) + '-01'; while (m <= b) { out.push(m.slice(0, 7).replace('-', '')); m = addMonths(m, 1); } return out; };

class ApiError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

const BRANDS = { '스타벅스': /스타벅스/, '투썸플레이스': /투썸/, '이디야': /이디야/, '메가커피': /메가(엠지씨|MGC)?커피|메가엠지씨|메가MGC/i, '컴포즈커피': /컴포즈/, '빽다방': /빽다방/, '파리바게뜨': /파리바게/, '뚜레쥬르': /뚜레쥬르/, '배스킨라빈스': /배스킨|베스킨/, '던킨': /던킨/, 'CU': /^(씨유|CU)/i, 'GS25': /지에스25|GS25/i, '세븐일레븐': /세븐일레븐/, '이마트24': /이마트24/, '맥도날드': /맥도날드/, '롯데리아': /롯데리아/, '버거킹': /버거킹/, '맘스터치': /맘스터치/, '써브웨이': /써브웨이|서브웨이/, 'BBQ': /비비큐|BBQ/i, 'BHC': /비에이치씨|BHC/i, '교촌치킨': /교촌/, '본죽': /본죽/, '올리브영': /올리브영/, '다이소': /다이소/, '노브랜드': /노브랜드/ };
const KEYBIZ = [['음식점', s => s.l === '음식' && !/카페|주점|주류|맥주|빵|아이스크림/.test(s.s)], ['카페', s => s.s === '카페'], ['베이커리·디저트', s => /빵\/도넛|아이스크림|떡\/한과/.test(s.s)], ['치킨·피자·버거', s => /^(치킨|피자|버거)$/.test(s.s)], ['주점', s => s.m === '주점'], ['편의점', s => s.s === '편의점'], ['슈퍼·식료품', s => s.s === '슈퍼마켓' || s.m === '식료품 소매'], ['교과학원', s => s.s === '입시·교과학원'], ['예체능·기타학원', s => s.m === '기타 교육'], ['독서실·스터디카페', s => /독서실/.test(s.s)], ['미용·네일·피부', s => s.m === '이용·미용'], ['세탁소', s => s.m === '세탁'], ['병·의원', s => s.l === '보건의료'], ['약국', s => s.s === '약국'], ['헬스·필라테스', s => /헬스장|필라테스/.test(s.s)], ['골프·스포츠', s => s.m === '스포츠 서비스' && !/헬스/.test(s.s)], ['노래방·PC방·오락', s => s.m === '유원지·오락'], ['반려동물', s => /애완|동물병원/.test(s.s)], ['자동차 정비·세차', s => s.m === '자동차 수리·세차'], ['부동산', s => s.l === '부동산']];
const prepareStores = STORES => { STORES.rows.forEach(s => { if (/^업소명\s*없음/.test(s.n)) s.n = `${s.s} (상호 미등록)`; }); return STORES; };
function makeCommerce(STORES) {
const cityMix = groupBy(STORES.rows, s => s.l), dongRank = countTop(STORES.rows, s => s.ad, 50);
return function commerce(y, x, radius) {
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
}

async function top(q, { today, range, apt, min = '2012-07-01' }) {
  const type = ['sale', 'jeonse', 'wolse'].includes(q.type) ? q.type : 'sale';
  const sort = ['price', 'unit', 'count'].includes(q.sort) && !(q.apt && q.sort === 'count') ? q.sort : 'price';
  // 동(읍·면 포함) 또는 단지로 좁히기. 단지를 고르면 그 단지의 거래 한 건 한 건을 순위로 매긴다
  const pick = d => q.apt ? d.seq === q.apt : !q.dong || apt(d.seq).umd.split(' ')[0] === q.dong;
  const valid = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && !isNaN(Date.parse(d)) && d >= min;
  let base = valid(q.base) && q.base <= today ? q.base : today, from, to, note = null;
  if (q.mode === 'range') {
    const clamp = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && d < min ? min : d; q = { ...q, from: clamp(q.from), to: clamp(q.to) }; // 자료 시작일 이전은 시작일로
    if (!valid(q.from) || !valid(q.to)) throw new ApiError('기간을 확인해 주세요.', '400');
    [from, to] = [q.from, q.to].sort(); if (to > today) to = today; if (from > to) from = to;
    if (monthsBetween(from, to).length > 61) throw new ApiError('기간은 최대 5년까지 선택할 수 있습니다.', '400');
  } else if (q.mode === 'day') {
    if (!q.base) { // 신고 지연(계약 후 30일) 때문에 오늘 거래가 없으면 가장 최근 거래일로
      const recent = (await range(addDays(today, -45), today)).filter(d => d.type === type && pick(d));
      const last = recent.reduce((m, d) => d.date > m ? d.date : m, ''); if (last && last !== today) { base = last; note = '오늘 계약분은 아직 신고되지 않아 가장 최근 거래일을 보여드립니다.'; }
    }
    from = to = base;
  } else if (q.mode === 'week') { to = base; from = addDays(base, -6); }
  else { to = base; from = addDays(addMonths(base, -1), 1); }
  const deals = (await range(from, to)).filter(d => d.type === type && d.price > 0 && pick(d));
  const val = { price: d => d.price, unit: d => d.price / d.area, count: d => d.price }[sort];
  const list = (q.apt ? deals.map(d => [d.seq, [d]]) : [...groupBy(deals, d => d.seq)]).map(([seq, ds]) => {
    const best = ds.reduce((m, d) => val(d) > val(m) || (val(d) === val(m) && (d.deposit || 0) > (m.deposit || 0)) ? d : m);
    return { seq, count: ds.length, best, rank: sort === 'count' ? ds.length : val(best) };
  }).sort((a, b) => b.rank - a.rank || (b.best.deposit || 0) - (a.best.deposit || 0) || b.best.price - a.best.price).slice(0, 10).map(r => {
    const a = apt(r.seq);
    return { seq: r.seq, name: a.name, umd: a.umd, built: a.built, count: r.count, best: r.best, unit: r.best.price / r.best.area * 3.3058, lat: a.lat, lon: a.lon, exact: a.exact };
  });
  return { type, sort, mode: q.mode, from, to, today, note, total: deals.length, complexes: new Set(deals.map(d => d.seq)).size, median: median(deals.map(d => d.price)), medianUnit: median(deals.map(d => d.price / d.area * 3.3058)), list };
}

return { median, dist, groupBy, countTop, addDays, addMonths, monthsBetween, ApiError, prepareStores, makeCommerce, top };
});
