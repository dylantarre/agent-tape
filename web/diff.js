// Comparing two versions of a file. Used by the viewer, the command line, and the chat tools.
export const lines = t => { if (!t) return []; const a = t.split('\n'); if (a[a.length - 1] === '') a.pop(); return a }
// rows: { t: 0 same | 1 added | 2 removed, x: text, n: line number }
export function diffLines(A, B) {
  let s = 0, ea = A.length, eb = B.length;
  while (s < ea && s < eb && A[s] === B[s]) s++;
  while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
  const N = ea - s, M = eb - s, keepA = new Uint8Array(N), keepB = new Uint8Array(M);
  if (N && M) {
    const id = new Map(), num = x => { let v = id.get(x); if (v === undefined) id.set(x, v = id.size); return v; };
    const a = new Int32Array(N), b = new Int32Array(M);
    for (let i = 0; i < N; i++) a[i] = num(A[s + i]); for (let i = 0; i < M; i++) b[i] = num(B[s + i]);
    const max = Math.min(N + M, 1200), off = max + 1, V = new Int32Array(2 * max + 3), tr = []; let D = -1;
    outer: for (let d = 0; d <= max; d++) {
      tr.push(V.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1, y = x - k;
        while (x < N && y < M && a[x] === b[y]) { x++; y++; }
        V[off + k] = x; if (x >= N && y >= M) { D = d; break outer; }
      }
    }
    if (D >= 0) { let x = N, y = M;
      for (let d = D; d >= 0; d--) {
        const T = tr[d], o = d + 1, k = x - y;
        const pk = k === -d || (k !== d && T[o + k - 1] < T[o + k + 1]) ? k + 1 : k - 1;
        const px = d ? T[o + pk] : 0, py = d ? px - pk : 0;
        while (x > px && y > py && x > 0 && y > 0) { x--; y--; keepA[x] = 1; keepB[y] = 1; }
        x = px; y = py;
      } }
  }
  const R = []; for (let i = 0; i < s; i++) R.push({ t: 0, x: B[i], n: i + 1 });
  let i = 0, j = 0;
  while (i < N || j < M) {
    while (i < N && !keepA[i]) { R.push({ t: 2, x: A[s + i], n: s + i + 1 }); i++; }
    while (j < M && !keepB[j]) { R.push({ t: 1, x: B[s + j], n: s + j + 1 }); j++; }
    while (i < N && j < M && keepA[i] && keepB[j]) { R.push({ t: 0, x: B[s + j], n: s + j + 1 }); i++; j++; }
  }
  for (let q = eb; q < B.length; q++) R.push({ t: 0, x: B[q], n: q + 1 });
  return R;
}
export function compare(a, b, first) {
  const probe = (b || a).slice(0, 4000); let odd = 0
  for (let i = 0; i < probe.length; i++) { const c = probe.charCodeAt(i); if ((c < 32 && c !== 9 && c !== 10 && c !== 13) || c === 65533) odd++ }
  const B = lines(b), A = lines(a), rows = first ? B.map((x, i) => ({ t: 0, x, n: i + 1 })) : diffLines(A, B), hunks = []; let add = 0, del = 0, wide = 0
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; if (r.x.length > wide) wide = r.x.length;
    if (!r.t) continue; r.t === 1 ? add++ : del++;
    if (i && rows[i - 1].t) hunks[hunks.length - 1][1] = i; else hunks.push([i, i]);
  }
  for (const [s, f] of hunks) { // mark the changed part inside paired lines
    let m = s; while (m <= f && rows[m].t === 2) m++;
    for (let q = 0; s + q < m && m + q <= f; q++) {
      const x = rows[s + q].x, y = rows[m + q].x; let p = 0, z = 0; const L = Math.min(x.length, y.length);
      while (p < L && x[p] === y[p]) p++; while (z < L - p && x[x.length - 1 - z] === y[y.length - 1 - z]) z++;
      if (p + z > L * .35 && L) { rows[s + q].w = [p, x.length - z]; rows[m + q].w = [p, y.length - z]; }
    }
  }
  return { rows, hunks, add, del, wide: Math.min(wide, 2000), count: B.length, bin: odd > probe.length * .05, whole: !first && (!A.length || !B.length) }
}

const ORDER = [/removed$|^Test file/, /skipped/, /swallowed/, /silenced/, /^File deleted/, /deploys/, /rewritten/, /settings/, /to-do/]
// Lower comes first: a removed test matters more than a to-do.
export const rank = flag => { const i = ORDER.findIndex(r => r.test(flag)); return i < 0 ? 99 : i }
// Plain facts worth a second look. Nothing here is a judgement about whether the code is right.
export function flags(f, d) {
  const out = [], add = d.rows.filter(r => r.t === 1).map(r => r.x), del = d.rows.filter(r => r.t === 2).map(r => r.x), any = (l, r) => l.filter(x => r.test(x)).length, test = /(^|[/.])(tests?|specs?|__tests__)([/.]|$)/i.test(f.p)
  if (f.gone) { out.push(test ? 'Test file deleted' : 'File deleted'); return out }
  const T = /^\s*(it|test|describe)(\.\w+)?\s*\(|^\s*(def|func) [tT]est|@Test\b|\[(Fact|Test)\]/
  const lost = any(del, T) - any(add, T); if (lost > 0) out.push(lost + (lost === 1 ? ' test' : ' tests') + ' removed')
  if (any(add, /\b(it|test|describe)\.(skip|only|todo)\b|\bx(it|describe)\(|@(pytest\.mark\.)?skip|\[Ignore/)) out.push('Test skipped or singled out')
  if (any(add, /@ts-(ignore|nocheck|expect-error)|eslint-disable|# type: ignore|# noqa|#pragma warning disable|@SuppressWarnings/)) out.push('A check was silenced')
  if (any(add, /catch\s*(\([^)]*\))?\s*\{\s*\}|except[^:]*:\s*pass\b|\|\|\s*true\b/)) out.push('An error is swallowed')
  if (any(add, /\b(TODO|FIXME|HACK|XXX)\b|not implemented/i)) out.push('Left a to-do')
  if (any(add, /\bconsole\.(log|debug)\(|\bdebugger\b|\bprint\(.*debug/i) && !test) out.push('Debug output added')
  if (/(^|\/)(package\.json|requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml|Gemfile|.*\.csproj)$/.test(f.p)) out.push('Dependencies or settings changed')
  if (/(^|\/)(\.github\/|Dockerfile|.*\.tf$|migrations?\/)|\.(sql)$/i.test(f.p)) out.push('Affects deploys or data')
  if (d.del > 40 && d.del > d.count * .6 && !d.whole) out.push('Mostly rewritten')
  if (f.saves >= 6) out.push(f.saves + ' tries')
  return out
}
