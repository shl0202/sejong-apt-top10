// 상가업소(소상공인시장진흥공단)와 주변시설(OpenStreetMap) 데이터를 새로 받아 data/ 에 저장합니다.
// 실행: node scripts/update-data.js   (분기에 한 번 정도면 충분합니다)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
process.loadEnvFile(path.join(ROOT, '.env'));
const KEY = process.env.DATA_GO_KR_KEY;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const save = (f, o) => fs.writeFileSync(path.join(ROOT, 'data', f), JSON.stringify(o));

async function stores() {
  const rows = []; let total = 1, page = 1, stdrYm = '';
  while (rows.length < total) {
    const u = `https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInDong?serviceKey=${KEY}&divId=ctprvnCd&key=36&numOfRows=1000&pageNo=${page}&type=json`;
    const j = await (await fetch(u)).json();
    if (!j.body?.items?.length) break;
    total = j.body.totalCount; stdrYm = j.header.stdrYm;
    for (const s of j.body.items) rows.push({
      n: s.bizesNm, b: s.brchNm, l: s.indsLclsNm, m: s.indsMclsNm, s: s.indsSclsNm, ad: s.adongNm,
      pnu: s.lnoCd, ja: s.lnoAdr.replace(/^(세종특별자치시\s*)+/, ''), ra: s.rdnmAdr.replace(/^(세종특별자치시\s*)+/, ''),
      bd: s.bldNm, dn: s.dongNo, f: s.flrNo, h: s.hoNo, x: +(+s.lon).toFixed(6), y: +(+s.lat).toFixed(6) });
    console.log(`상가 ${rows.length}/${total}`); page++;
  }
  if (rows.length < total * 0.95) throw new Error(`상가 데이터가 덜 받아졌습니다 (${rows.length}/${total})`);
  save('stores.json', { stdrYm, rows });
}
async function overpass(q) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'apt-dashboard/1.0' }, body: new URLSearchParams({ data: q }) });
    if (r.ok) return r.json();
    console.log('지도 서버 혼잡, 재시도…', r.status); await sleep(15000 * (i + 1));
  }
  throw new Error('OpenStreetMap 서버 응답 없음');
}
async function osm() {
  const j = await overpass(`[out:json][timeout:150][bbox:36.40,127.12,36.74,127.42];(
nwr[highway=bus_stop];
nwr[amenity~"^(school|kindergarten|childcare|hospital|clinic|doctors|pharmacy|library|community_centre|townhall|police|fire_station|post_office|bank|parking|charging_station|fuel|cinema|theatre|university|college|marketplace|arts_centre)$"];
nwr[shop~"^(supermarket|mall|department_store|convenience|wholesale)$"];
nwr[leisure~"^(park|sports_centre|fitness_centre|playground|swimming_pool)$"][name];
nwr[railway=station];nwr[amenity=bus_station];nwr[tourism=museum];
nwr[landuse=residential][name];nwr[building=apartments][name];nwr[residential][name];
);out center tags;`);
  const rows = j.elements.map(e => ({ t: e.tags, y: e.lat ?? e.center?.lat, x: e.lon ?? e.center?.lon })).filter(e => e.x);
  save('osm.json', { at: j.osm3s.timestamp_osm_base, rows }); console.log('시설', rows.length);
}
async function officeMap() {
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/stores.json'))).rows.filter(r => /다정중앙로 77$/.test(r.ra));
  const y = s.reduce((a, r) => a + r.y, 0) / s.length, x = s.reduce((a, r) => a + r.x, 0) / s.length;
  const bb = [x - .0062, y - .0042, x + .0062, y + .0042].map(v => v.toFixed(5)).join(',');
  const r = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${bb}`, { headers: { 'User-Agent': 'apt-dashboard/1.0' } });
  if (!r.ok) throw new Error(`OpenStreetMap 응답 오류 ${r.status}`);
  const all = (await r.json()).elements, node = new Map(all.filter(e => e.type === 'node').map(e => [e.id, e]));
  const j = { elements: all.filter(e => e.tags && (e.type === 'node' ? e.tags.highway === 'bus_stop' : e.type === 'way' && (e.tags.highway || e.tags.building || e.tags.leisure === 'park' || e.tags.amenity === 'school' || e.tags.waterway || e.tags.landuse === 'residential')))
    .map(e => e.type === 'node' ? { type: e.type, tags: e.tags, lat: e.lat, lon: e.lon } : { type: e.type, tags: e.tags, geometry: e.nodes.map(n => node.get(n)).filter(Boolean).map(n => ({ lat: n.lat, lon: n.lon })) }) };
  save('office-area.json', { x, y, elements: j.elements }); console.log('약도', x, y, j.elements.length);
}
(async () => { const only = process.argv[2]; const jobs = { stores, osm, officeMap };
  for (const k of Object.keys(jobs)) if (!only || only === k) await jobs[k]();
})().catch(e => { console.error(e.message); process.exit(1); });
