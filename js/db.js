// Camada de dados: guarda tudo no próprio aparelho (IndexedDB).
// Nada aqui depende da tela, então o mesmo arquivo serve no PWA e,
// depois, dentro do app Android (Capacitor).

const DB_NAME = 'financas';
const DB_VERSION = 5;
export const STORES = ['transactions', 'categories', 'budgets', 'settings', 'accounts', 'cards', 'plans', 'goals'];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('transactions')) {
        const tx = db.createObjectStore('transactions', { keyPath: 'id' });
        tx.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('categories')) {
        db.createObjectStore('categories', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('budgets')) {
        // Um limite mensal por categoria: { categoryId, limit }
        db.createObjectStore('budgets', { keyPath: 'categoryId' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      // Versão 2: contas (Carteira, bancos...). Lançamentos antigos recebem
      // uma conta padrão ao abrir o app (veja ensureDefaults em app.js).
      if (!db.objectStoreNames.contains('accounts')) {
        db.createObjectStore('accounts', { keyPath: 'id' });
      }
      // Versão 3: cartões de crédito.
      if (!db.objectStoreNames.contains('cards')) {
        db.createObjectStore('cards', { keyPath: 'id' });
      }
      // Versão 4: planejamento por mês { month, income, savingsPct, limits, cardMode }.
      // Os limites antigos (store "budgets") viram o planejamento do mês atual.
      if (!db.objectStoreNames.contains('plans')) {
        db.createObjectStore('plans', { keyPath: 'month' });
      }
      // Versão 5: objetivos { id, name, icon, color, target, deadline, deposits: [{ id, date, amount }] }.
      if (!db.objectStoreNames.contains('goals')) {
        db.createObjectStore('goals', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export async function getAll(name) {
  return done((await store(name)).getAll());
}

export async function get(name, key) {
  return done((await store(name)).get(key));
}

export async function put(name, value) {
  return done((await store(name, 'readwrite')).put(value));
}

export async function remove(name, key) {
  return done((await store(name, 'readwrite')).delete(key));
}

export async function clear(name) {
  return done((await store(name, 'readwrite')).clear());
}

export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  return put('settings', { key, value });
}

// ---- Backup -------------------------------------------------------------

export async function putMany(name, rows) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(name, 'readwrite');
    const os = tx.objectStore(name);
    for (const row of rows) os.put(row);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function removeMany(name, keys) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(name, 'readwrite');
    const os = tx.objectStore(name);
    for (const key of keys) os.delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function exportAll() {
  const data = { app: 'financas', version: 5, exportedAt: new Date().toISOString() };
  for (const name of STORES) data[name] = await getAll(name);
  return data;
}

export async function importAll(data) {
  if (!data || data.app !== 'financas') {
    throw new Error('Este arquivo não é um backup do app de finanças.');
  }
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const name of STORES) {
      const os = tx.objectStore(name);
      os.clear();
      for (const row of data[name] || []) os.put(row);
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
