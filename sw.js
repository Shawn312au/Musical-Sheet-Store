/* 把整个 App 存在设备里，没有网络也能打开。改了任何文件都要把 VERSION 加一。 */
const VERSION = 'scores-v23';
const FILES = [
  './', 'style.css', 'music.js', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js',
  'vendor/pinyin-pro/pinyin-pro.js',
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'vendor/tesseract/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract/chi_sim.traineddata.gz',
];
addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  /* vendor/ 里的大文件不会变，直接从旧版的缓存搬过来，不用重新下载。以后要换 vendor 的文件，请放到新的文件名 */
  for (const k of await caches.keys()) if (k.startsWith('scores-') && k !== VERSION) {
    const old = await caches.open(k);
    for (const q of await old.keys()) if (new URL(q.url).pathname.includes('/vendor/') && !await c.match(q)) await c.put(q, await old.match(q));
  }
  const need = [];
  for (const f of FILES) if (!f.startsWith('vendor/') || !await c.match(f)) need.push(new Request(f, { cache: 'reload' }));
  await c.addAll(need);
  await skipWaiting();
})()));
addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('scores-') && k !== VERSION) await caches.delete(k);
  await clients.claim();
})()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok && u.pathname.includes('/vendor/')) await c.put(e.request, r.clone());
    return r;
  })());
});
