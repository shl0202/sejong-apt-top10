// 서버 없이 열리는 공개용 웹페이지를 docs/ 에 만듭니다 (GitHub Pages).  실행: node scripts/build-pages.js
const fs = require('fs'), path = require('path');
const S = require('../server.js'), core = require('../public/core.js');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'docs');
const write = (f, o) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof o === 'string' ? o : JSON.stringify(o)); };
(async () => {
  const today = S.kst(), min = core.addMonths(today, -S.HISTORY_MONTHS + 1).slice(0, 8) + '01';
  const all = await S.range(min, today), seqs = [...new Set(all.map(d => d.seq))];
  // 임시 폴더 없이 바로 쓰되, 자료를 모두 모은 뒤에만 기존 docs 를 교체
  const details = []; for (let i = 0; i < seqs.length; i += 4) { details.push(...await Promise.all(seqs.slice(i, i + 4).map(S.detail))); if (i % 40 === 0) console.log(`단지 ${i}/${seqs.length}`); }
  const bad = details.filter(d => d.ledgerError).length; if (bad > 10) throw new Error(`건축물대장을 ${bad}곳에서 받지 못했습니다. 잠시 후 다시 실행해 주세요.`);
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const f of ['app.js', 'core.js', 'style.css', 'logo.svg']) fs.cpSync(path.join(ROOT, 'public', f), path.join(OUT, f));
  const v = Date.now().toString(36);
  write('index.html', fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8').replace('<script src="app.js"></script>', `<script src="core.js?${v}"></script>\n<script src="static-api.js?${v}"></script>\n<script src="app.js?${v}"></script>`).replace('href="style.css"', `href="style.css?${v}"`));
  const no = new Map(seqs.map((s, i) => [s, i])), T = { sale: 0, jeonse: 1, wolse: 2 }, months = core.groupBy(all, d => d.date.slice(0, 7).replace('-', ''));
  for (const [m, ds] of months) write(`api/m/${m}.json`, ds.map(d => [no.get(d.seq), +d.date.slice(8), T[d.type], d.price, d.deposit || 0, d.area, d.floor]));
  details.forEach((d, i) => write(`api/apt/${i}.json`, d));
  write('api/stores.json', fs.readFileSync(path.join(ROOT, 'data/stores.json'), 'utf8')); write('api/office.json', fs.readFileSync(path.join(ROOT, 'data/office-area.json'), 'utf8'));
  write('static-api.js', `// 자동 생성 파일 (scripts/build-pages.js)
window.STATIC_MIN = '${min}';
window.STATIC_NOTE = '자료 기준일: ${today.replace(/-/g, '.')} · ';
window.staticApi = (() => {
  const V = '${v}', TODAY = '${today}', TYPES = ['sale', 'jeonse', 'wolse'], memo = {};
  const get = f => memo[f] ??= fetch('api/' + f + '.json?' + V).then(r => { if (!r.ok) throw new Error('자료를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'); return r.json(); }).catch(e => { delete memo[f]; throw e; });
  const apts = get('apts'); let commerce;
  const range = async (from, to) => { const A = await apts, ms = core.monthsBetween(from < STATIC_MIN ? STATIC_MIN : from, to);
    return (await Promise.all(ms.map(async m => HAVE.has(m) ? (await get('m/' + m)).map(([i, d, t, price, deposit, area, floor]) => ({ seq: A[i].seq, date: m.slice(0, 4) + '-' + m.slice(4) + '-' + String(d).padStart(2, '0'), type: TYPES[t], price, deposit, area, floor })) : []))).flat().filter(d => d.date >= from && d.date <= to); };
  const HAVE = new Set(${JSON.stringify([...months.keys()])});
  return async (p, q) => {
    const A = await apts;
    if (p === 'top') { const by = new Map(A.map(a => [a.seq, a])); return core.top(q, { today: TODAY, min: STATIC_MIN, range, apt: s => by.get(s) }); }
    if (p === 'apt') return get('apt/' + A.findIndex(a => a.seq === q.seq));
    if (p === 'commerce') { commerce ??= core.makeCommerce(core.prepareStores(await get('stores'))); return commerce(+q.lat, +q.lon, +q.r); }
    return get(p);
  };
})();
`);
  write('api/apts.json', details.map(d => ({ seq: d.seq, name: d.name, umd: d.umd, built: d.built, lat: d.lat, lon: d.lon, exact: d.exact })));
  write('.nojekyll', '');
  console.log(`완료: 단지 ${seqs.length}곳, 거래 ${all.length}건, 대장 없음 ${details.filter(d => !d.ledger).length}곳, 실패 ${bad}곳`);
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
