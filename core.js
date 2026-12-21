// 採点・復習・予定・記録。画面に触らないので node でも試験できる。
(function (root) {
  const DAY = 86400000;
  const pad = n => String(n).padStart(2, '0');
  const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const toUTC = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (s, n) => new Date(toUTC(s) + n * DAY).toISOString().slice(0, 10);
  const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY); // b - a
  const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };

  function rng(seed) {
    let a = seed >>> 0;
    const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return {
      next,
      int: (min, max, step = 1) => min + step * Math.floor(next() * (Math.floor((max - min) / step) + 1)),
      pick: arr => arr[Math.floor(next() * arr.length)],
      shuffle: arr => { const x = arr.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }
    };
  }
  // gen が null を返したら、条件に合わない数字なので次の種で作り直す
  function makeCalc(p, seed) {
    for (let i = 0; i < 500; i++) { const q = p.gen(rng(hash(p.id + ':' + seed + ':' + i))); if (q) return q; }
    throw new Error('数字を作れない: ' + p.id);
  }

  // 読めない入力は null。△・▲・−・() はマイナス
  function parseNum(v) {
    let s = String(v == null ? '' : v).normalize('NFKC').replace(/[\s,、¥円]/g, '').replace(/[‐−–—ー]/g, '-');
    if (!s) return null;
    const paren = /^\((.+)\)$/.exec(s); let neg = false;
    if (paren) { neg = true; s = paren[1]; }
    if (/^[△▲-]/.test(s)) { neg = true; s = s.slice(1); }
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const n = Number(s); return neg && n ? -n : n;
  }

  function sumSide(rows) {
    const m = new Map();
    for (const [acc, amt] of rows || []) {
      const n = parseNum(amt);
      if (!acc && n === null && !String(amt == null ? '' : amt).trim()) continue; // 空の行
      if (!acc || n === null || n <= 0) return null;
      m.set(acc, (m.get(acc) || 0) + n);
    }
    return m;
  }
  const sameSide = (a, b) => !!a && !!b && a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
  function gradeJournal(ans, p) {
    const d = sumSide(ans.d), c = sumSide(ans.c);
    return [p, ...(p.alt || [])].some(x => sameSide(d, sumSide(x.d)) && sameSide(c, sumSide(x.c)));
  }
  function gradeFields(input, fields) {
    const ok = {}; let got = 0, max = 0;
    for (const [k, f] of Object.entries(fields)) {
      const v = (input || {})[k];
      ok[k] = f.opts ? v === f.ans : (n => n !== null && Math.abs(n - f.ans) < 1e-6)(parseNum(v));
      const pt = f.pt == null ? 1 : f.pt; max += pt; if (ok[k]) got += pt;
    }
    return { ok, got, max, s: max ? got / max : 0 };
  }

  // 記録1件: {u:固有番号, t:時刻, k:'j'仕訳|'c'計算|'b'大問|'L'読んだ|'Q'確認問題|'M'模試, id, tp:論点, s:0〜1}
  const isAnswer = e => e.k === 'j' || e.k === 'c' || e.k === 'b';
  const isPass = e => e.s >= (e.k === 'b' ? 0.8 : 1);
  const STEPS = [1, 3, 7, 14];
  // 記録を最初から読み直して期限を出す。だから2台分を合体しても矛盾しない
  function reviewState(log, exam) {
    const st = {};
    for (const e of log.filter(isAnswer).sort((a, b) => a.t - b.t)) {
      const d = dayOf(e.t), cur = st[e.id];
      if (!isPass(e)) st[e.id] = { stage: 0, last: d };
      else if (!cur) continue;
      else if (d >= cur.due) { if (cur.stage === 3) { delete st[e.id]; continue; } st[e.id] = { stage: cur.stage + 1, last: d }; }
      else continue;
      const n = st[e.id]; n.k = e.k; n.tp = e.tp;
      n.due = addDays(d, STEPS[n.stage]);
      if (exam && n.due > addDays(exam, -2)) { // 受験日の7〜2日前に散らす。ただし解いた翌日より前にはしない
        const x = addDays(exam, -7 + hash(e.id) % 6), min = addDays(d, 1);
        n.due = x > min ? x : min;
      }
    }
    return st;
  }
  const dueList = (log, exam, today) => Object.entries(reviewState(log, exam)).filter(([, v]) => v.due <= today)
    .map(([id, v]) => ({ id, ...v })).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1);
  function accuracy(log) {
    const by = {};
    for (const e of log.filter(isAnswer).sort((a, b) => a.t - b.t)) (by[e.tp] = by[e.tp] || []).push(e.s);
    const out = {};
    for (const [k, v] of Object.entries(by)) { const l = v.slice(-10); out[k] = { n: v.length, rate: l.reduce((a, b) => a + b, 0) / l.length }; }
    return out;
  }
  const weak = log => Object.entries(accuracy(log)).filter(([, v]) => v.n >= 5 && v.rate < 0.8).map(([tp, v]) => ({ tp, ...v })).sort((a, b) => a.rate - b.rate);
  function topicStatus(log, id) {
    let r = 'new';
    for (const e of log) if (e.id === id) { if (e.k === 'Q' && e.s >= 0.8) return 'pass'; if (e.k === 'Q' || e.k === 'L') r = 'doing'; }
    return r;
  }

  // 学ぶ順番。商業と工業を割合をそろえて混ぜる
  function course(topics) {
    const k = topics.filter(t => t.area === 'k'), s = topics.filter(t => t.area === 's'), out = [];
    let i = 0, j = 0;
    while (i < k.length || j < s.length) (j >= s.length || (i < k.length && (i + 1) / (k.length + 1) <= (j + 1) / (s.length + 1))) ? out.push(k[i++]) : out.push(s[j++]);
    return out;
  }
  // おすすめ。量は決めない。続き → 次の論点 → 復習 → 仕上げ（総合問題・模試）
  function recommend({ topics, bigs, mocks, log, exam, now }) {
    const today = dayOf(now), left = diffDays(today, exam), order = course(topics), items = [];
    const doing = order.filter(t => topicStatus(log, t.id) === 'doing'), fresh = order.filter(t => topicStatus(log, t.id) === 'new');
    const seen = id => Math.max(...log.filter(e => e.id === id && (e.k === 'L' || e.k === 'Q')).map(e => e.t));
    const cont = doing.sort((a, b) => seen(b.id) - seen(a.id))[0];
    if (cont) items.push({ type: 'topic', id: cont.id, cont: true });
    if (fresh[0]) items.push({ type: 'topic', id: fresh[0].id });
    const due = dueList(log, exam, today).length; if (due) items.push({ type: 'review', n: due });
    const tried = new Set(log.map(e => e.id)), big = bigs.find(b => !tried.has(b.id)), mock = mocks.find(m => !tried.has('M:' + m.no));
    if (!fresh.length && big) items.push({ type: 'big', id: big.id });
    if (mock && (!fresh.length || (left >= 0 && left <= 14))) items.push({ type: 'mock', no: mock.no });
    // 受験の2週間前に全論点を一度終えるための目安
    return { left, rest: fresh.length, perWeek: left > 14 ? Math.ceil(fresh.length * 7 / (left - 14)) : 0, items };
  }

  function mergeLog(a, b) {
    const m = new Map(); for (const e of [...a, ...b]) m.set(e.u, e);
    return [...m.values()].sort((x, y) => x.t - y.t);
  }
  const KINDS = new Set(['j', 'c', 'b', 'L', 'Q', 'M']);
  const okEntry = e => !!e && typeof e.u === 'string' && Number.isFinite(e.t) && KINDS.has(e.k) && typeof e.id === 'string' && (e.k === 'L' || (Number.isFinite(e.s) && e.s >= 0 && e.s <= 1));
  const okSettings = s => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s.exam) && !Number.isNaN(toUTC(s.exam)) && [s.weekday, s.weekend].every(n => Number.isFinite(n) && n >= 10 && n <= 600);
  function readBackup(text) {
    let o; try { o = JSON.parse(text); } catch { return null; }
    if (!o || o.app !== 'ore-boki2' || !Array.isArray(o.log) || !o.log.every(okEntry) || !okSettings(o.settings)) return null;
    return o;
  }

  const api = { dayOf, addDays, diffDays, hash, rng, makeCalc, parseNum, gradeJournal, gradeFields, reviewState, dueList, accuracy, weak, topicStatus, course, recommend, mergeLog, readBackup, okSettings, isPass };
  if (typeof module !== 'undefined') module.exports = api; else root.C = api;
})(typeof self !== 'undefined' ? self : this);
