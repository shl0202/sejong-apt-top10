// cache/ 의 실거래·건축물대장 자료를 압축해 data/seed/ 에 저장합니다. (새 서버의 첫 실행을 빠르게)
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const from = path.join(__dirname, '../cache'), to = path.join(__dirname, '../data/seed');
fs.mkdirSync(to, { recursive: true });
const files = fs.readdirSync(from).filter(f => /^(trade|rent|bld)-.*\.json$/.test(f));
for (const f of files) fs.writeFileSync(path.join(to, f + '.gz'), zlib.gzipSync(fs.readFileSync(path.join(from, f)), { level: 9 }));
console.log(`${files.length}개 저장`);
