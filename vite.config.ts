import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error — 순수 JS 모듈(서버와 공유)
import { handleApi } from './server/core.mjs';

/** 개발 서버에서도 /api/scores(성적 저장·터미널 출력)를 쓰게 합니다. */
const scoresApi = (): Plugin => ({
  name: 'scores-api',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!(await handleApi(req, res))) next();
    });
  },
});

// 빌드 결과물은 GitHub Pages(https://mangto.github.io/Suneung/) 하위 경로에서 열리므로
// 빌드할 때만 base를 '/Suneung/'으로 둡니다. 개발 서버와 로컬 서버용 빌드(--mode selfhost)는 루트('/')입니다.
export default defineConfig(({ command, mode }) => ({
  base: command === 'build' && mode !== 'selfhost' ? '/Suneung/' : '/',
  plugins: [react(), scoresApi()],
  server: { host: '127.0.0.1', port: 5173 },
  build: { chunkSizeWarningLimit: 6000 },
}));
