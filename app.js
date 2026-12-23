// 画面。採点・予定の計算は core.js、中身は data.js。
(() => {
  const DB = B.db, $ = s => document.querySelector(s), main = $('#main');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const topicOf = Object.fromEntries(DB.topics.map(t => [t.id, t]));
  const LIMIT = 90 * 60000, PTS = [20, 20, 20, 28, 12];

  // 番号 → 問題。模試の問題も復習で出すので一緒に引けるようにする
  const items = new Map();
  DB.journals.forEach(p => items.set(p.id, { k: 'j', p })); DB.calcs.forEach(p => items.set(p.id, { k: 'c', p })); DB.bigs.forEach(p => items.set(p.id, { k: 'b', p }));
  DB.mocks.forEach(m => m.sections.forEach((s, i) => s.items.forEach(p => items.set(p.id, { k: p.kind === 'journal' ? 'j' : 'b', p: { title: `模試${m.no} 第${i + 1}問　${s.title}`, ...p } }))));

  // ---- 記録 ----
  const K = { log: 'boki2-log', set: 'boki2-set', mock: 'boki2-mock' };
  function load(key, def, ok) {
    const raw = localStorage.getItem(key); if (raw == null) return def;
    try { const v = JSON.parse(raw); if (ok(v)) return v; } catch { /* 下で控えを取る */ }
    localStorage.setItem(key + '-broken', raw); return def;
  }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { toast('記録を保存できません。端末の空き容量を確かめてください。'); return false; } }
  // weekday・weekend は使っていない。公開済みのスプシ側が設定の必須項目として見るので残す
  const DEF = { exam: '2027-02-07', weekday: 60, weekend: 120, at: 0 };
  let settings = load(K.set, DEF, C.okSettings), log = load(K.log, [], Array.isArray);
  const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  // 別のタブで解いた分を消さないよう、書く前に読み直して合わせる
  function add(...es) { const l = es.map(e => ({ u: uid(), t: Date.now(), ...e })); log = C.mergeLog(load(K.log, [], Array.isArray), l); if (!save(K.log, log)) return; sync.queue(l.map(e => e.u)); syncSoon(); }

  // ---- 同期 ----
  const sync = S.createSync({ storage: localStorage, fetch: (...a) => fetch(...a), now: Date.now, merge: C.mergeLog, getLog: () => load(K.log, [], Array.isArray), setLog: l => { log = l; save(K.log, l); }, getSettings: () => settings, setSettings: v => { settings = v; save(K.set, v); } });
  let syncT; const syncSoon = () => { clearTimeout(syncT); syncT = setTimeout(syncNow, 2000); };
  async function syncNow() {
    if (!sync.status()) return; const r = await sync.sync();
    const v = location.hash.split('/')[1] || 'today'; if (['today', 'learn', 'mock'].includes(v) && !$('#dlg').open) (r.changed ? route(true) : v === 'today' && syncLine()); // 解いている最中の画面は変えない
  }
  const hm = t => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function syncText() { const s = sync.status(); if (!s) return '同期していません'; if (s.error === 'key') return '同期できません。接続コードを入れ直してください'; const n = s.out.length ? `未送信 ${s.out.length}件` : ''; return s.error ? `今は同期できません。つながったら自動で送ります${n ? '（' + n + '）' : ''}` : s.last ? `${C.dayOf(s.last) === C.dayOf(Date.now()) ? '' : jd(C.dayOf(s.last)) + ' '}${hm(s.last)} に同期${n ? '・' + n : ''}` : '同期しています…'; }
  function syncLine() { const x = $('#sync'); if (x) x.textContent = syncText(); }

  // ---- 小物 ----
  let toastT; function toast(s) { $('#toast').textContent = s; clearTimeout(toastT); toastT = setTimeout(() => { $('#toast').textContent = ''; }, 4000); }
  function ask(text, yes, danger) {
    return new Promise(res => {
      const d = $('#dlg'); d.innerHTML = `<p>${esc(text)}</p><div class="row"><button class="btn grow" value="n">やめる</button><button class="btn grow ${danger ? 'd' : 'p'}" value="y">${esc(yes)}</button></div>`;
      d.returnValue = ''; d.querySelectorAll('button').forEach(b => { b.onclick = () => d.close(b.value); }); d.onclose = () => res(d.returnValue === 'y'); d.showModal();
    });
  }
  const pct = x => Math.round(x * 100) + '%';
  const wd = s => '日月火水木金土'[new Date(s + 'T00:00').getDay()];
  const jd = s => { const [, m, d] = s.split('-').map(Number); return `${m}月${d}日（${wd(s)}）`; };
  function show(title, html, o = {}) {
    o.keep = o.keep || quiet;
    $('#title').textContent = title; document.title = title + '｜俺の簿記2級'; main.innerHTML = html;
    $('#back').hidden = !o.back; $('#back').onclick = o.back || null; $('#gear').hidden = !!o.focus; document.body.classList.toggle('focus', !!o.focus); document.body.classList.toggle('wide', !!o.wide);
    document.querySelectorAll('nav a').forEach(a => a.hash === '#/' + o.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (!o.keep) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  const on = (sel, fn, ev = 'click') => main.querySelectorAll(sel).forEach(x => x.addEventListener(ev, e => fn(x, e)));
  const go = h => { if (location.hash === h) route(); else location.hash = h; };

  // ---- 入力欄と結果 ----
  const jChoices = p => C.rng(C.hash(p.id)).shuffle([...new Set([...(p.choices || []), ...[p, ...(p.alt || [])].flatMap(x => [...x.d, ...x.c].map(r => r[0]))])]);
  function journalInput(p, v) {
    const ch = jChoices(p);
    const row = (s, i, r) => `<div class="r"><select data-s="${s}" aria-label="${s === 'd' ? '借方' : '貸方'}${i + 1}行目の科目"><option value="">科目</option>${ch.map(a => `<option${r[0] === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select><input data-s="${s}" inputmode="numeric" autocomplete="off" aria-label="${s === 'd' ? '借方' : '貸方'}${i + 1}行目の金額" value="${esc(r[1])}"></div>`;
    const side = (s, name) => { const l = (v && v[s] || []).slice(); while (l.length < 3) l.push(['', '']); return `<fieldset class="side ${s}"><legend>${name}</legend>${l.map((r, i) => row(s, i, r)).join('')}<button type="button" class="btn s" data-add="${s}">行を足す</button></fieldset>`; };
    return `<div class="je" data-kind="j">${side('d', '借方')}${side('c', '貸方')}</div>`;
  }
  const sheetInput = (o, v = {}) => {
    const box = (k, f) => f.opts ? `<select data-k="${k}" aria-label="${esc(f.label)}"><option value="">選ぶ</option>${f.opts.map(a => `<option${v[k] === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select>` : `<input data-k="${k}" inputmode="${o.neg ? 'text' : f.dec ? 'decimal' : 'numeric'}" autocomplete="off" aria-label="${esc(f.label)}" value="${esc(v[k])}">`;
    if (o.sheet) return `<div data-kind="s">${o.sheet.replace(/\{\{(\w+)\}\}/g, (_, k) => box(k, o.fields[k]))}</div>`;
    return `<div class="flds" data-kind="s">${Object.entries(o.fields).map(([k, f]) => `<label class="fld">${f.label}<span class="in">${box(k, f)}${f.unit ? `<span>${esc(f.unit)}</span>` : ''}</span></label>`).join('')}</div>`;
  };
  function readInput(el) {
    if (el.dataset.kind === 's') { const v = {}; el.querySelectorAll('[data-k]').forEach(x => { if (x.value.trim()) v[x.dataset.k] = x.value; }); return v; }
    const v = { d: [], c: [] }; el.querySelectorAll('.r').forEach(r => { const [a, b] = r.children; if (a.value || b.value.trim()) v[a.dataset.s].push([a.value, b.value]); }); return v;
  }
  const isBlank = v => !v || (v.d ? !v.d.length && !v.c.length : !Object.keys(v).length);
  function wire(root, onChange) {
    root.addEventListener('click', e => { const b = e.target.closest('[data-add]'); if (!b) return; const r = b.previousElementSibling.cloneNode(true); r.children[0].value = ''; r.children[1].value = ''; b.before(r); r.children[0].focus(); });
    root.addEventListener('focusout', e => { const x = e.target; if (x.tagName === 'INPUT') { const n = C.parseNum(x.value); if (n !== null) x.value = B.yen(n); } });
    root.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.isComposing) return; e.preventDefault(); const l = [...root.querySelectorAll('input,select')]; const n = l[l.indexOf(e.target) + 1]; if (n) n.focus(); });
    if (onChange) root.addEventListener('input', onChange);
  }
  const amt = r => r.map(([a, n]) => [esc(a || '（科目なし）'), C.parseNum(n) === null ? esc(n || '（金額なし）') : C.parseNum(n)]);
  function journalResult(p, v) {
    const ok = C.gradeJournal(v || { d: [], c: [] }, p);
    return { s: ok ? 1 : 0, html: `${ok ? '' : `<h3>自分の答え</h3>${isBlank(v) ? '<p class="sub">未記入</p>' : B.jr(amt(v.d), amt(v.c))}`}<h3>正解</h3>${B.jr(p.d, p.c)}${(p.alt || []).map(a => '<p class="sub">次の答えも正解です。</p>' + B.jr(a.d, a.c)).join('')}<h3>解き方</h3><div>${p.exp}</div>` };
  }
  function sheetResult(o, v) {
    const g = C.gradeFields(v, o.fields);
    const val = x => x == null || x === '' ? '未記入' : C.parseNum(x) === null ? esc(x) : B.yen(C.parseNum(x)), ans = f => f.opts ? esc(f.ans) : B.yen(f.ans);
    const cell = k => { const f = o.fields[k], x = (v || {})[k]; return g.ok[k] ? `<span class="res ok">○ ${ans(f)}</span>` : `<span class="res ng">× ${val(x)}<small>正解 ${ans(f)}</small></span>`; };
    const body = o.sheet ? o.sheet.replace(/\{\{(\w+)\}\}/g, (_, k) => cell(k)) : `<div class="flds">${Object.entries(o.fields).map(([k, f]) => `<div class="fld">${f.label}${f.unit ? `（${esc(f.unit)}）` : ''}<div>${cell(k)}</div></div>`).join('')}</div>`;
    return { ...g, html: `${body}<h3>解き方</h3><div>${o.exp}</div>` };
  }

  // ---- 続けて解く ----
  let ses = null;
  const start = (title, list, o = {}) => { if (!list.length) return toast('出せる問題がありません。'); ses = { title, list, i: 0, scores: [], back: '#/today', ...o }; go('#/run'); };
  const item = (id, seed) => { const x = items.get(id); return x && { ...x, id, seed: x.k === 'c' ? seed || 1 + Math.floor(Math.random() * 1e6) : 0 }; };
  const body = x => x.k === 'j' ? x.p : x.k === 'c' ? C.makeCalc(x.p, x.seed) : x.p.build();
  const leave = async () => { if (ses && ses.i < ses.list.length && ses.scores.length && !await ask('途中でやめますか？ここまでの記録は残ります。', 'やめる')) return; const b = ses ? ses.back : '#/today'; ses = null; go(b); };
  function vRun() {
    if (!ses) return go('#/today');
    if (ses.i >= ses.list.length) return vDone();
    const x = ses.list[ses.i], o = body(x), n = `${ses.i + 1} / ${ses.list.length}`;
    show(`${ses.title}　${n}`, `<div${o.sheet ? ' class="split"' : ''}><div class="card"><p class="sub">${esc(topicOf[x.p.topic].title)}${x.p.title && x.p.title !== topicOf[x.p.topic].title ? '｜' + esc(x.p.title) : ''}</p><div>${o.q}</div></div><form class="card" id="ans">${x.k === 'j' ? journalInput(o) : sheetInput(o)}<p></p><button class="btn p w">答え合わせ</button></form></div>`, { focus: 1, wide: !!o.sheet, back: leave });
    const form = $('#ans'); wire(form);
    form.onsubmit = e => {
      e.preventDefault(); const v = readInput(form.querySelector('[data-kind]')); if (isBlank(v) && !form.dataset.blank) { form.dataset.blank = 1; return toast('未記入です。もう一度押すと、答えを見ます。'); }
      const r = x.k === 'j' ? journalResult(o, v) : sheetResult(o, v), pass = C.isPass({ k: x.k, s: r.s });
      add({ k: x.k, id: x.id, tp: x.p.topic, s: r.s, ...(x.seed && { sd: x.seed }) }); ses.scores.push(r.s);
      const qText = form.previousElementSibling.innerText, canAsk = !pass && sync.status();
      form.parentElement.className = ''; form.outerHTML = `<div class="card" id="res" tabindex="-1"><p class="verdict ${pass ? 'ok' : 'ng'}">${pass ? '正解' : x.k === 'j' ? '不正解' : `${Object.values(r.ok).filter(Boolean).length} / ${Object.keys(r.ok).length} 欄 正解`}</p>${r.html}<p></p><a href="#/topic/${x.p.topic}" class="sub" id="toTopic">この論点の解説を見る</a></div>${canAsk ? '<div class="card"><button class="btn w" id="why">なぜ間違えた？AIに聞く</button><div id="whyOut" aria-live="polite"></div></div>' : ''}<div class="row"><button class="btn p w" id="next">${ses.i + 1 < ses.list.length ? '次の問題' : '結果を見る'}</button></div>`;
      $('#res').focus({ preventScroll: true }); $('#res').scrollIntoView({ block: 'start' }); scrollBy(0, -64);
      $('#next').onclick = () => { ses.i++; vRun(); };
      $('#toTopic').onclick = () => { ses.i++; ses.resume = true; };
      if (canAsk) askWhy(qText, $('#res').innerText);
    };
  }
  // 間違えた問題の「なぜ？」。同期の入口（自分の Apps Script）経由で Claude に聞く。キーは入口の側にあり、画面には置かない。説明は保存しない。
  const WHY_ERR = { key: '接続コードが違います。設定で入れ直してください。', nokey: 'AIのキーがまだ入っていません（Apps Script のスクリプト プロパティ ANTHROPIC_API_KEY）。', aikey: 'AIのキーが違うか、使えなくなっています。', credit: 'APIの残高が足りません。', busy: 'AIが混み合っています。少し待ってもう一度押してください。', bad: 'この問題は長すぎて送れませんでした。', ai: 'AIが説明を作れませんでした。もう一度押してください。' };
  function askWhy(q, res) {
    const b = $('#why'), out = $('#whyOut');
    b.onclick = async () => {
      const s = sync.status(); if (!s) return; b.disabled = true; b.textContent = '考えています…（20秒ほど）'; out.innerHTML = '';
      let r = null; try { r = await (await fetch(s.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: s.key, action: 'why', q, res }) })).json(); } catch { /* 下で伝える */ }
      if (!b.isConnected) return; // 次の問題へ進んだ
      if (r && r.ok && r.text) { b.remove(); out.innerHTML = `<h3>AIの説明</h3><p style="white-space:pre-wrap">${esc(r.text)}</p><p class="sub">AIの説明です。正解と解き方は、上に出ているものが正しいです。</p>`; }
      else { b.disabled = false; b.textContent = 'もう一度聞く'; out.innerHTML = `<p class="sub">${r ? WHY_ERR[r.error] || 'サーバーで失敗しました。' : '通信できませんでした。電波を確かめてください。'}</p>`; }
    };
  }
  function vDone() {
    const s = ses, avg = s.scores.reduce((a, b) => a + b, 0) / s.scores.length;
    if (s.quiz && !s.logged) { s.logged = true; add({ k: 'Q', id: s.quiz, tp: s.quiz, s: avg }); }
    const miss = s.list.filter((x, i) => !C.isPass({ k: x.k, s: s.scores[i] })), next = s.quiz && order.find(t => t.id !== s.quiz && C.topicStatus(log, t.id) === 'new');
    show('結果', `<div class="card"><p class="sub">${esc(s.title)}</p><p class="big">${pct(avg)}</p><p>${s.quiz ? avg >= 0.8 ? 'この論点は合格です。' : '8割で合格です。間違えた問題は明日の復習に出ます。' : miss.length ? `間違えた${miss.length}問は、明日の復習に出ます。` : '全問正解です。'}</p></div>${miss.length ? '<button class="btn w" id="again">間違えた問題をもう一度</button><p></p>' : ''}${next ? `<a class="btn w" href="#/topic/${next.id}">次の論点：${esc(next.title)}</a><p></p>` : ''}<button class="btn p w" id="end">終わる</button>`, { focus: 1, back: leave });
    $('#end').onclick = leave; if (miss.length) $('#again').onclick = () => start(s.title, miss.map(x => item(x.id)), { back: s.back });
  }
  function quizFor(id) { // 解いた回数の少ない順。計算は2問まで
    const cnt = {}; log.forEach(e => { cnt[e.id] = (cnt[e.id] || 0) + 1; });
    const by = l => l.filter(p => p.topic === id).map((p, i) => ({ p, i, c: cnt[p.id] || 0 })).sort((a, b) => a.c - b.c || a.i - b.i).map(x => x.p);
    const c = by(DB.calcs), j = by(DB.journals), nc = Math.min(c.length, Math.max(2, 5 - j.length));
    return [...j.slice(0, 5 - nc), ...c.slice(0, nc)].map(p => item(p.id));
  }
  function pickSet(list, n) { // 新しい問題 → 正答率の低い問題 の順
    const last = {}; log.forEach(e => { if (e.s != null) last[e.id] = e.s; }); const r = C.rng(Date.now());
    return r.shuffle(r.shuffle(list).sort((a, b) => (last[a.id] == null ? -1 : last[a.id]) - (last[b.id] == null ? -1 : last[b.id])).slice(0, n)).map(p => item(p.id));
  }
  const studied = () => new Set(log.filter(e => e.k === 'Q' || e.k === 'L').map(e => e.id));

  // ---- ホーム ----
  const REVIEW = 10, order = C.course(DB.topics);
  function vToday() {
    const now = Date.now(), today = C.dayOf(now), re = C.recommend({ topics: DB.topics, bigs: DB.bigs, mocks: DB.mocks, log, exam: settings.exam, now });
    const wk = C.weak(log).slice(0, 3), cnt = a => { const t = DB.topics.filter(x => x.area === a); return [t.filter(x => C.topicStatus(log, x.id) === 'pass').length, t.length]; };
    const row = x => { // [見出し, 題, 右の目安]
      if (x.type === 'topic') return [x.cont ? '続きから' : '次の論点', topicOf[x.id].title, `約${topicOf[x.id].min}分`];
      if (x.type === 'review') return ['間違えた問題', `復習 ${x.n}問`, x.n > REVIEW ? `${REVIEW}問ずつ` : ''];
      if (x.type === 'big') { const b = DB.bigs.find(y => y.id === x.id); return ['総合問題', b.title, `約${b.min}分`]; }
      return ['模試', `第${x.no}回`, '90分'];
    };
    const mock = getMock(), prog = ([a, b], n) => `<div class="card"><div class="row"><b class="grow">${n}</b><span class="sub">${a} / ${b} 論点 合格</span></div><div class="bar"><i style="width:${a / b * 100}%"></i></div></div>`;
    show('ホーム', `${mock ? '<a class="btn p w" href="#/exam">途中の模試に戻る</a><p></p>' : ''}<div class="card"><p class="big">${re.left > 0 ? `受験まであと${re.left}日` : re.left === 0 ? '受験日です' : '受験日を過ぎました'}</p><p class="sub">${re.left < 0 ? '<a href="#/settings">次の受験日を設定する</a>' : re.rest ? `まだ開いていない論点は${re.rest}個。${re.perWeek ? `週に${re.perWeek}個ほど進めると、受験の2週間前に一周できます。` : ''}` : '全部の論点を一度は開きました。'}</p></div>
<h2>おすすめ</h2><ul class="list">${re.items.map((x, i) => { const [a, b, c] = row(x); return `<li><button data-i="${i}"><span class="grow"><span class="sub">${a}</span><br>${i ? esc(b) : `<b>${esc(b)}</b>`}</span><span class="m">${c}</span></button></li>`; }).join('')}<li><a href="#/learn"><span class="grow">ほかの論点を選ぶ</span></a></li></ul>
<h2>すきま時間に</h2><ul class="list"><li><button data-q="j"><span class="grow">仕訳を3問</span><span class="m">約5分</span></button></li><li><button data-q="c"><span class="grow">計算を1問</span><span class="m">約4分</span></button></li></ul>
<h2>苦手な論点</h2>${wk.length ? `<ul class="list">${wk.map(w => `<li><a href="#/topic/${w.tp}"><span class="grow">${esc(topicOf[w.tp].title)}</span><span class="m">正答率 ${pct(w.rate)}</span></a></li>`).join('')}</ul>` : '<p class="sub">1つの論点を5問以上解くと、正答率8割未満のものがここに出ます。</p>'}
<h2>進み具合</h2><div class="grid2">${prog(cnt('s'), '商業簿記')}${prog(cnt('k'), '工業簿記')}</div><p class="sub"><a href="#/settings" id="sync">${syncText()}</a></p>`, { tab: 'today' });
    on('[data-i]', b => {
      const x = re.items[b.dataset.i];
      if (x.type === 'topic') go('#/topic/' + x.id); else if (x.type === 'mock') go('#/mock'); else if (x.type === 'big') start('総合問題', [item(x.id)]);
      else start('復習', C.dueList(log, settings.exam, today).map(d => item(d.id)).filter(Boolean).slice(0, REVIEW));
    });
    on('[data-q]', b => { // 開いた論点から出す。まだなければ全部から
      const j = b.dataset.q === 'j', all = j ? DB.journals : DB.calcs, s = studied(), l = all.filter(p => s.has(p.topic));
      start(j ? '仕訳' : '計算', pickSet(l.length ? l : all, j ? 3 : 1));
    });
  }

  // ---- 学ぶ ----
  let area = 'all';
  function vLearn() {
    const M = { new: ['', '未学習'], doing: ['…', '学習中'], pass: ['✓', '合格'] }, st = t => C.topicStatus(log, t.id), next = order.find(t => st(t) === 'new');
    const list = area === 'all' ? order : DB.topics.filter(t => t.area === area);
    show('学ぶ', `<div class="seg">${[['all', 'おすすめ順'], ['s', '商業簿記'], ['k', '工業簿記']].map(([a, n]) => `<button data-a="${a}" aria-pressed="${area === a}">${n}</button>`).join('')}</div><p class="sub">どの論点からでも始められます。</p><ul class="list">${list.map((t, i) => { const s = st(t); return `<li><a href="#/topic/${t.id}"><span class="mark ${s}">${M[s][0]}</span><span class="grow">${i + 1}. ${esc(t.title)}<br><span class="sub">${area === 'all' ? (t.area === 's' ? '商業・' : '工業・') : ''}${M[s][1]}</span>${t === next ? '　<b class="next">次のおすすめ</b>' : ''}</span><span class="m">約${t.min}分</span></a></li>`; }).join('')}</ul>`, { tab: 'learn' });
    on('[data-a]', b => { area = b.dataset.a; vLearn(); });
  }
  function vTopic(id) {
    const t = topicOf[id], l = DB.lessons[id]; if (!t) return go('#/learn');
    if (!log.some(e => e.k === 'L' && e.id === id)) add({ k: 'L', id });
    const back = () => { if (ses && ses.resume) { ses.resume = false; go('#/run'); } else go('#/learn'); };
    show(t.title, l.parts.map((p, i) => `${l.parts.length > 1 ? `<h2>${i + 1}. ${esc(p.title)}</h2>` : ''}<div class="card"><h3>要点</h3><ul class="pt">${p.point.map(x => `<li>${x}</li>`).join('')}</ul><h3>図で見る</h3>${p.fig}</div><div class="card"><h3>例題</h3><div>${p.example.q}</div><h3>解き方</h3><ol class="steps">${p.example.steps.map((x, n) => `<li${n ? ' hidden' : ''}>${x}</li>`).join('')}</ol><button class="btn w" data-step>次の手順を見る</button></div>`).join('') + `<div class="card"><h3>よくある間違い</h3><ul class="pt">${l.pitfalls.map(x => `<li>${x}</li>`).join('')}</ul></div>${ses && ses.resume ? '<button class="btn p w" id="res">問題に戻る</button><p></p>' : ''}<button class="btn ${ses && ses.resume ? '' : 'p'} w" id="quiz">確認問題を解く</button>`, { back, tab: 'learn' });
    on('[data-step]', b => { const n = b.previousElementSibling.querySelector('li[hidden]'); if (n) n.hidden = false; if (!b.previousElementSibling.querySelector('li[hidden]')) b.remove(); });
    $('#quiz').onclick = () => start(t.title, quizFor(id), { quiz: id, back: '#/learn' }); if ($('#res')) $('#res').onclick = back;
  }

  // ---- 解く ----
  const sv = { kind: 'j', tp: 'all', n: 10 };
  function vSolve() {
    const src = { j: DB.journals, c: DB.calcs, b: DB.bigs }[sv.kind], wk = new Set(C.weak(log).map(w => w.tp));
    const hit = p => sv.tp === 'all' || (sv.tp === 'weak' ? wk.has(p.topic) : sv.tp.length === 1 ? p.topic[0] === sv.tp : p.topic === sv.tp), list = src.filter(hit), has = new Set(src.map(p => p.topic));
    if (sv.tp.length === 3 && sv.tp !== 'all' && !has.has(sv.tp)) { sv.tp = 'all'; return vSolve(); }
    const last = {}; log.forEach(e => { if (e.s != null) last[e.id] = e.s; });
    const og = (a, n) => `<optgroup label="${n}">${DB.topics.filter(t => t.area === a && has.has(t.id)).map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</optgroup>`;
    show('解く', `<div class="seg">${[['j', '仕訳'], ['c', '計算'], ['b', '総合問題']].map(([k, n]) => `<button data-kd="${k}" aria-pressed="${sv.kind === k}">${n}</button>`).join('')}</div><label class="f">範囲<select id="tp"><option value="all">全部</option><option value="weak">苦手だけ</option><option value="s">商業簿記</option><option value="k">工業簿記</option>${og('s', '商業の論点')}${og('k', '工業の論点')}</select></label>
${sv.kind === 'b' ? list.length ? `<ul class="list">${list.map(p => `<li><button data-b="${p.id}"><span class="grow">${esc(p.title)}<br><span class="sub">約${p.min}分</span></span><span class="m">${last[p.id] == null ? '未挑戦' : '前回 ' + pct(last[p.id])}</span></button></li>`).join('')}</ul>` : '<p class="card">当てはまる問題がありません。</p>'
      : `<label class="f">問題数<select id="n">${[3, 5, 10, 20].map(n => `<option${n === sv.n ? ' selected' : ''}>${n}</option>`).join('')}</select></label><p class="sub">${list.length}${sv.kind === 'c' ? '種類。数字は毎回変わります。' : '問の中から、まだ解いていない問題と間違えた問題を先に出します。'}${sv.tp === 'weak' && !list.length ? '苦手な論点はまだありません。' : ''}</p><button class="btn p w" id="go"${list.length ? '' : ' disabled'}>始める</button>`}`, { tab: 'solve' });
    $('#tp').value = sv.tp; $('#tp').onchange = e => { sv.tp = e.target.value; vSolve(); }; on('[data-kd]', b => { sv.kind = b.dataset.kd; vSolve(); });
    on('[data-b]', b => start('総合問題', [item(b.dataset.b)], { back: '#/solve' }));
    if ($('#n')) { $('#n').onchange = e => { sv.n = Number(e.target.value); }; $('#go').onclick = () => start(sv.kind === 'j' ? '仕訳' : '計算', pickSet(list, sv.n), { back: '#/solve' }); }
  }

  // ---- 模試 ----
  const mocksDone = no => log.filter(e => e.k === 'M' && (!no || e.id === 'M:' + no));
  const getMock = () => load(K.mock, null, v => v === null || (!!v && Number.isFinite(v.start) && DB.mocks.some(m => m.no === v.no) && !!v.ans));
  function vMock() {
    const cur = getMock(), rs = mocksDone();
    show('模試', `${cur ? `<div class="card"><p><b>第${cur.no}回の途中です。</b>閉じている間も時間は進みます。</p><a class="btn p w" href="#/exam">続きから解く</a></div>` : ''}<p>90分・100点満点・70点で合格。大問ごとの配点は、公式には公表を確認できていないため想定配点です。表が大きいので、パソコンでの受験をすすめます。電卓と計算用紙を用意してください。</p>
<ul class="list">${DB.mocks.map(m => { const d = mocksDone(m.no); return `<li><button data-m="${m.no}"${cur ? ' disabled' : ''}><span class="grow">第${m.no}回<br><span class="sub">${m.sections.slice(1).map(s => esc(s.title)).join('・')}</span></span><span class="m">${d.length ? `最高 ${Math.max(...d.map(e => Math.round(e.s * 100)))}点` : '未受験'}</span></button></li>`; }).join('')}</ul>
${rs.length ? `<h2>これまでの結果</h2><ul class="list">${rs.slice().reverse().map(e => { const n = mocksDone().filter(x => x.id === e.id && x.t <= e.t).length; return `<li><a href="#/result/${encodeURIComponent(e.u)}"><span class="grow">第${e.id.slice(2)}回${n > 1 ? `（${n}回目）` : ''}<br><span class="sub">${jd(C.dayOf(e.t))}</span></span><span class="m">${Math.round(e.s * 100)}点　${e.s >= 0.7 ? '合格' : '不合格'}</span></a></li>`; }).join('')}</ul>` : ''}`, { tab: 'mock' });
    on('[data-m]', async b => { const no = Number(b.dataset.m); if (!await ask(`第${no}回を始めます。90分の時計は、閉じても止まりません。`, '始める')) return; if (save(K.mock, { no, start: Date.now(), sec: 0, ans: {} })) go('#/exam'); });
  }
  let tick;
  function vExam() {
    clearInterval(tick); // 大問を切り替えるたびに時計が増えないように
    const st = getMock(); if (!st) return go('#/mock');
    if (Date.now() - st.start >= LIMIT) return submit('時間切れのため、自動で提出しました。');
    const m = DB.mocks.find(x => x.no === st.no), sec = m.sections[st.sec];
    const blocks = sec.items.map((it, i) => { const o = it.kind === 'journal' ? it : it.build(); return `<section class="card"><h2>${sec.items.length > 1 ? `(${i + 1})　` : ''}<span class="sub">${it.kind === 'journal' ? it.pt : Object.values(o.fields).reduce((a, f) => a + (f.pt == null ? 1 : f.pt), 0)}点</span></h2><div class="${o.sheet ? 'split' : ''}"><div>${o.q}</div><div data-id="${it.id}">${it.kind === 'journal' ? journalInput(it, st.ans[it.id]) : sheetInput(o, st.ans[it.id])}</div></div></section>`; }).join('');
    show(`模試 第${st.no}回`, `<div class="seg" role="navigation" aria-label="大問">${m.sections.map((s, i) => `<button data-sec="${i}"${i === st.sec ? ' aria-current="page"' : ''}>第${i + 1}問</button>`).join('')}</div><p><b>第${st.sec + 1}問　${esc(sec.title)}</b>（${PTS[st.sec]}点）</p>${blocks}<div class="row">${st.sec < 4 ? '<button class="btn p grow" id="nx">次の大問へ</button>' : ''}<button class="btn ${st.sec < 4 ? '' : 'p'} grow" id="sub">提出する</button></div><p></p><button class="btn d s" id="quit">この模試をやめる</button>`, { focus: 1, wide: true, back: () => go('#/mock') });
    const keep = () => { main.querySelectorAll('[data-id]').forEach(d => { const v = readInput(d.firstElementChild); if (isBlank(v)) delete st.ans[d.dataset.id]; else st.ans[d.dataset.id] = v; }); save(K.mock, st); };
    wire(examRoot(), keep);
    const move = i => { keep(); st.sec = i; save(K.mock, st); vExam(); };
    on('[data-sec]', b => move(Number(b.dataset.sec))); if ($('#nx')) $('#nx').onclick = () => move(st.sec + 1);
    $('#sub').onclick = async () => { keep(); const all = m.sections.flatMap(s => s.items), n = all.filter(it => isBlank(st.ans[it.id])).length; if (await ask(n ? `まったく手を付けていない問題が${n}問あります。提出しますか？` : '提出して採点しますか？', '提出する')) submit(); };
    $('#quit').onclick = async () => { if (await ask('この回の答えは消えます。やめますか？', '消してやめる', true)) { localStorage.removeItem(K.mock); go('#/mock'); } };
    const draw = () => { const r = LIMIT - (Date.now() - st.start); if (r <= 0) { if (location.hash === '#/exam') { keep(); if ($('#dlg').open) $('#dlg').close('n'); submit('時間切れのため、自動で提出しました。'); } return; } const s = Math.ceil(r / 1000); $('#timer').textContent = `残り ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; $('#timer').classList.toggle('low', s <= 600); };
    draw(); tick = setInterval(draw, 1000);
  }
  // 大問を切り替えるたびに main へ聞き手が増えないよう、中身を1つの箱に移す
  function examRoot() { const d = document.createElement('div'); d.append(...main.childNodes); main.append(d); return d; }
  function submit(msg) {
    const st = getMock(); if (!st) return go('#/mock');
    const m = DB.mocks.find(x => x.no === st.no), t = Math.min(Date.now(), st.start + LIMIT), es = [], tp = {}; let total = 0;
    const sec = m.sections.map(s => { let got = 0; for (const it of s.items) { const v = st.ans[it.id]; let g, max, s1; if (it.kind === 'journal') { s1 = C.gradeJournal(v || { d: [], c: [] }, it) ? 1 : 0; max = it.pt; g = s1 * max; } else { const r = C.gradeFields(v, it.build().fields); g = r.got; max = r.max; s1 = r.s; } got += g; const x = tp[it.topic] = tp[it.topic] || [0, 0]; x[0] += g; x[1] += max; es.push({ u: `m${st.start}-${it.id}`, t, k: it.kind === 'journal' ? 'j' : 'b', id: it.id, tp: it.topic, s: s1 }); } total += got; return got; });
    const u = `m${st.start}`; add(...es, { u, t, k: 'M', id: 'M:' + m.no, s: total / 100, sec, tps: tp, ans: st.ans, min: Math.round((t - st.start) / 60000) });
    localStorage.removeItem(K.mock); clearInterval(tick); if (msg) toast(msg); go('#/result/' + u);
  }
  function vResult(u) {
    const e = log.find(x => x.u === u && x.k === 'M'), m = e && DB.mocks.find(x => 'M:' + x.no === e.id); if (!m) return go('#/mock');
    const pt = Math.round(e.s * 100), same = mocksDone(m.no), n = same.indexOf(e) + 1, before = mocksDone().filter(x => x.t < e.t).pop();
    show(`模試 第${m.no}回の結果${n > 1 ? `（${n}回目）` : ''}`, `<div class="card"><p class="big">${pt}点</p><p class="verdict ${pt >= 70 ? 'ok' : 'ng'}">${pt >= 70 ? '合格' : `不合格（あと${70 - pt}点）`}</p><p class="sub">${jd(C.dayOf(e.t))}・${e.min}分${before ? `・前の模試より${Math.round((e.s - before.s) * 100) >= 0 ? '+' : '−'}${Math.abs(Math.round((e.s - before.s) * 100))}点` : ''}</p></div>
<div class="card"><h3>大問別</h3>${m.sections.map((s, i) => `<div class="row"><span class="grow">第${i + 1}問　${esc(s.title)}</span><b>${e.sec[i]} / ${PTS[i]}</b></div><div class="bar"><i style="width:${e.sec[i] / PTS[i] * 100}%"></i></div>`).join('')}</div>
<h2>論点別</h2><ul class="list">${Object.entries(e.tps).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]).map(([k, [g, x]]) => `<li><a href="#/topic/${k}"><span class="grow">${esc(topicOf[k].title)}</span><span class="m">${g} / ${x}点</span></a></li>`).join('')}</ul>
<h2>答えと解説</h2><p class="sub">間違えた問題は、明日からの復習に出ます。</p><div class="card">${m.sections.map((s, i) => s.items.map((it, j) => { const o = it.kind === 'journal' ? it : it.build(), r = it.kind === 'journal' ? journalResult(it, e.ans[it.id]) : sheetResult(o, e.ans[it.id]); return `<details><summary>第${i + 1}問${s.items.length > 1 ? ` (${j + 1})` : ''}　<span class="res ${r.s === 1 ? 'ok' : 'ng'}">${it.kind === 'journal' ? r.s ? '○' : '×' : `${r.got} / ${r.max}点`}</span></summary><div>${o.q}</div>${r.html}</details>`; }).join('')).join('')}</div>`, { tab: 'mock', back: () => go('#/mock') });
  }

  // ---- 設定 ----
  function vSettings() {
    show('設定', `<form class="card" id="sf"><label class="f">受験日<input type="date" id="ex" required value="${settings.exam}"></label><button class="btn p w">保存する</button><p></p><p class="sub">ネット試験は2027年2月22日〜3月3日が休止です。2月に受けるなら21日が最後です。紙の試験は2月28日です。</p></form>
<div class="card"><h3>スマホとパソコンの同期</h3>${sync.status() ? `<p id="sync">${syncText()}</p><p class="sub">記録と設定は自分のスプレッドシートに保存しています。途中の模試だけは、始めた端末で終えてください。</p><div class="row"><button class="btn grow" id="syncgo">今すぐ同期</button><button class="btn grow" id="syncoff">この端末だけ外す</button></div>` : `<p>スプレッドシート「俺の簿記2級（記録）」の「接続」シートにある接続コードを貼ってください。</p><form id="cf"><label class="f">接続コード<input id="code" type="password" autocomplete="off" required></label><button class="btn p w">つなぐ</button></form>`}</div>
<div class="card"><h3>記録の控え</h3><p>書き出したファイルを読み込むと、今の記録と合わさります。</p><div class="row"><button class="btn grow" id="out">書き出す</button><button class="btn grow" id="in">読み込む</button></div><input type="file" id="file" accept=".json,application/json" hidden></div>
<div class="card"><h3>記録を消す</h3><p>${sync.status() ? '同期しているすべての端末の記録を消します。スプレッドシートには「消した記録」として控えが残ります。' : 'この端末の記録を全部消します。書き出したファイルがあれば、読み込んで戻せます。'}</p><button class="btn d" id="del">全部消す</button></div>
<div class="card"><h3>出題範囲</h3><p>日本商工会議所の出題区分表（2022年4月施行）の2級。2027年3月31日までの試験の範囲です。2027年4月1日からは範囲が変わります。問題はすべて自作です。</p><p class="sub"><a href="https://www.kentei.ne.jp/bookkeeping/exam-list">公式の出題区分表</a></p></div>`, { back: () => go('#/today') });
    $('#sf').onsubmit = e => { e.preventDefault(); const s = { ...settings, exam: $('#ex').value }; if (!C.okSettings(s)) return toast('入力を確かめてください。'); settings = { ...s, at: Date.now() }; if (save(K.set, settings)) { toast('保存しました。'); syncSoon(); } };
    if ($('#cf')) $('#cf').onsubmit = e => { e.preventDefault(); connect(S.decode($('#code').value)); };
    if ($('#syncgo')) { $('#syncgo').onclick = async () => { $('#sync').textContent = '同期しています…'; await sync.sync(); if (location.hash === '#/settings') vSettings(); }; $('#syncoff').onclick = async () => { if (await ask('この端末の同期を外します。この端末の記録はそのまま残ります。', '外す')) { sync.disconnect(); vSettings(); } }; }
    $('#out').onclick = async () => {
      const f = new File([JSON.stringify({ app: 'ore-boki2', settings, log })], `俺の簿記2級_${C.dayOf(Date.now())}.json`, { type: 'application/json' });
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
    $('#in').onclick = () => $('#file').click();
    $('#file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const o = C.readBackup(await f.text()); e.target.value = ''; if (!o) return toast('このアプリの記録ファイルではありません。今の記録は変えていません。'); const n = C.mergeLog(log, o.log).length - log.length; if (!await ask(`${n}件の記録を足します。今の記録は消えません。`, '読み込む')) return; if (!log.length) { settings = o.settings; save(K.set, settings); } add(...o.log); if (sync.status()) { clearTimeout(syncT); const r = await sync.sync({ restore: true }); if (r.error) return toast('この端末には読み込みました。同期はつながった時にもう一度読み込んでください。'); } toast('読み込みました。'); vSettings(); };
    $('#del').onclick = async () => { if (!await ask(`${sync.status() ? 'すべての端末' : 'この端末'}の記録を全部消します。途中の模試も消えます。`, '全部消す', true)) return; if (sync.status()) { clearTimeout(syncT); const r = await sync.sync({ clear: true }); if (r.error) return toast('同期できないため、消していません。つながる所でやり直してください。'); } localStorage.removeItem(K.log); localStorage.removeItem(K.mock); log = []; toast('消しました。'); vSettings(); };
  }

  async function connect(c) {
    if (!c) return toast('接続コードが正しくありません。'); toast('つないでいます…'); const r = await sync.connect(c);
    if (r.error) { if (r.error === 'key') sync.disconnect(); toast(r.error === 'key' ? '接続コードが違います。' : '今はつながりません。電波のある所で自動でやり直します。'); } else toast('つながりました。'); go('#/today');
  }
  function vConnect(code) { // リンクを開いただけではつながない。押すまで何も送らない
    const c = S.decode(code); history.replaceState(null, '', '#/connect'); if (!c) { toast('リンクが正しくありません。'); return go('#/settings'); }
    show('同期につなぐ', `<div class="card"><p>この端末の記録を、自分のスプレッドシートとつなぎます。すでにある記録は合わさります。</p><p class="note">自分のスプレッドシートのリンクを開いた時だけ、つないでください。</p><button class="btn p w" id="cn">つなぐ</button><p></p><p class="sub">iPhoneでホーム画面のアプリを使う場合は、アプリの「設定」に接続コードを貼ってください。</p></div>`, { back: () => go('#/today') });
    $('#cn').onclick = () => connect(c);
  }

  let quiet = false;
  function route(keep) {
    quiet = keep === true;
    clearInterval(tick); $('#timer').textContent = ''; $('#timer').className = '';
    const [, v, a] = location.hash.split('/');
    ({ today: vToday, learn: vLearn, topic: () => vTopic(a), solve: vSolve, run: vRun, mock: vMock, exam: vExam, result: () => vResult(decodeURIComponent(a || '')), settings: vSettings, connect: () => vConnect(a) }[v] || vToday)(); quiet = false;
  }
  addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && /^#?\/?(today)?$/.test(location.hash.replace('#/', ''))) route(true); if (!document.hidden) syncNow(); }); // 日付が変わった時のため
  addEventListener('online', syncNow); setInterval(() => { if (!document.hidden) syncNow(); }, 60000);
  route(); syncNow();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
