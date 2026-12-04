// Camada de dados: guarda tudo no próprio aparelho (IndexedDB).
// Nada aqui depende da tela, então o mesmo arquivo serve no PWA e,
// depois, dentro do app Android (Capacitor).
//
// Sincronização: cada registro guarda "updatedAt" (quando foi alterado) e
// cada exclusão deixa uma marca no store "deleted". Assim dá para juntar
// os dados de dois aparelhos sem perder nada (veja sync.js).

// Testes usam um banco à parte (os dados de verdade ficam intactos): pelo
// endereço (?db=teste-telas) ou por useDatabase('teste-...'). Só nomes que
// começam com "teste-" são aceitos.
const TEST_DB = /^teste-[\w-]+$/;
function initialDbName() {
  try {
    const q = new URLSearchParams(globalThis.location?.search || '').get('db');
    if (q && TEST_DB.test(q)) return `financas-${q}`;
  } catch { /* sem location (ex.: Node) */ }
  return 'financas';
}
let DB_NAME = initialDbName();
const DB_VERSION = 9;
export const dbName = () => DB_NAME;

export async function useDatabase(name) {
  if (!TEST_DB.test(name)) throw new Error('Banco de teste precisa começar com "teste-".');
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  DB_NAME = `financas-${name}`;
}

// Apaga o banco de teste em uso (nunca o banco de verdade).
export async function deleteTestDatabase() {
  if (DB_NAME === 'financas') throw new Error('Isso só apaga bancos de teste.');
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
    req.onblocked = resolve;
  });
}
export const STORES = ['transactions', 'categories', 'budgets', 'settings', 'accounts', 'cards', 'plans', 'goals', 'debts', 'profile'];
// Stores que vão para o Google Drive (os outros são só deste aparelho).
export const SYNC_STORES = ['transactions', 'categories', 'accounts', 'cards', 'plans', 'goals', 'debts', 'profile'];

const KEY_PATH = { plans: 'month', settings: 'key', budgets: 'categoryId', deleted: 'key' };
export const keyOf = (name, row) => row[KEY_PATH[name] || 'id'];
const isSynced = (name) => SYNC_STORES.includes(name);
// Configurações só deste aparelho: não vão no backup nem são trocadas por ele.
const deviceOnly = (key) => /^(sync|local)/.test(String(key));

let dbPromise = null;
let changeListener = null;

// Avisa o app quando dados sincronizáveis mudam (para sincronizar depois).
export function onChange(fn) { changeListener = fn; }
function changed(name) { if (isSynced(name) && changeListener) changeListener(name); }

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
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
      // uma conta padrão ao abrir o app (veja load em app.js).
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
      // Versão 6: marcas de exclusão { key: "store:id", store, id, deletedAt }.
      if (!db.objectStoreNames.contains('deleted')) {
        db.createObjectStore('deleted', { keyPath: 'key' });
      }
      // Versão 7: dívidas (chefões) { id, name, kind, installmentValue, installments, ... }.
      if (!db.objectStoreNames.contains('debts')) {
        db.createObjectStore('debts', { keyPath: 'id' });
      }
      // Versão 8: perfil do jogador { id: 'hero', hero, name }.
      if (!db.objectStoreNames.contains('profile')) {
        db.createObjectStore('profile', { keyPath: 'id' });
      }
      // Versão 9: fila de comprovantes deste aparelho { key, txId, action, blob, ... }:
      // arquivos esperando subir para o Drive (ou ir para a lixeira dele).
      if (!db.objectStoreNames.contains('receipts')) {
        db.createObjectStore('receipts', { keyPath: 'key' });
      }
      // Dados que já existiam antes da sincronização recebem updatedAt = 1:
      // assim valem mais que os padrões (updatedAt = 0) de um aparelho novo.
      if (event.oldVersion > 0 && event.oldVersion < 6) {
        for (const name of SYNC_STORES.filter((n) => n !== 'debts' && n !== 'profile')) {
          req.transaction.objectStore(name).openCursor().onsuccess = (e) => {
            const cursor = e.target.result;
            if (!cursor) return;
            if (cursor.value.updatedAt == null) cursor.update({ ...cursor.value, updatedAt: 1 });
            cursor.continue();
          };
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Se outra aba precisar atualizar o banco, libera a conexão.
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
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

function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

// touch: marca a hora da alteração. Use { touch: false } para dados
// padrão ou correções automáticas, que não devem "ganhar" na sincronização.
function stamp(name, row, touch) {
  if (!isSynced(name)) return row;
  if (touch) row.updatedAt = Date.now();
  else if (row.updatedAt == null) row.updatedAt = 0;
  return row;
}

function tombstone(name, key, at = Date.now()) {
  return { key: `${name}:${key}`, store: name, id: key, deletedAt: at };
}

export async function getAll(name) {
  return done((await store(name)).getAll());
}

export async function get(name, key) {
  return done((await store(name)).get(key));
}

export async function put(name, value, { touch = true } = {}) {
  stamp(name, value, touch);
  const result = await done((await store(name, 'readwrite')).put(value));
  if (touch) changed(name);
  return result;
}

export async function putMany(name, rows, { touch = true } = {}) {
  const db = await openDb();
  const tx = db.transaction(name, 'readwrite');
  const os = tx.objectStore(name);
  for (const row of rows) os.put(stamp(name, row, touch));
  await finished(tx);
  if (touch) changed(name);
}

export async function remove(name, key) {
  return removeMany(name, [key]);
}

export async function removeMany(name, keys) {
  const db = await openDb();
  const names = isSynced(name) ? [name, 'deleted'] : [name];
  const tx = db.transaction(names, 'readwrite');
  const os = tx.objectStore(name);
  for (const key of keys) {
    os.delete(key);
    if (isSynced(name)) tx.objectStore('deleted').put(tombstone(name, key));
  }
  await finished(tx);
  changed(name);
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

// Apaga tudo deste aparelho. Os dados sincronizáveis ganham marca de
// exclusão, para que a exclusão também chegue ao Drive e aos outros
// aparelhos. As configurações de sincronização (sync*) são mantidas.
export async function wipeAll() {
  const db = await openDb();
  const tx = db.transaction([...STORES, 'deleted'], 'readwrite');
  const now = Date.now();
  const pending = [];
  for (const name of STORES) {
    const os = tx.objectStore(name);
    if (isSynced(name)) {
      pending.push(done(os.getAllKeys()).then((keys) => {
        for (const key of keys) tx.objectStore('deleted').put(tombstone(name, key, now));
        os.clear();
      }));
    } else if (name === 'settings') {
      pending.push(done(os.getAll()).then((rows) => {
        for (const row of rows) if (!deviceOnly(row.key)) os.delete(row.key);
      }));
    } else os.clear();
  }
  await Promise.all(pending);
  await finished(tx);
  changed('transactions');
}

// ---- Backup -------------------------------------------------------------

export async function exportAll() {
  const data = { app: 'financas', version: 8, exportedAt: new Date().toISOString() };
  for (const name of STORES) {
    data[name] = await getAll(name);
    // Configurações da sincronização são só deste aparelho.
    if (name === 'settings') data[name] = data[name].filter((r) => !deviceOnly(r.key));
  }
  return data;
}

// Substitui os dados pelos do backup. O que havia antes e não está no
// backup recebe marca de exclusão (para sumir também no Drive).
export async function importAll(data) {
  if (!data || data.app !== 'financas') {
    throw new Error('Este arquivo não é um backup do app de finanças.');
  }
  const db = await openDb();
  const tx = db.transaction([...STORES, 'deleted'], 'readwrite');
  const now = Date.now();
  const pending = [];
  for (const name of STORES) {
    const os = tx.objectStore(name);
    const rows = data[name] || [];
    if (name === 'settings') {
      pending.push(done(os.getAll()).then((old) => {
        for (const row of old) if (!deviceOnly(row.key)) os.delete(row.key);
        for (const row of rows) if (!deviceOnly(row.key)) os.put(row);
      }));
      continue;
    }
    if (isSynced(name)) {
      const keep = new Set(rows.map((r) => keyOf(name, r)));
      pending.push(done(os.getAllKeys()).then((keys) => {
        for (const key of keys) if (!keep.has(key)) tx.objectStore('deleted').put(tombstone(name, key, now));
        os.clear();
        for (const row of rows) os.put({ ...row, updatedAt: now });
      }));
    } else {
      os.clear();
      for (const row of rows) os.put(row);
    }
  }
  await Promise.all(pending);
  await finished(tx);
  changed('transactions');
}

// Cópia de segurança antes de uma troca grande (importar backup, apagar
// tudo). Fica só neste aparelho e permite desfazer a última troca.
export async function saveUndoCopy(reason) {
  const data = await exportAll();
  await setSetting('localUndo', data);
  const info = { at: Date.now(), reason };
  await setSetting('localUndoInfo', info);
  return info;
}

export async function restoreUndoCopy() {
  const data = await getSetting('localUndo');
  if (!data) throw new Error('Não há nada para desfazer.');
  await importAll(data);
  await setSetting('localUndo', null);
  await setSetting('localUndoInfo', null);
}

// ---- Sincronização ------------------------------------------------------

// Foto dos dados sincronizáveis: { stores: { nome: [registros] }, deleted: [...] }
export async function snapshot() {
  const db = await openDb();
  const tx = db.transaction([...SYNC_STORES, 'deleted']);
  const stores = {};
  const reads = SYNC_STORES.map((name) => done(tx.objectStore(name).getAll()).then((rows) => { stores[name] = rows; }));
  const deleted = done(tx.objectStore('deleted').getAll());
  await Promise.all(reads);
  return { stores, deleted: await deleted };
}

// Troca os dados sincronizáveis pelos já juntados (sem marcar alteração).
export async function applySnapshot(snap) {
  const db = await openDb();
  const tx = db.transaction([...SYNC_STORES, 'deleted'], 'readwrite');
  for (const name of SYNC_STORES) {
    const os = tx.objectStore(name);
    os.clear();
    for (const row of snap.stores[name] || []) os.put(row);
  }
  const del = tx.objectStore('deleted');
  del.clear();
  for (const row of snap.deleted || []) del.put(row);
  await finished(tx);
}
