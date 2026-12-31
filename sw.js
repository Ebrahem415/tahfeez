/* كاش بسيط + مانيفست وأيقونة بيتغيروا مع بيانات المركز على نفس الروابط */
const CACHE = 'tahfeez-v66';
const FILES = ['./', './index.html', './styles.css', './surahs.js', './cloud.js', './app.js', './manifest.webmanifest', './icon.svg', './icon-maskable.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
const BASE = self.registration.scope; /* https://…/tahfeez/ — هوية التثبيت */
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
  const src = (b && b.photo) || './icon.svg';
  if (!src) return null;
  let bmp = null;
  try { bmp = await fetch(src).then(r => r.blob()).then(bl => createImageBitmap(bl)); } catch (e) { return null; }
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
  const name = (b && b.name) || 'تحفيظ';
  const words = name.split(/\s+/);
  /* أيقونة المُثبِّت لازم تكون ملف حقيقي على النت — كروم وجوجل بينزّلوها بأنفسهم */
  const raw = (b && b.iconUrl) || '';
  /* لازم رابط صورة نقطية حقيقية على النت — كروم بيعتمد على ملف PNG للاسم والأيقونة */
  const pub = /^https?:\/\/[^\s]+\.(png|webp)(\?[^\s]*)?$/i.test(raw) ? raw : '';
  const icons = pub
    ? [
        { src: pub, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: pub, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: './icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    : [
        { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: './icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ];
  const short = words.length > 2 ? words.slice(0, 2).join(' ') : name;
  const m = {
    id: BASE,
    name: name,
    short_name: short.length > 14 ? short.slice(0, 14).trim() : short,
    description: 'إدارة مركز تحفيظ القرآن: الطلاب والحضور والتسميع والمدفوعات',
    lang: 'ar', dir: 'rtl',
    start_url: BASE, scope: BASE,
    display: 'standalone', display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: '#F6F5F0', theme_color: '#0B5445',
    categories: ['education', 'productivity'],
    prefer_related_applications: false,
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
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k.indexOf('tahfeez-') === 0).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/manifest.webmanifest')) { e.respondWith(manifestResponse()); return; }
  if (url.pathname.endsWith('/icon-192.png') || url.pathname.endsWith('/icon-512.png')) {
    const size = url.pathname.endsWith('/icon-512.png') ? 512 : 192;
    /* لو المركز حاطط لوجو بنعمله هنا، ولو مفيش بنسيب الطلب يروح للشبكة على ملف الـPNG الثابت */
    e.respondWith((async () => {
      const b = await readBrand();
      if (b && (b.photo || b.iconUrl)) {
        const bl = await iconBlob(size);
        if (bl) return new Response(bl, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
      }
      return fetch(e.request);
    })());
    return;
  }
  /* فتح الصفحة: من الشبكة، ولو مفيش نت من الكاش، ولو مفيش كاش صفحة «غير متصل» */
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(r => {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
        return r;
      }).catch(() => caches.match('./index.html').then(m => m || offlinePage()))
    );
    return;
  }
  /* ملفات الموقع: من الكاش فورًا مع تحديث في الخلفية */
  e.respondWith(
    caches.match(e.request).then(hit => {
      const net = fetch(e.request).then(r => {
        if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); }
        return r;
      }).catch(() => hit || Response.error());
      return hit || net;
    })
  );
});

function offlinePage() {
  const html = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>غير متصل</title>' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F5F0;' +
    'font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#1C2A24;padding:24px}' +
    '.c{max-width:340px;text-align:center;background:#fff;border:1px solid #E4E5DC;border-radius:22px;padding:28px 22px;' +
    'box-shadow:0 10px 30px rgba(11,84,69,.08)}.i{width:56px;height:56px;border-radius:18px;background:#EFF3EE;' +
    'display:grid;place-items:center;margin:0 auto 14px;color:#0B5445}h1{font-size:19px;margin:0 0 8px}' +
    'p{font-size:13.5px;line-height:1.9;color:#5B6B62;margin:0 0 18px}' +
    'button{background:#0B5445;color:#fff;border:0;border-radius:14px;padding:12px 22px;font-size:14px;' +
    'font-family:inherit;cursor:pointer}</style></head><body><div class="c">' +
    '<div class="i"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.7" stroke-linecap="round"><path d="M2 8.5a16 16 0 0 1 20 0"/><path d="M5 12.5a11 11 0 0 1 14 0"/>' +
    '<path d="M8.5 16.5a6 6 0 0 1 7 0"/><path d="M12 20h.01"/><path d="M3 3l18 18"/></svg></div>' +
    '<h1>أنت غير متصل بالإنترنت</h1><p>افتح الموقع مرة واحدة وأنت متصل عشان يتخزن على جهازك، وبعدها يقدر يفتح من غير نت.</p>' +
    '<button onclick="location.reload()">حاول تاني</button></div></body></html>';
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
