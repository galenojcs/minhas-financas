// Service worker: guarda os arquivos do app para funcionar sem internet.
// Ao mudar qualquer arquivo do app, aumente a versão abaixo para o
// celular baixar a nova versão.
const VERSION = 'v23';
const CACHE = `financas-${VERSION}`;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css?v=23',
  './js/app.js?v=23',
  './js/theme.js?v=23',
  './js/ui.js?v=23',
  './js/views.js?v=23',
  './js/forms.js?v=23',
  './js/goals-ui.js?v=23',
  './js/arena.js?v=23',
  './js/files.js?v=23',
  './js/sync-ui.js?v=23',
  './js/core.js?v=23',
  './js/db.js?v=23',
  './js/charts.js?v=23',
  './js/statement.js?v=23',
  './js/sync.js?v=23',
  './js/config.js?v=23',
  './js/bosses-art.js?v=23',
  './js/hero.js?v=23',
  './js/hero-art.js?v=23',
  './img/chefoes/caveira.webp',
  './img/chefoes/dragao.webp',
  './img/chefoes/fantasma.webp',
  './img/chefoes/goblin.webp',
  './img/chefoes/golem.webp',
  './img/chefoes/hidra.webp',
  './img/chefoes/polvo.webp',
  './img/chefoes/slime.webp',
  './img/herois/arqueira.webp',
  './img/herois/guerreiro.webp',
  './img/herois/ladino.webp',
  './img/herois/maga.webp',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Primeiro tenta a rede (para pegar atualizações); sem internet, usa o cache.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // cache: 'no-cache' confere com o servidor se há versão nova (evita misturar
  // arquivos novos e antigos guardados pelo navegador depois de uma atualização).
  event.respondWith(
    (req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache' }) : fetch(req, { cache: 'no-cache' }))
      .then((res) => {
        // Só guarda respostas boas: uma página de erro do servidor não pode
        // virar a tela do app sem internet.
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
  );
});

// ---- Lembretes com o app fechado ----------------------------------------
// No Chrome do Android, com o app instalado, o navegador acorda este
// arquivo mais ou menos uma vez por dia ("periodicsync"). O app deixa salva
// a lista de contas pendentes (reminderQueue); aqui só lemos e avisamos.

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('financas');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readSetting(db, key) {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains('settings')) return resolve(null);
    const req = db.transaction('settings').objectStore('settings').get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => resolve(null);
  });
}

function writeSetting(db, key, value) {
  return new Promise((resolve) => {
    const tx = db.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ key, value });
    tx.oncomplete = resolve;
    tx.onerror = resolve;
  });
}

function isoDate(d) {
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function checkReminders() {
  const db = await openDb();
  try {
    const cfg = await readSetting(db, 'reminders');
    if (!cfg || !cfg.notify) return;
    const now = new Date();
    const today = isoDate(now);
    if ((await readSetting(db, 'lastNotified')) === today) return;
    const until = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (cfg.days || 0)));
    const due = ((await readSetting(db, 'reminderQueue')) || []).filter((i) => i.date <= until);
    if (!due.length) return;
    const late = due.filter((i) => i.date < today).length;
    const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    // "Esconder valores": a notificação aparece na tela bloqueada.
    const lines = due.slice(0, 3).map((i) => (cfg.hideAmounts ? i.title : `${i.title} · ${money(i.amount)}`));
    if (due.length > 3) lines.push(`e mais ${due.length - 3}`);
    await self.registration.showNotification(late ? `${late} conta(s) vencida(s)` : 'Contas a vencer', {
      body: lines.join(String.fromCharCode(10)),
      icon: 'icons/icon-192.png',
      tag: 'lembretes',
    });
    await writeSetting(db, 'lastNotified', today);
  } finally {
    // Fecha a conexão para não travar uma atualização do banco pelo app.
    db.close();
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'lembretes') event.waitUntil(checkReminders().catch(() => {}));
});

// Tocar na notificação abre o app (ou traz para a frente se já estiver aberto).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c);
      return open ? open.focus() : self.clients.openWindow('./');
    }),
  );
});
