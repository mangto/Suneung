import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 로컬 전용 앱: 외부 공개 배포를 전제로 하지 않습니다.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  build: { chunkSizeWarningLimit: 6000 },
});
