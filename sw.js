/* كاش بسيط + مانيفست وأيقونة بيتغيروا مع بيانات المركز على نفس الروابط */
const CACHE = 'tahfeez-v9';
const FILES = ['./', './index.html', './styles.css', './surahs.js', './app.js', './icon.svg'];
const BRAND_DB = 'tahfeez-brand';

let brandCache = null;
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(BRAND_DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('brand')) r.result.createObjectStore('brand'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function readBrand() {
  if (brandCache) return brandCache;
  try {
    const db = await idb();
    brandCache = await new Promise(res => {
      const g = db.transaction('brand', 'readonly').objectStore('brand').get('center');
      g.onsuccess = () => res(g.result || null);
      g.onerror = () => res(null);
    });
  } catch (e) { brandCache = null; }
  return brandCache;
}
async function writeBrand(v) {
  brandCache = v;
  try {
    const db = await idb();
    db.transaction('brand', 'readwrite').objectStore('brand').put(v, 'center');
  } catch (e) {}
}
self.addEventListener('message', e => { if (e.data && e.data.type === 'brand') writeBrand(e.data.brand); });

async function iconBlob(size) {
  const b = await readBrand();
  if (!b || !b.photo) return null;
  let bmp = null;
  try { bmp = await fetch(b.photo).then(r => r.blob()).then(bl => createImageBitmap(bl)); } catch (e) { return null; }
  const cv = new OffscreenCanvas(size, size);
  const g = cv.getContext('2d');
  g.fillStyle = '#0B5445';
  g.fillRect(0, 0, size, size);
  const sc = Math.min(size / bmp.width, size / bmp.height);
  const w = bmp.width * sc, h = bmp.height * sc;
  g.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
  return cv.convertToBlob({ type: 'image/png' });
}

function blobDataUrl(blob) {
  return new Promise(res => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.onerror = () => res('');
    fr.readAsDataURL(blob);
  });
}

async function manifestResponse() {
  const b = await readBrand();
  const name = (b && b.name) || 'مركز تحفيظ القرآن الكريم';
  const words = name.split(/\s+/);
  let icons = [{ src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }];
  if (b && b.photo) {
    /* الأيقونة جوه المانيفست نفسه، عشان تتنزّل معاه على طول من غير طلب ملف منفصل */
    const [b192, b512] = await Promise.all([iconBlob(192), iconBlob(512)]);
    const d192 = b192 ? await blobDataUrl(b192) : '';
    const d512 = b512 ? await blobDataUrl(b512) : '';
    if (d192 && d512) {
      icons = [
        { src: d192, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: d512, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: d512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
      ];
    } else {
      icons = [
        { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
      ];
    }
  }
  const m = {
    id: './',
    name: name,
    short_name: words.length > 2 ? words.slice(0, 2).join(' ') : name,
    description: 'نظام إدارة مركز تحفيظ القرآن',
    lang: 'ar', dir: 'rtl',
    start_url: './', scope: './',
    display: 'standalone', orientation: 'portrait',
    background_color: '#F6F5F0', theme_color: '#0B5445',
    icons: icons
  };
  return new Response(JSON.stringify(m), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/manifest.webmanifest')) { e.respondWith(manifestResponse()); return; }
  if (url.pathname.endsWith('/icon-192.png') || url.pathname.endsWith('/icon-512.png')) {
    const size = url.pathname.endsWith('/icon-512.png') ? 512 : 192;
    e.respondWith(iconBlob(size).then(bl => bl
      ? new Response(bl, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } })
      : fetch('./icon.svg')));
    return;
  }
  e.respondWith(
    fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return r;
    }).catch(() => caches.match(e.request).then(m => m || caches.match('./index.html')))
  );
});
