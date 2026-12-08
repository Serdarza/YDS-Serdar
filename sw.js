// YDS Serdar — Service Worker
// Yeni sürüm yayınlarken VERSION'ı artır: kullanıcıya "Güncelleme var, yenile" bildirimi çıkar.
const VERSION = 'v1.0.0';
const SHELL = `yds-shell-${VERSION}`;
const IMG = 'yds-img-v1';
const IMG_MAX = 400;

const SHELL_FILES = [
  './',
  'index.html',
  'manifest.json',
  'css/styles.css',
  'js/app.js',
  'js/storage.js',
  'js/speech.js',
  'js/quiz.js',
  'data/words.json',
  'assets/images/manifest.json',
  'assets/icons/icon.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/maskable-512.png',
  'assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('yds-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function trimImages() {
  const c = await caches.open(IMG);
  const keys = await c.keys(); // ekleme sırasıyla döner: en eski başta
  for (let i = 0; i < keys.length - IMG_MAX; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Görseller: cache-first, ayrı önbellek, en fazla 400
  if (/\/assets\/images\/(webp|thumb)\//.test(url.pathname)) {
    e.respondWith(
      caches.open(IMG).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          await c.put(req, res.clone());
          trimImages();
        }
        return res;
      }),
    );
    return;
  }

  // Veri dosyaları: önce ağ (yeni kelimeler/görseller hemen gelsin), çevrimdışıysa önbellek
  if (/\/(data\/words\.json|assets\/images\/manifest\.json)$/.test(url.pathname)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true })),
    );
    return;
  }

  // Sayfa gezintisi: çevrimdışıysa uygulama kabuğu
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('index.html')));
    return;
  }

  // Kabuk dosyaları: cache-first
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
