// 자동 생성 파일 (scripts/build-pages.js)
window.STATIC_MIN = '2024-01-01';
window.STATIC_NOTE = '자료 기준일: 2026.12.17 · ';
window.staticApi = (() => {
  const V = 'mxrjbexu', TODAY = '2026-12-17', TYPES = ['sale', 'jeonse', 'wolse'], memo = {};
  const get = f => memo[f] ??= fetch('api/' + f + '.json?' + V).then(r => { if (!r.ok) throw new Error('자료를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'); return r.json(); }).catch(e => { delete memo[f]; throw e; });
  const apts = get('apts'); let commerce;
  const range = async (from, to) => { const A = await apts, ms = core.monthsBetween(from < STATIC_MIN ? STATIC_MIN : from, to);
    return (await Promise.all(ms.map(async m => HAVE.has(m) ? (await get('m/' + m)).map(([i, d, t, price, deposit, area, floor]) => ({ seq: A[i].seq, date: m.slice(0, 4) + '-' + m.slice(4) + '-' + String(d).padStart(2, '0'), type: TYPES[t], price, deposit, area, floor })) : []))).flat().filter(d => d.date >= from && d.date <= to); };
  const HAVE = new Set(["202401","202402","202403","202404","202405","202406","202407","202408","202409","202410","202411","202412","202501","202502","202503","202504","202505","202506","202507","202508","202509","202510","202511","202512","202601","202602","202603","202604","202605","202606","202607","202608","202609","202610","202611","202612"]);
  return async (p, q) => {
    const A = await apts;
    if (p === 'top') { const by = new Map(A.map(a => [a.seq, a])); return core.top(q, { today: TODAY, min: STATIC_MIN, range, apt: s => by.get(s) }); }
    if (p === 'apt') return get('apt/' + A.findIndex(a => a.seq === q.seq));
    if (p === 'commerce') { commerce ??= core.makeCommerce(core.prepareStores(await get('stores'))); return commerce(+q.lat, +q.lon, +q.r); }
    return get(p);
  };
})();
