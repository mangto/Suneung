// 성적 저장 API + 비밀번호 인증 (개발 서버와 배포 서버가 함께 씀)
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, timingSafeEqual, createHash, createHmac } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'data');
const LOG = join(DATA_DIR, 'scores-log.jsonl');
const PW_FILE = join(ROOT, '.app-password');

// ---------------- 비밀번호 ----------------
/** APP_PASSWORD 환경변수 > .app-password 파일 > 없으면 새로 만들어 파일에 저장 */
export function loadPassword() {
  if (process.env.APP_PASSWORD) return { pw: process.env.APP_PASSWORD, created: false };
  if (existsSync(PW_FILE)) return { pw: readFileSync(PW_FILE, 'utf8').trim(), created: false };
  const pw = randomBytes(9).toString('base64url');
  writeFileSync(PW_FILE, pw + '\n', { mode: 0o600 });
  return { pw, created: true };
}

const sha = (s) => createHash('sha256').update(s).digest();
const fails = new Map(); // ip -> { n, until }
const MAX_FAILS = 8, LOCK_MS = 15 * 60 * 1000;

// ---------------- 로그인 화면 + 세션 쿠키 ----------------
const COOKIE = 'jungsi_session';
const SESSION_DAYS = 30;
// 서명 키는 비밀번호에서 만듦 → 비밀번호를 바꾸면 기존 로그인이 모두 풀림
const signKey = (pw) => sha('session-key:' + pw);
const sign = (pw, exp) => createHmac('sha256', signKey(pw)).update(String(exp)).digest('base64url');

function validSession(req, pw) {
  const m = /(?:^|;\s*)jungsi_session=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return false;
  const [exp, mac] = m[1].split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(pw, exp));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function loginPage(res, code, msg = '') {
  res.writeHead(code, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  });
  res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>로그인 · 2027 정시 분석기</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6fa;color:#0f172a;
font-family:'Pretendard Variable',Pretendard,-apple-system,'Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif;padding:16px}
.box{width:100%;max-width:360px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px 24px;box-shadow:0 10px 30px rgba(15,23,42,.08)}
.mark{width:40px;height:40px;border-radius:10px;background:#1e40af;color:#fff;display:grid;place-items:center;font-weight:800;margin-bottom:14px}
h1{font-size:20px;margin:0 0 4px;letter-spacing:-.02em}p{margin:0 0 20px;color:#5b6577;font-size:14px}
label{display:block;font-size:13px;font-weight:650;color:#5b6577;margin-bottom:6px}
input{width:100%;height:46px;border:1px solid #cbd5e1;border-radius:10px;padding:0 14px;font-size:16px}
input:focus{outline:none;border-color:#2f5bd3;box-shadow:0 0 0 3px rgba(47,91,211,.2)}
button{margin-top:14px;width:100%;height:46px;border:0;border-radius:10px;background:#1e40af;color:#fff;font-size:15px;font-weight:700;cursor:pointer}
button:hover{filter:brightness(1.08)}.err{color:#b91c1c;font-size:13px;font-weight:600;margin-top:10px}
.chk{display:flex;gap:6px;align-items:center;margin-top:12px;font-size:13px;color:#5b6577}
</style></head><body><form class="box" method="post" action="/login">
<div class="mark">27</div><h1>2027 정시 분석기</h1><p>비밀번호를 입력하세요.</p>
<label for="pw">비밀번호</label><input id="pw" name="pw" type="password" autocomplete="current-password" autofocus required>
<label class="chk"><input type="checkbox" name="keep" value="1" checked style="width:auto;height:auto"> ${SESSION_DAYS}일 동안 로그인 유지</label>
<button type="submit">로그인</button>${msg ? `<div class="err" role="alert">${esc(msg)}</div>` : ''}</form></body></html>`);
}

/** 로그인 확인. 통과하면 true, 아니면 로그인 화면 등으로 응답하고 false */
export async function checkAuth(req, res, password) {
  const path = (req.url || '/').split('?')[0];
  const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?';
  const secure = req.headers['x-forwarded-proto'] === 'https' || !!req.headers['cf-connecting-ip'];

  if (path === '/logout') {
    res.writeHead(302, { Location: '/', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}` });
    res.end();
    return false;
  }
  if (path === '/login' && req.method === 'POST') {
    const f = fails.get(ip);
    if (f && f.until > Date.now()) {
      loginPage(res, 429, '로그인 시도가 너무 많습니다. 15분 뒤 다시 시도하세요.');
      return false;
    }
    const form = new URLSearchParams(await readBody(req).catch(() => ''));
    if (timingSafeEqual(sha(form.get('pw') || ''), sha(password))) {
      fails.delete(ip);
      const keep = form.get('keep') === '1';
      const exp = Date.now() + (keep ? SESSION_DAYS * 864e5 : 12 * 36e5);
      res.writeHead(302, {
        Location: '/',
        'Set-Cookie': `${COOKIE}=${exp}.${sign(password, exp)}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${keep ? `; Max-Age=${SESSION_DAYS * 86400}` : ''}`,
      });
      res.end();
      log(`로그인 성공: ${ip}`);
      return false;
    }
    const n = (f && f.until <= Date.now() && f.until !== 0 ? 0 : f?.n ?? 0) + 1;
    fails.set(ip, { n, until: n >= MAX_FAILS ? Date.now() + LOCK_MS : 0 });
    if (n >= MAX_FAILS) log(`로그인 ${MAX_FAILS}회 실패로 15분 차단: ${ip}`);
    loginPage(res, 401, n >= MAX_FAILS ? '로그인 시도가 너무 많습니다. 15분 뒤 다시 시도하세요.' : `비밀번호가 틀렸습니다. (${n}/${MAX_FAILS})`);
    return false;
  }
  if (validSession(req, password)) return true;
  if (path.startsWith('/api/')) {
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end('{"error":"login required"}');
    return false;
  }
  loginPage(res, 401);
  return false;
}

// ---------------- 성적 저장 ----------------
const time = () => new Date().toLocaleTimeString('en-GB', { hour12: false });
export const log = (msg) => console.log(`\x1b[36m[${time()}]\x1b[0m ${msg}`);

const lastKey = new Map(); // client -> 마지막 입력(같은 값 반복 기록 방지)

function readBody(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', (c) => {
      s += c;
      if (s.length > 200_000) reject(new Error('too large'));
    });
    req.on('end', () => resolve(s));
    req.on('error', reject);
  });
}

/** /api/anchors: 브라우저의 성적표 보정 데이터 전체를 브라우저 ID별 파일로 저장하고, 새로 생긴 줄만 터미널에 출력 */
const SEL_NAME = { 언매: '언어와 매체', 화작: '화법과 작문', 미적: '미적분', 기하: '기하', 확통: '확률과 통계' };
const lastAnchors = new Map();
async function handleAnchors(req, res, send) {
  if (req.method !== 'POST') return send(405, { error: 'method' });
  const body = JSON.parse(await readBody(req));
  const client = /^[A-Za-z0-9-]{1,36}$/.test(body?.client || '') ? body.client : 'unknown';
  const list = (Array.isArray(body?.anchors) ? body.anchors : [])
    .filter((a) => SEL_NAME[a?.sel] && [a.c, a.e, a.std].every(Number.isInteger))
    .map(({ sel, c, e, std }) => ({ sel, c, e, std }))
    .slice(0, 500);
  mkdirSync(join(DATA_DIR, 'anchors'), { recursive: true });
  writeFileSync(join(DATA_DIR, 'anchors', `${client}.json`), JSON.stringify({ savedAt: new Date().toISOString(), anchors: list }, null, 2));
  const prev = new Set((lastAnchors.get(client) ?? []).map((a) => JSON.stringify(a)));
  for (const a of list) {
    if (!prev.has(JSON.stringify(a))) log(`성적표 보정 [${client}]  ${SEL_NAME[a.sel]} 공통 ${a.c} + 선택 ${a.e} → 표준점수 ${a.std}`);
  }
  lastAnchors.set(client, list);
  send(200, { ok: true, n: list.length });
}

/** /api/scores · /api/anchors 처리. 처리했으면 true */
export async function handleApi(req, res) {
  const url = (req.url || '').split('?')[0];
  if (url.endsWith('/api/anchors')) {
    const send = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };
    try {
      await handleAnchors(req, res, send);
    } catch (e) {
      send(400, { error: String(e?.message || e) });
    }
    return true;
  }
  if (!url.endsWith('/api/scores')) return false;
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  try {
    // 저장된 성적을 돌려주는 GET은 없습니다 — 성적은 각자 브라우저에만 보이고, PC에는 기록만 남습니다.
    if (req.method === 'POST') {
      const body = JSON.parse(await readBody(req));
      if (!body || typeof body.inputs !== 'object') return send(400, { error: 'inputs 필요' }), true;
      const client = /^[A-Za-z0-9-]{1,36}$/.test(body.client || '') ? body.client : 'unknown';
      const key = client + JSON.stringify(body.inputs);
      const rec = { savedAt: new Date().toISOString(), client, inputs: body.inputs, summary: body.summary ?? {} };
      mkdirSync(join(DATA_DIR, 'scores'), { recursive: true });
      writeFileSync(join(DATA_DIR, 'scores', `${client}.json`), JSON.stringify(rec, null, 2));
      if (lastKey.get(client) !== key) {
        lastKey.set(client, key);
        appendFileSync(LOG, JSON.stringify(rec) + '\n');
        const s = rec.summary;
        const parts = Object.entries(s).filter(([k]) => k !== 'total').map(([k, v]) => `${k} ${v}`);
        log(`성적 저장 [${client}]  ${parts.join(' | ')}${s.total ? `\n           ${s.total}` : ''}`);
      }
      send(200, { ok: true, savedAt: rec.savedAt });
      return true;
    }
    send(405, { error: 'method' });
  } catch (e) {
    send(400, { error: String(e?.message || e) });
  }
  return true;
}
