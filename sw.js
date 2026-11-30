// Panoul pe ecranul principal: pagina se deschide și fără semnal (cu ce
// s-a văzut ultima dată), iar datele se cer mereu proaspete. Se ține minte
// doar pagina, stilurile și scriptul — niciodată răspunsurile serverului,
// în care sunt adresele și mesajele oamenilor.

const CACHE = 'motif-panou-v1';
// Biblioteca de login vine de pe CDN, la o versiune fixă (aceeași ca în index.html).
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.js';
const SITE_CSS = 'https://cnc.motif.ro/css/site.css';
const SHELL = ['./', 'panou.css', 'panou.js', 'icon-180.png', 'icon-192.png', SITE_CSS, SUPABASE_JS];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Întâi rețeaua (ca o versiune nouă să se vadă imediat), apoi ce e ținut minte.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (!SHELL.some(p => new URL(p, self.registration.scope).href.split('?')[0] === url.href.split('?')[0])) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
