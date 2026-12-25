// オフライン対応。保存済みを返す。ファイルを直したら下の数字を1つ上げる（上げると全部まとめて新しくなる）。
const CACHE = 'boki2-v7';
const FILES = ['./', 'index.html', 'core.js', 'sync.js', 'data.js', 'app.js', 'haikei.js', 'theme.js', 'manifest.json', 'icon.svg', 'icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('boki2-v') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !FILES.some(f => new URL(f, self.registration.scope).pathname === url.pathname)) return;
  // 同じ住所にある別のアプリが保存分を消すことがある。無ければ取り直し、画面を開くたびに欠けた分を補う。
  const open = caches.open(CACHE);
  e.respondWith(open.then(async c => { const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; const r = await fetch(e.request); if (r.ok) await c.put(url.origin + url.pathname, r.clone()); return r; }));
  if (e.request.mode === 'navigate') e.waitUntil(open.then(async c => { for (const f of FILES) if (!await c.match(f)) await c.add(new Request(f, { cache: 'reload' })); }).catch(() => {}));
});
