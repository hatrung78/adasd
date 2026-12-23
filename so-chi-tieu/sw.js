// Cất các file của app vào máy để mở được khi không có mạng.
// Sửa file nào thì tăng số phiên bản, nếu không máy vẫn dùng bản cũ.
const CACHE = 'so-chi-tieu-20';
const FILES = ['./', 'styles.css', 'calc.js', 'ai.js', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('so-chi-tieu-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Luôn mở từ bản đã cất: nhanh, chạy offline, và không bị ảnh hưởng khi nơi đăng web tạm dừng.
// Bản mới được tải ở sự kiện install khi sw.js trên mạng thay đổi.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const scope = new URL(self.registration.scope).pathname;
  const isApp = url.pathname === scope || url.pathname === scope + 'index.html';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = e.request.mode === 'navigate' && isApp ? await cache.match('./') : await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); } catch (err) {
      return (e.request.mode === 'navigate' && await cache.match('./')) || Response.error();
    }
  })());
});
