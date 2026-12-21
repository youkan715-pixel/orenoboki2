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
  function dueList(log, exam, today) {
    const list = Object.entries(reviewState(log, exam)).filter(([, v]) => v.due <= today)
      .map(([id, v]) => ({ id, ...v })).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1);
    return { all: list, today: diffDays(today, exam) <= 14 ? list : list.slice(0, 20) };
  }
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

  const MOCK_OFFSETS = [13, 11, 8, 6, 3];
  const COST = { j: 1.5, c: 4, b: 20 };
  // その日の朝の記録から決めるので、解いている途中で中身が変わらない
  function plan({ topics, bigs, mocks, log, settings, now }) {
    const today = dayOf(now), exam = settings.exam, left = diffDays(today, exam);
    const past = log.filter(e => dayOf(e.t) < today), now_ = log.filter(e => dayOf(e.t) === today);
    const capOf = d => { const w = new Date(toUTC(d)).getUTCDay(); return w === 0 || w === 6 ? settings.weekend : settings.weekday; };
    const cap = capOf(today), items = [];
    const due = dueList(past, exam, today).today;
    const answered = new Set(now_.filter(isAnswer).map(e => e.id));
    const quizzed = new Set(past.filter(e => e.k === 'Q').map(e => e.id));
    const rest = topics.filter(t => !quizzed.has(t.id));
    const need = rest.reduce((a, t) => a + t.min, 0);
    let total = 0;
    for (let d = today; d < addDays(exam, -14); d = addDays(d, 1)) total += capOf(d) * 0.7; // 3割は復習に残す
    const short = need > total;
    if (due.length) items.push({ type: 'review', n: due.length, min: Math.round(due.reduce((a, x) => a + COST[x.k], 0)), done: due.every(x => answered.has(x.id)) });
    let used = items.reduce((a, x) => a + x.min, 0);
    const last = left <= 14;
    if (last && left >= 0) {
      const done = new Set(past.filter(e => e.k === 'M').map(e => e.id));
      const next = mocks.find(m => !done.has('M:' + m.no));
      if (next && MOCK_OFFSETS.filter(o => o >= left).length > done.size) { items.push({ type: 'mock', no: next.no, min: 90, done: now_.some(e => e.k === 'M') }); used += 90; }
    }
    const order = short || last ? rest.slice().sort((a, b) => a.pr - b.pr || topics.indexOf(a) - topics.indexOf(b)) : alternate(rest);
    const quota = last ? cap - used : cap * Math.min(1, total ? need / total : 1) * 0.7;
    let sum = 0;
    for (const t of order) {
      if (sum >= quota || left < 0) break;
      if ((sum > 0 || last) && used + t.min > cap) break;
      items.push({ type: 'topic', id: t.id, title: t.title, min: t.min, done: now_.some(e => e.k === 'Q' && e.id === t.id) });
      sum += t.min; used += t.min;
    }
    if (left >= 0 && !rest.length) {
      const tried = new Set(past.filter(e => e.k === 'b').map(e => e.id)), b = bigs.find(x => !tried.has(x.id));
      if (b && used + b.min <= cap) { items.push({ type: 'big', id: b.id, title: b.title, min: b.min, done: answered.has(b.id) }); used += b.min; }
    }
    if (left >= 0 && quizzed.size && cap - used >= 10) items.push({ type: 'drill', n: 10, min: 15, done: now_.filter(e => e.k === 'j' && e.src === 'd').length >= 10 });
    return { left, short: short && !last, items };
  }
  function alternate(list) {
    const k = list.filter(t => t.area === 'k'), s = list.filter(t => t.area === 's'), out = [];
    // 本数が違うので、割合をそろえて混ぜる
    let i = 0, j = 0;
    while (i < k.length || j < s.length) (j >= s.length || (i < k.length && (i + 1) / (k.length + 1) <= (j + 1) / (s.length + 1))) ? out.push(k[i++]) : out.push(s[j++]);
    return out;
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

  const api = { dayOf, addDays, diffDays, hash, rng, makeCalc, parseNum, gradeJournal, gradeFields, reviewState, dueList, accuracy, weak, topicStatus, plan, mergeLog, readBackup, okSettings, isPass };
  if (typeof module !== 'undefined') module.exports = api; else root.C = api;
})(typeof self !== 'undefined' ? self : this);
