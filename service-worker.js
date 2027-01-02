const CACHE_NAME = 'gps-caminhoneiro-shell-v108-curvas-pontos';
const VENDOR_CACHE = 'gps-caminhoneiro-vendor-v1';
const APP_SHELL = [
  './index.html', './js/portaria-rota.js', './js/empresas.js?v=102', './dados/empresas.json?v=102', './css/empresas.css',
  './js/pre-perfis.js', './dados/pre-perfis-locais.json',
  './js/modular/app-legado.js?v=108', './css/modular/base.css?v=106', './css/modular/complementos.css',
  './notification-sounds.js?v=20261215-dark',
  './notification-sounds.css?v=20261215-dark',
  './offline-maps.js?v=1',
  './community.js?v=pontos-20261226',
  './lib/geofire-common-6.0.0.min.js',
  './dados/municipios.json',
  './dados/pedagios-antt.json',
  './dados/bases-policiais-mg.json',
  './dados/bases-policiais-mt.json',
  './dados/bases-pmrv-mg-osm.json',
  './dados/postos-anp-mg.json',
  './dados/postos-anp-mt.json',
  './dados/estradas-terra-mt-intermat.json',
  './dados/estradas-terra-rs-daer.json',
  './dados/estradas-terra-pr-iat.json',
  './dados/estradas-terra-sc-sie.json',
  './dados/postos-anp-sp.json',
  './dados/postos-anp-pr.json',
  './dados/postos-anp-sul.json',
  './dados/postos-anp-ms.json',
  './dados/postos-anp-br-adicionais.json',
  './dados/bases-policiais-sp.json',
  './dados/bases-pmrv-sp-osm.json',
  './dados/bases-pmrv-sp-atlas.json',
  './dados/pedagios-sp.json',
  './restricoes-sp.js?v=20261215b',
  './selecao-rotas.js?v=6',
  './balancas.js?v=2',
  './dados/restricoes-caminhoes-sp.json',
  './dados/locais-descanso-sp.json',
  './dados/locais-descanso-pr.json',
  './dados/locais-descanso-sul.json',
  './dados/locais-apoio-ms.json',
  './dados/bases-apoio-sul-antt.json',
  './dados/oficinas-caminhoes-sul.json',
  './dados/postos-pesagem-sul-antt.json',
  './dados/bases-policiais-pr.json',
  './dados/bases-policiais-sul.json',
  './dados/radares-der-sp.json',
  './dados/radares-prf.json',
  './dados/areas-de-escape-antt.json',
  './politica-privacidade.html',
  './excluir-conta.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
const CATALOGOS = new Set(APP_SHELL.filter(path=>path.startsWith('./dados/'))
  .map(path=>new URL(path,self.location.href).href));

async function atualizarCatalogo(request) {
  const cache = await caches.open(CACHE_NAME).catch(()=>null);
  const anterior = async () => (await cache?.match(request)) || Response.error();
  const controle = new AbortController();
  // A tela de radares espera até 8 s. Reserve tempo para ler a cópia offline.
  const prazo = setTimeout(()=>controle.abort(), 5500);
  try {
    const resposta = await fetch(request, {cache:'no-cache', signal:controle.signal});
    if (resposta.status !== 200 || resposta.redirected) return anterior();
    const dados = await resposta.clone().json();
    const objeto = /\/(areas-de-escape-antt|estradas-terra-[^/]+|pre-perfis-locais|restricoes-caminhoes-sp)\.json$/.test(request.url);
    if (objeto ? !dados || typeof dados !== 'object' || Array.isArray(dados) : !Array.isArray(dados)) return anterior();
    await cache?.put(request,resposta.clone()).catch(()=>{});
    return resposta;
  } catch {
    return anterior();
  } finally {
    clearTimeout(prazo);
  }
}

const OFFLINE_VENDOR_URLS = [
  'https://unpkg.com/maplibre-gl@5.11.0/dist/maplibre-gl.css',
  'https://unpkg.com/maplibre-gl@5.11.0/dist/maplibre-gl.js',
  'https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore-compat.js'
];
const OFFLINE_VENDOR_HOSTS = new Set([
  'unpkg.com',
  'www.gstatic.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(CACHE_NAME);
    await shell.addAll(APP_SHELL.map(path=>new Request(new URL(path,self.location.href),{cache:'reload'})));

    const vendor = await caches.open(VENDOR_CACHE);
    await Promise.allSettled(OFFLINE_VENDOR_URLS.map(async url => {
      try {
        const response = await fetch(url, {mode: 'no-cors'});
        if (response.ok || response.type === 'opaque') {
          await vendor.put(url, response);
        }
      } catch {}
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key =>
          (key.startsWith('gps-caminhoneiro-shell-') && key !== CACHE_NAME) ||
          (key.startsWith('gps-caminhoneiro-vendor-') && key !== VENDOR_CACHE)
        )
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (OFFLINE_VENDOR_HOSTS.has(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(VENDOR_CACHE);
      const cached = await cache.match(request);
      if (cached && (url.pathname.startsWith('/maplibre-gl@5.11.0/') || url.pathname.startsWith('/pmtiles@4.3.0/'))) return cached;
      try {
        const response = await fetch(request);
        if (response.ok || response.type === 'opaque') {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return cached || Response.error();
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Apenas os catálogos públicos da aplicação. Nunca armazenar respostas privadas.
  if (CATALOGOS.has(url.href)) {
    event.respondWith(atualizarCatalogo(request));
    return;
  }

  if (url.pathname.endsWith('/js/modular/app-legado.js') || url.pathname.includes('/css/modular/') ||
      ['/selecao-rotas.js','/js/empresas.js','/js/portaria-rota.js','/js/pre-perfis.js'].some(path=>url.pathname.endsWith(path))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request,{cache:'no-cache'});
        if (response.ok) { await cache.put(request, response.clone()); return response; }
        return (await cache.match(request)) || response;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request))
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || './', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
  })());
});
