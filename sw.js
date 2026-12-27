/* App de Finanças — service worker com auto-update seguro.
   Regra anti-versão-presa: HTML/navegação é network-first (sempre busca a
   versão nova; cache só entra se estiver offline). Estáticos (ícones,
   manifest) são cache-first. Ao ativar versão nova, caches antigos somem
   e a página recarrega uma vez (ver registro no index.html). */
const CACHE = "financas-v28-20261227";
const ESTATICOS = [
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(ESTATICOS.map((u) => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const ehPagina = req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");
  if (ehPagina) {
    // Network-first: versão nova sempre que houver rede; offline cai no cache.
    e.respondWith(
      fetch(req)
        .then((resp) => {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put("./index.html", copia));
          return resp;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Estáticos: cache-first, atualizando em segundo plano.
  e.respondWith(
    caches.match(req).then((emCache) => {
      const rede = fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE).then((c) => c.put(req, copia));
          }
          return resp;
        })
        .catch(() => emCache);
      return emCache || rede;
    })
  );
});
