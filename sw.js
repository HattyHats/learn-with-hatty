/* Learn With Hatty v10: network-first public pages; a coherent offline shell.
   Netlify's extensionless URLs and explicit HTML URLs share canonical keys.
   An updated worker waits until existing clients close or request activation. */
const CACHE_NAME = 'hatty-shell-v10';
const PREVIOUS_CACHE = 'hatty-shell-v9';
const SCOPE = new URL(self.registration.scope);
const shellURL = path => new URL(path, SCOPE).href;

const ROUTES = [
  { key: 'index.html', online: './', aliases: ['', 'index.html', 'index', 'index/'] },
  { key: 'privacy-policy.html', online: 'privacy-policy', aliases: ['privacy-policy.html', 'privacy-policy', 'privacy-policy/'] },
  { key: 'terms.html', online: 'terms', aliases: ['terms.html', 'terms', 'terms/'] },
  { key: 'labs/photo-metadata.html', online: 'labs/photo-metadata', aliases: ['labs/photo-metadata.html', 'labs/photo-metadata', 'labs/photo-metadata/'] }
];
const routesByPath = new Map();
for (const route of ROUTES) {
  for (const alias of route.aliases) routesByPath.set(new URL(alias, SCOPE).pathname, route);
}
const routeFor = url => url.origin === SCOPE.origin ? routesByPath.get(url.pathname) : undefined;

const SHELL_ASSETS = [
  'favicon.png', 'favicon.ico', 'apple-touch-icon.png', 'grey-hat-nb.png',
  'manifest.json', 'icon-512.png',
  'hatty-ecosystem.css?v=10', 'hatty-ecosystem.js?v=10',
  'hatty-sites.json?v=10', 'hub-ticker.js?v=10', 'hub-ad-responsive.css?v=10',
  'labs/photo-metadata.css?v=10', 'labs/photo-metadata.js?v=10', 'labs/sample-photo.jpg'
];
const shellAssets = new Set(SHELL_ASSETS.map(shellURL));

// The optional cinematic intro is intentionally absent from precache, so a
// skipped intro does not fetch Three.js, its scene module, or large textures.
const optionalAssets = new Set([
  'space_assets/splash-scene.js?v=10', 'space_assets/three.min.js?v=10',
  'space_assets/saturn.jpg', 'space_assets/saturn_rings.png',
  'space_assets/earth.jpg', 'space_assets/moon.jpg',
  'space_assets/jupiter.jpg', 'space_assets/mars.jpg'
].map(shellURL));

// A second tab can activate v10 while an older v9 page is still open. Keep
// its exact already-published asset URLs available, never its old HTML.
const previousAssets = new Set([
  'hatty-ecosystem.css?v=9', 'hatty-ecosystem.js?v=9',
  'labs/photo-metadata.css', 'labs/photo-metadata.js', 'space_assets/three.min.js'
].map(shellURL));

function validAsset(response, url) {
  if (response.status !== 200 || response.redirected || response.url !== url) return false;
  const type = (response.headers.get('Content-Type') || '').toLowerCase();
  const pathname = new URL(url).pathname;
  if (pathname.endsWith('.js')) return /^(application|text)\/(javascript|ecmascript)\b/.test(type);
  if (pathname.endsWith('.css')) return type.startsWith('text/css');
  if (pathname.endsWith('.json')) return /^(application|text)\/(json|manifest\+json)\b/.test(type);
  if (/\.(png|jpe?g|ico)$/.test(pathname)) return type.startsWith('image/');
  return false;
}

async function precache() {
  // Fetch every required asset before writing the release cache. A missing
  // asset or a hosting error masquerading as HTML cannot activate a partial
  // offline release. Explicit reload bypasses a browser's old HTTP cache.
  const entries = await Promise.all([
    ...ROUTES.map(async route => {
      const key = shellURL(route.key);
      const response = await fetch(key, { cache: 'reload', credentials: 'same-origin', redirect: 'follow' });
      if (response.status !== 200 ||
          !response.headers.get('Content-Type')?.toLowerCase().startsWith('text/html') ||
          !response.url || routeFor(new URL(response.url)) !== route) {
        throw new Error('Offline page unavailable: ' + route.key);
      }
      return [key, response];
    }),
    ...SHELL_ASSETS.map(async path => {
      const key = shellURL(path);
      const response = await fetch(key, { cache: 'reload', credentials: 'same-origin', redirect: 'follow' });
      if (!validAsset(response, key)) throw new Error('Offline asset unavailable: ' + path);
      return [key, response];
    })
  ]);
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(entries.map(([key, response]) => cache.put(key, response)));
}

self.addEventListener('install', event => event.waitUntil(precache()));
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key =>
    key.startsWith('hatty-shell-') && key !== CACHE_NAME && key !== PREVIOUS_CACHE
  ).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

function unavailable() {
  return new Response('This page is unavailable offline. Reconnect and try again.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== SCOPE.origin || request.headers.has('range')) return;
  if (!url.pathname.startsWith(SCOPE.pathname)) return;
  const navigation = request.mode === 'navigate';
  const route = navigation ? routeFor(url) : undefined;
  const shellAsset = shellAssets.has(url.href);
  const optionalAsset = optionalAssets.has(url.href);
  const previousAsset = previousAssets.has(url.href);
  // Never intercept or store third-party ads, market responses, user data,
  // arbitrary requests, video/audio, or downloads.
  if (!navigation && !shellAsset && !optionalAsset && !previousAsset) return;

  event.respondWith((async () => {
    try {
      // Normal loads always attempt to get current server content. The
      // required offline shell stays pinned to the installed release, so an
      // older worker cannot overwrite it with a future HTML/asset combination.
      const response = await fetch(request, { cache: 'no-cache' });
      if (optionalAsset && validAsset(response, url.href)) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(url.href, response.clone());
        } catch (_) { /* A cache quota issue must not break the online intro. */ }
      }
      return response;
    } catch (_) {
      if (route) {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(shellURL(route.key));
        if (cached) {
          // A trailing slash on a file-like route changes relative asset
          // resolution. Redirect only that known alias before returning HTML.
          if (url.pathname !== SCOPE.pathname && url.pathname.endsWith('/')) {
            const target = new URL(route.online, SCOPE);
            target.search = url.search;
            return Response.redirect(target.href, 302);
          }
          return cached;
        }
      } else if (shellAsset || optionalAsset) {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(url.href);
        if (cached) return cached;
      } else if (previousAsset) {
        // Only exact old script/style URLs are eligible during migration.
        const cached = await caches.match(url.href, { cacheName: PREVIOUS_CACHE });
        if (cached) return cached;
      }
      return unavailable();
    }
  })());
});
