/* 오프라인 열기 — 한 번 연 화면 파일을 이 기기에 저장해 두고, 인터넷이 없으면 저장본으로 연다.
   인터넷이 있으면 항상 새 파일을 먼저 받아(새 버전을 올리면 다음에 열 때 바로 바뀜) 저장본도 갱신.
   AI 회사 주소(다른 사이트) · 사진(blob:)은 건드리지 않는다. */
const CACHE = "blog-app-v2";
const FILES = ["./", "index.html", "draft.html", "style.css", "draft.css", "templates.js", "store_ipad.js", "prompt.js", "clip.js",
  "app.js", "write.js", "settings.js", "draft.js", "draft_test.js", "manifest.webmanifest", "guide/고정규칙.md", "guide/말투분석.md",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const res = await fetch(r, {cache: "no-cache"});
      if (res.ok) c.put(u.origin + u.pathname, res.clone());     // ?p=… 는 빼고 한 벌만 보관
      return res;
    } catch (err) {
      return (await c.match(r, {ignoreSearch: true})) || (await c.match("index.html")) || Response.error();
    }
  })());
});
