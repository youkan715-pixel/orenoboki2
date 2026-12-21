// 端末と記録の置き場所（自分のスプシ）をそろえる。まだ送れていない記録は out に残り、つながった時に送る。
(function (root) {
  const KEY = 'boki2-sync', BATCH = 300;
  function decode(text) {
    try {
      const code = String(text).trim().replace(/^.*#\/connect\//, '').replace(/-/g, '+').replace(/_/g, '/'), o = JSON.parse(atob(code)), u = new URL(o.url);
      const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      if (typeof o.key !== 'string' || !o.key || !(local || (u.origin === 'https://script.google.com' && /^\/macros\/s\/[\w-]+\/exec$/.test(u.pathname)))) return null;
      return { url: u.href, key: o.key };
    } catch { return null; }
  }
  // env: {storage, fetch, now, getLog, setLog, getSettings, setSettings, merge}
  function createSync(env) {
    let running = null, again = false;
    const read = () => { try { const s = JSON.parse(env.storage.getItem(KEY)); return s && s.url && s.key ? s : null; } catch { return null; } };
    const write = s => env.storage.setItem(KEY, JSON.stringify(s));
    async function call(s, req) {
      const r = await env.fetch(s.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: s.key, gen: s.gen, from: s.from, ...req }) });
      if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }
    function take(res, sent, base) { // 待っている間に増えた記録があるので、保存済みの最新に当てる
      const s = read(); if (!s || s.url !== base.url || s.key !== base.key) return 0;
      let log = env.getLog(); const before = log.length;
      if (res.gen !== s.gen && res.cut) log = log.filter(e => e.t > res.cut);
      log = env.merge(log, res.log); env.setLog(log);
      const have = new Set(log.map(e => e.u)), gone = new Set(sent);
      let out = s.out.filter(u => !gone.has(u) && have.has(u));
      const mine = env.getSettings(); if (res.settings && res.settings.at > (mine.at || 0)) env.setSettings(res.settings);
      write({ ...s, gen: res.gen, from: res.from, out, last: env.now(), error: null }); return res.log.length || log.length !== before;
    }
    async function once(extra) {
      const s = read(); if (!s) return { error: 'off' };
      const by = new Map(env.getLog().map(e => [e.u, e])), add = (extra && extra.clear ? [] : s.out).map(u => by.get(u)).filter(Boolean).slice(0, BATCH), sent = add.map(e => e.u);
      let r; try { r = await call(s, { add, settings: env.getSettings(), ...extra }); } catch { r = { error: 'offline' }; }
      if (!r.ok) { const c = read(); if (c) write({ ...c, error: r.error || 'server' }); return { error: r.error || 'server' }; }
      return { changed: !!take(r, sent, s) };
    }
    async function loop(extra) {
      let changed = false, r = await once(extra);
      while (!r.error) { changed = changed || r.changed; const s = read(); if (!s || !(s.out.length || again)) break; again = false; r = await once(); }
      return { changed, error: r.error || null };
    }
    function sync(extra) {
      if (running) { if (!extra) { again = true; return running; } return running.then(() => sync(extra)); }
      again = false; running = loop(extra).finally(() => { running = null; }); return running;
    }
    return {
      sync, status: read,
      connect(c) { write({ ...c, gen: null, from: 0, out: env.getLog().map(e => e.u) }); return sync(); },
      disconnect() { env.storage.removeItem(KEY); },
      queue(us) { const s = read(); if (s) write({ ...s, out: [...new Set([...s.out, ...us])] }); }
    };
  }
  const api = { createSync, decode }; if (typeof module !== 'undefined') module.exports = api; else root.S = api;
})(typeof self !== 'undefined' ? self : this);
