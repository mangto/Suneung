/**
 * 분석기 환산식에 쓰인 엑셀 수식의 부분집합을 해석·평가합니다.
 *
 * 참조 표기(추출 스크립트가 변환):
 *   @44 / @18:34   같은 환산식 열의 행(단일/범위)
 *   B!12 / B!18:25 수험생 표준점수·등급(미응시 0)
 *   C!11           응시 과목 만점 표준점수(미응시 빈칸)
 *   D!18 / E!16    백분위 / 등급(미응시 빈칸)
 */

export class XlError {
  constructor(public code: string) {}
}
export type Scalar = number | string | boolean | null | XlError;
type Value = Scalar | Scalar[];

type Node =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'bool'; v: boolean }
  | { t: 'self'; a: number; b?: number }
  | { t: 'ext'; col: string; a: number; b?: number }
  | { t: 'union'; items: Node[] }
  | { t: 'call'; name: string; args: Node[] }
  | { t: 'bin'; op: string; l: Node; r: Node }
  | { t: 'neg'; e: Node }
  | { t: 'pct'; e: Node };

export interface EvalContext {
  self(row: number): Scalar;
  ext(col: string, row: number): Scalar;
  xref(name: string, row: number): Scalar;
  inelig(name: string): boolean;
}

// ---------------- tokenizer ----------------
type Tok = { k: string; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ') { i++; continue; }
    if (c === '"') {
      let j = i + 1;
      let s = '';
      while (j < src.length) {
        if (src[j] === '"') {
          if (src[j + 1] === '"') { s += '"'; j += 2; continue; }
          break;
        }
        s += src[j++];
      }
      out.push({ k: 'str', v: s });
      i = j + 1;
      continue;
    }
    if (c === '@') {
      const m = /^@(\d+)(?::(\d+))?/.exec(src.slice(i))!;
      out.push({ k: 'self', v: m[0] });
      i += m[0].length;
      continue;
    }
    const ext = /^([BCDE])!(\d+)(?::(\d+))?/.exec(src.slice(i));
    if (ext) {
      out.push({ k: 'ext', v: ext[0] });
      i += ext[0].length;
      continue;
    }
    const n = /^\d+(\.\d+)?(E[+-]?\d+)?/i.exec(src.slice(i));
    if (n) {
      out.push({ k: 'num', v: n[0] });
      i += n[0].length;
      continue;
    }
    const id = /^[A-Z][A-Z0-9_.]*/.exec(src.slice(i));
    if (id) {
      out.push({ k: 'id', v: id[0] });
      i += id[0].length;
      continue;
    }
    const op2 = src.slice(i, i + 2);
    if (op2 === '<>' || op2 === '<=' || op2 === '>=') {
      out.push({ k: 'op', v: op2 });
      i += 2;
      continue;
    }
    if ('+-*/^&=<>(),%'.includes(c)) {
      out.push({ k: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`수식 해석 실패: '${c}' @${i} in ${src}`);
  }
  return out;
}

// ---------------- parser (Excel precedence) ----------------
class Parser {
  private p = 0;
  constructor(private toks: Tok[]) {}
  private peek(v?: string) {
    const t = this.toks[this.p];
    return t && (v === undefined || t.v === v) ? t : undefined;
  }
  private eat(v: string) {
    const t = this.toks[this.p];
    if (!t || t.v !== v) throw new Error(`'${v}' 필요, '${t?.v}' 발견`);
    this.p++;
  }
  parse(): Node {
    const e = this.cmp();
    if (this.p !== this.toks.length) throw new Error('수식 끝에 남은 토큰');
    return e;
  }
  private cmp(): Node {
    let l = this.concat();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(t.v)) {
        this.p++;
        l = { t: 'bin', op: t.v, l, r: this.concat() };
      } else return l;
    }
  }
  private concat(): Node {
    let l = this.add();
    while (this.peek('&')) {
      this.p++;
      l = { t: 'bin', op: '&', l, r: this.add() };
    }
    return l;
  }
  private add(): Node {
    let l = this.mul();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && (t.v === '+' || t.v === '-')) {
        this.p++;
        l = { t: 'bin', op: t.v, l, r: this.mul() };
      } else return l;
    }
  }
  private mul(): Node {
    let l = this.pow();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && (t.v === '*' || t.v === '/')) {
        this.p++;
        l = { t: 'bin', op: t.v, l, r: this.pow() };
      } else return l;
    }
  }
  private pow(): Node {
    let l = this.unary();
    while (this.peek('^')) {
      this.p++;
      l = { t: 'bin', op: '^', l, r: this.unary() };
    }
    return l;
  }
  private unary(): Node {
    const t = this.peek();
    if (t && t.k === 'op' && t.v === '-') { this.p++; return { t: 'neg', e: this.unary() }; }
    if (t && t.k === 'op' && t.v === '+') { this.p++; return this.unary(); }
    return this.postfix();
  }
  private postfix(): Node {
    let e = this.primary();
    while (this.peek('%')) {
      this.p++;
      e = { t: 'pct', e };
    }
    return e;
  }
  private primary(): Node {
    const t = this.toks[this.p++];
    if (!t) throw new Error('수식이 갑자기 끝남');
    if (t.k === 'num') return { t: 'num', v: parseFloat(t.v) };
    if (t.k === 'str') return { t: 'str', v: t.v };
    if (t.k === 'self') {
      const m = /^@(\d+)(?::(\d+))?/.exec(t.v)!;
      return { t: 'self', a: +m[1], b: m[2] ? +m[2] : undefined };
    }
    if (t.k === 'ext') {
      const m = /^([BCDE])!(\d+)(?::(\d+))?/.exec(t.v)!;
      return { t: 'ext', col: m[1], a: +m[2], b: m[3] ? +m[3] : undefined };
    }
    if (t.k === 'id') {
      if (t.v === 'TRUE' || t.v === 'FALSE') {
        if (!this.peek('(')) return { t: 'bool', v: t.v === 'TRUE' };
      }
      this.eat('(');
      const args: Node[] = [];
      if (!this.peek(')')) {
        args.push(this.cmp());
        while (this.peek(',')) { this.p++; args.push(this.cmp()); }
      }
      this.eat(')');
      return { t: 'call', name: t.v, args };
    }
    if (t.v === '(') {
      const first = this.cmp();
      if (this.peek(',')) {
        const items = [first];
        while (this.peek(',')) { this.p++; items.push(this.cmp()); }
        this.eat(')');
        return { t: 'union', items };
      }
      this.eat(')');
      return first;
    }
    throw new Error(`예상치 못한 토큰 '${t.v}'`);
  }
}

const cache = new Map<string, Node>();
export function compile(src: string): Node {
  let n = cache.get(src);
  if (!n) {
    n = new Parser(tokenize(src)).parse();
    cache.set(src, n);
  }
  return n;
}

// ---------------- evaluator ----------------
const isErr = (v: unknown): v is XlError => v instanceof XlError;
const VALUE = new XlError('#VALUE!');
const DIV0 = new XlError('#DIV/0!');
const NUM = new XlError('#NUM!');

function toNum(v: Scalar): number | XlError {
  if (isErr(v)) return v;
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === '') return VALUE;
  const n = Number(v);
  return Number.isFinite(n) ? n : VALUE;
}

function truthy(v: Scalar): boolean | XlError {
  if (isErr(v)) return v;
  if (typeof v === 'boolean') return v;
  if (v === null) return false;
  if (typeof v === 'number') return v !== 0;
  return VALUE;
}

function compare(a: Scalar, b: Scalar): number {
  // 엑셀 규칙: 숫자 < 문자열 < 논리값, 빈칸은 상대 타입의 0/""
  const rank = (x: Scalar) => (typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2);
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === 'string') {
    const x = a.toLowerCase(), y = (b as string).toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }
  const x = Number(a), y = Number(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

function scalar(v: Value): Scalar {
  return Array.isArray(v) ? (v.length ? v[0] : null) : v;
}

function isRefNode(n: Node) {
  return n.t === 'self' || n.t === 'ext' || n.t === 'union';
}

export function evaluate(node: Node, ctx: EvalContext): Value {
  switch (node.t) {
    case 'num': return node.v;
    case 'str': return node.v;
    case 'bool': return node.v;
    case 'self': {
      if (node.b === undefined) return ctx.self(node.a);
      const out: Scalar[] = [];
      for (let r = node.a; r <= node.b; r++) out.push(ctx.self(r));
      return out;
    }
    case 'ext': {
      if (node.b === undefined) return ctx.ext(node.col, node.a);
      const out: Scalar[] = [];
      for (let r = node.a; r <= node.b; r++) out.push(ctx.ext(node.col, r));
      return out;
    }
    case 'union': {
      const out: Scalar[] = [];
      for (const it of node.items) {
        const v = evaluate(it, ctx);
        if (Array.isArray(v)) out.push(...v);
        else out.push(v);
      }
      return out;
    }
    case 'neg': {
      const v = toNum(scalar(evaluate(node.e, ctx)));
      return isErr(v) ? v : -v;
    }
    case 'pct': {
      const v = toNum(scalar(evaluate(node.e, ctx)));
      return isErr(v) ? v : v / 100;
    }
    case 'bin': return binop(node.op, scalar(evaluate(node.l, ctx)), scalar(evaluate(node.r, ctx)));
    case 'call': return call(node.name, node.args, ctx);
  }
}

function binop(op: string, a: Scalar, b: Scalar): Scalar {
  if (isErr(a)) return a;
  if (isErr(b)) return b;
  switch (op) {
    case '&': return `${a ?? ''}${b ?? ''}`;
    case '=': return compare(a, b) === 0;
    case '<>': return compare(a, b) !== 0;
    case '<': return compare(a, b) < 0;
    case '>': return compare(a, b) > 0;
    case '<=': return compare(a, b) <= 0;
    case '>=': return compare(a, b) >= 0;
  }
  const x = toNum(a), y = toNum(b);
  if (isErr(x)) return x;
  if (isErr(y)) return y;
  switch (op) {
    case '+': return x + y;
    case '-': return x - y;
    case '*': return x * y;
    case '/': return y === 0 ? DIV0 : x / y;
    case '^': return Math.pow(x, y);
  }
  return VALUE;
}

/** 집계 함수 인자: 참조는 숫자만 모으고(문자·빈칸 무시), 식 결과는 숫자로 변환 */
function collectNums(args: Node[], ctx: EvalContext): number[] | XlError {
  const out: number[] = [];
  for (const a of args) {
    const v = evaluate(a, ctx);
    if (isRefNode(a) || Array.isArray(v)) {
      for (const x of Array.isArray(v) ? v : [v]) {
        if (isErr(x)) return x;
        if (typeof x === 'number') out.push(x);
      }
    } else {
      const n = toNum(v);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return out;
}

function criteria(c: string): (x: Scalar) => boolean {
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(c)!;
  const op = m[1] || '=';
  const rhs: Scalar = m[2] !== '' && !Number.isNaN(Number(m[2])) ? Number(m[2]) : m[2];
  return (x) => {
    if (typeof rhs === 'number' && typeof x !== 'number') return false;
    const r = binop(op, x, rhs);
    return r === true;
  };
}

function call(name: string, args: Node[], ctx: EvalContext): Value {
  const ev = (i: number) => scalar(evaluate(args[i], ctx));
  switch (name) {
    case 'IF': {
      const c = truthy(ev(0));
      if (isErr(c)) return c;
      if (c) return args.length > 1 ? evaluate(args[1], ctx) : true;
      return args.length > 2 ? evaluate(args[2], ctx) : false;
    }
    case 'IFERROR': {
      const v = scalar(evaluate(args[0], ctx));
      return isErr(v) ? evaluate(args[1], ctx) : v;
    }
    case 'AND':
    case 'OR': {
      const vals: boolean[] = [];
      for (const a of args) {
        const v = evaluate(a, ctx);
        for (const x of Array.isArray(v) ? v : [v]) {
          if (isErr(x)) return x;
          if (x === null || typeof x === 'string') continue;
          vals.push(typeof x === 'boolean' ? x : x !== 0);
        }
      }
      if (!vals.length) return VALUE;
      return name === 'AND' ? vals.every(Boolean) : vals.some(Boolean);
    }
    case 'FIND': {
      const needle = ev(0), hay = ev(1);
      if (isErr(needle)) return needle;
      if (isErr(hay)) return hay;
      const idx = String(hay ?? '').indexOf(String(needle ?? ''));
      return idx < 0 ? VALUE : idx + 1;
    }
    case 'SUM':
    case 'MAX':
    case 'MIN': {
      const nums = collectNums(args, ctx);
      if (isErr(nums)) return nums;
      if (name === 'SUM') return nums.reduce((s, x) => s + x, 0);
      if (!nums.length) return 0;
      return name === 'MAX' ? Math.max(...nums) : Math.min(...nums);
    }
    case 'LARGE':
    case 'SMALL': {
      const nums = collectNums([args[0]], ctx);
      if (isErr(nums)) return nums;
      const k = toNum(ev(1));
      if (isErr(k)) return k;
      const sorted = [...nums].sort((a, b) => (name === 'LARGE' ? b - a : a - b));
      const i = Math.ceil(k) - 1;
      return i < 0 || i >= sorted.length ? NUM : sorted[i];
    }
    case 'COUNTIFS': {
      const v = evaluate(args[0], ctx);
      const crit = ev(1);
      if (isErr(crit)) return crit;
      const f = criteria(String(crit));
      return (Array.isArray(v) ? v : [v]).filter(f).length;
    }
    case 'ROUND': {
      const x = toNum(ev(0)), d = toNum(ev(1));
      if (isErr(x)) return x;
      if (isErr(d)) return d;
      const p = Math.pow(10, d);
      return Math.sign(x) * Math.round(Math.abs(x) * p + 1e-9) / p;
    }
    case 'POWER': {
      const x = toNum(ev(0)), y = toNum(ev(1));
      if (isErr(x)) return x;
      if (isErr(y)) return y;
      return Math.pow(x, y);
    }
    case 'XREF': {
      const n = ev(0), r = toNum(ev(1));
      if (isErr(r)) return r;
      return ctx.xref(String(n), r);
    }
    case 'INELIG':
      return ctx.inelig(String(ev(0)));
  }
  throw new Error(`지원하지 않는 함수: ${name}`);
}

export function evalScalar(src: string, ctx: EvalContext): Scalar {
  return scalar(evaluate(compile(src), ctx));
}
