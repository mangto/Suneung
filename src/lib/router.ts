export type Route = 'score' | 'univ' | 'predict' | 'cuts' | 'tables';

export function navigate(route: Route, query?: Record<string, string>) {
  const q = query ? '?' + new URLSearchParams(query).toString() : '';
  location.hash = `#/${route}${q}`;
}

/** '2511'(2025년 11월 수능) → '26학년도' */
export const yearLabel = (y: string) => `${(+y.slice(0, 2) + 1).toString().padStart(2, '0')}학년도`;
