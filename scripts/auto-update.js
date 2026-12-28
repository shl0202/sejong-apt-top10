// 최신 실거래 자료로 공개 웹페이지를 다시 만들어 올립니다. 실행: node scripts/auto-update.js
// 윈도우 작업 스케줄러가 매주 실행하며, 결과는 cache/auto-update.log 에 남습니다.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), LOG = path.join(ROOT, 'cache/auto-update.log');
fs.mkdirSync(path.dirname(LOG), { recursive: true });
const log = s => { const t = `[${new Date().toLocaleString('ko-KR')}] ${s}`; console.log(t); fs.appendFileSync(LOG, t + '\n'); };
const run = (cmd, args, min = 5) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: min * 60000, windowsHide: true, maxBuffer: 1e8, env: { ...process.env, GCM_INTERACTIVE: 'never', GIT_TERMINAL_PROMPT: '0' } });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim() };
};
const must = (what, r) => { if (!r.ok) throw new Error(`${what}: ${r.out.slice(-400)}`); return r.out; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  log('업데이트 시작');
  const branch = must('저장소 확인', run('git', ['branch', '--show-current']));
  if (branch !== 'main') throw new Error(`지금 작업 중인 갈래가 main 이 아니라 멈췄습니다 (${branch})`);
  for (let i = 1; ; i++) {
    const r = run(process.execPath, ['scripts/build-pages.js'], 20);
    if (r.ok) { log(r.out.split('\n').at(-1)); break; }
    log(`자료 받기 실패 (${i}번째): ${r.out.slice(-300)}`);
    if (i === 3) throw new Error('자료를 받지 못해 멈췄습니다. 기존 공개 페이지는 그대로입니다.');
    await wait(5 * 60000);
  }
  // API 키가 공개 폴더에 섞이지 않았는지 확인
  const key = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/^DATA_GO_KR_KEY=["']?([^"'\s]+)/m)?.[1];
  if (!key) throw new Error('.env 에서 키를 찾지 못했습니다.');
  for (const f of fs.readdirSync(path.join(ROOT, 'docs'), { recursive: true, withFileTypes: true })) if (f.isFile() && fs.readFileSync(path.join(f.parentPath, f.name)).includes(key)) throw new Error('공개 폴더에서 API 키가 발견되어 멈췄습니다.');
  must('파일 담기', run('git', ['add', '--', 'docs']));
  if (!run('git', ['diff', '--cached', '--quiet', '--', 'docs']).ok) must('기록', run('git', ['commit', '-m', '공개 웹페이지 자료 갱신', '--', 'docs']));
  must('올리기', run('git', ['push', 'origin', 'main']));
  log('완료: 몇 분 안에 공개 페이지에 반영됩니다.');
})().catch(e => { log('중단: ' + e.message); process.exitCode = 1; });
