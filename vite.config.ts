import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 빌드 결과물은 GitHub Pages(https://mangto.github.io/Suneung/) 하위 경로에서 열리므로
// 빌드할 때만 base를 '/Suneung/'으로 둡니다. 개발 서버는 루트('/') 그대로입니다.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/Suneung/' : '/',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  build: { chunkSizeWarningLimit: 6000 },
}));
