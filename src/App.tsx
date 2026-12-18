import { useEffect, useState, type ReactNode } from 'react';
import { IconBars, IconBuilding, IconMoon, IconPencil, IconStar, IconSun, IconTarget } from './components/Icons';
import ScorePage from './pages/ScorePage';
import UnivPage from './pages/UnivPage';
import PredictPage from './pages/PredictPage';
import RecommendPage from './pages/RecommendPage';
import CutsPage from './pages/CutsPage';
import { loadBundle } from './lib/useAnalysis';
import { navigate, type Route } from './lib/router';

const ROUTES: { id: Route; label: string; icon: ReactNode }[] = [
  { id: 'score', label: '성적 입력', icon: <IconPencil /> },
  { id: 'univ', label: '대학별 환산', icon: <IconBuilding /> },
  { id: 'rec', label: '추천', icon: <IconStar /> },
  { id: 'predict', label: '합격 예측', icon: <IconTarget /> },
  { id: 'cuts', label: '등급컷', icon: <IconBars /> },
];

function readRoute(): { route: Route; query: URLSearchParams } {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, q] = h.split('?');
  const route = (ROUTES.find((r) => r.id === path)?.id ?? 'score') as Route;
  return { route, query: new URLSearchParams(q ?? '') };
}

function useTheme() {
  // 기본은 라이트. 사용자가 버튼으로 바꾼 값만 기억합니다.
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('kice27.theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('kice27.theme', theme);
    } catch {
      /* noop */
    }
  }, [theme]);
  const isDark = theme === 'dark';
  return { isDark, toggle: () => setTheme(isDark ? 'light' : 'dark') };
}

export default function App() {
  const [{ route, query }, setR] = useState(readRoute);
  const { isDark, toggle } = useTheme();
  useEffect(() => {
    const on = () => {
      setR(readRoute());
      window.scrollTo({ top: 0 });
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  // 큰 분석 데이터는 첫 화면이 뜬 뒤 미리 받아 둡니다.
  useEffect(() => {
    const t = setTimeout(() => void loadBundle(), 300);
    return () => clearTimeout(t);
  }, []);

  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          <div className="brand">
            <div className="brand-mark" aria-hidden>27</div>
            <span className="name">2027 정시 분석기</span>
            <small>가채점 기준</small>
          </div>
          <nav className="tabs" aria-label="페이지">
            {ROUTES.map((r) => (
              <button key={r.id} className="tab" aria-current={route === r.id ? 'page' : undefined} onClick={() => navigate(r.id)}>
                {r.icon}
                <span className="tl">{r.label}</span>
              </button>
            ))}
          </nav>
          {import.meta.env.MODE === 'selfhost' && (
            <a className="btn" href="/logout" style={{ textDecoration: 'none', flex: 'none' }}>로그아웃</a>
          )}
          <button className="icon-btn" onClick={toggle} aria-label={isDark ? '밝은 화면으로' : '어두운 화면으로'}>
            {isDark ? <IconSun /> : <IconMoon />}
          </button>
        </div>
      </header>
      <main>
        {route === 'score' && <ScorePage />}
        {route === 'univ' && <UnivPage initial={query.get('u') ?? undefined} />}
        {route === 'rec' && <RecommendPage />}
        {route === 'predict' && <PredictPage />}
        {route === 'cuts' && <CutsPage />}
      </main>
      <footer className="foot">
        표준점수·등급은 가채점 분석 자료 추정치, 대학 환산식·지원선·과거 입결은 고속성장분석기(2026.11.29 가채점판) 기준입니다. 실제 결과와 다를 수 있으며,
        반드시 각 대학 모집요강을 확인하세요. 개인 참고용 로컬 앱 — 자료 원본의 배포 금지 조건에 따라 외부에 공유하지 마세요.
      </footer>
    </>
  );
}
