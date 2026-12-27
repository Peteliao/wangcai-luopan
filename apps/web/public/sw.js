/* 旺财小罗盘 Service Worker：仅预缓存应用壳，核心计算全部在本地完成 */
const SHELL_CACHE = 'wangcai-shell-v7';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 开发期与 HMR 资源不走缓存
  if (url.pathname.startsWith('/src/') || url.pathname.startsWith('/@')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        // 仅缓存带内容哈希的静态资源，避免 ?v= 等查询串导致 CacheStorage 无限增长
        if (res.ok && res.type === 'basic' && !url.search && url.pathname.includes('/assets/')) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
  );
});
