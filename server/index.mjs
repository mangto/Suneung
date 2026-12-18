// 빌드된 앱(dist)을 비밀번호와 함께 서비스하는 서버. Cloudflare 터널로 폰에서 접속할 때 씁니다.
// 실행: npm run serve   (기본 포트 8787, PORT 환경변수로 변경)
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { checkAuth, handleApi, loadPassword, log, ROOT } from './core.mjs';

const PORT = Number(process.env.PORT || 8787);
const DIST = join(ROOT, 'dist');
if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist가 없습니다. 먼저 npm run build:local 을 실행하세요.');
  process.exit(1);
}

const { pw, created } = loadPassword();
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const gzCache = new Map();

function serveFile(req, res, file) {
  const type = TYPES[extname(file)] || 'application/octet-stream';
  const immutable = file.includes(`${join('dist', 'assets')}`);
  const headers = {
    'Content-Type': type,
    'Cache-Control': immutable ? 'private, max-age=31536000, immutable' : 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
  };
  let body = readFileSync(file);
  if (/text|json|svg/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '') && body.length > 1024) {
    let gz = gzCache.get(file);
    if (!gz) gzCache.set(file, (gz = gzipSync(body)));
    body = gz;
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(body);
}

createServer(async (req, res) => {
  if (!(await checkAuth(req, res, pw))) return;
  if (await handleApi(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end();
  }
  const path = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = normalize(join(DIST, path));
  if (file.startsWith(DIST) && existsSync(file) && statSync(file).isFile()) return serveFile(req, res, file);
  serveFile(req, res, join(DIST, 'index.html'));
}).listen(PORT, '127.0.0.1', () => {
  log(`서버 실행: http://127.0.0.1:${PORT}`);
  log(created
    ? `비밀번호를 새로 만들었습니다: ${pw}  (저장 위치: .app-password)`
    : '로그인 비밀번호: .app-password 파일 또는 APP_PASSWORD 환경변수');
  if (!process.env.LAUNCHER) log('폰 접속: 다른 터미널에서 npm run tunnel → 나오는 https://…trycloudflare.com 주소로 접속');
});
