// Sincronização com o Google Drive do próprio usuário.
// Os dados ficam num arquivo da pasta escondida "appDataFolder": só este
// app enxerga, e o arquivo não aparece entre os arquivos do Drive.
import { SYNC_STORES, keyOf } from './db.js?v=82';
import { dedupeSnapshot } from './core.js?v=82';

const FILE_NAME = 'financas-sync.json';
// drive.file: só os arquivos que o próprio app criou (os comprovantes, numa
// pasta visível do Drive). O resto do Drive continua fora do alcance do app.
const FILES_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SCOPE = `https://www.googleapis.com/auth/drive.appdata ${FILES_SCOPE} openid email`;
const TOMBSTONE_DAYS = 365;

// ---- Juntar os dados (função pura) --------------------------------------

// Objetivo alterado nos dois aparelhos: fica a versão mais nova, mas os
// depósitos dos dois lados são somados (guardar R$ 50 no celular e R$ 70 no
// PC não pode perder nenhum). Depósito removido fica em `removedDeposits`
// para não voltar.
const depositKey = (d) => d.id || `${d.date}|${d.amount}`;
export function mergeGoal(newer, older) {
  const removed = new Set([...(newer.removedDeposits || []), ...(older.removedDeposits || [])]);
  const byKey = new Map();
  for (const d of [...(older.deposits || []), ...(newer.deposits || [])]) byKey.set(depositKey(d), d);
  const deposits = [...byKey.entries()]
    .filter(([key]) => !removed.has(key))
    .sort(([ka, a], [kb, b]) => String(a.date).localeCompare(String(b.date)) || ka.localeCompare(kb))
    .map(([, d]) => d);
  const out = { ...newer, deposits };
  if (removed.size) out.removedDeposits = [...removed].sort();
  return out;
}

// Junta a foto deste aparelho com a do Drive. Para cada registro, fica a
// versão alterada por último; empate = a do Drive. Uma exclusão vence se
// for mais nova que a última alteração do registro.
export function mergeSnapshots(local, remote, now = Date.now()) {
  remote = remote || { stores: {}, deleted: [] };
  const tombs = new Map();
  for (const t of [...(remote.deleted || []), ...(local.deleted || [])]) {
    const old = tombs.get(t.key);
    if (!old || t.deletedAt > old.deletedAt) tombs.set(t.key, t);
  }
  const limit = now - TOMBSTONE_DAYS * 86400000;
  const stores = {};
  for (const name of SYNC_STORES) {
    const map = new Map();
    for (const row of remote.stores?.[name] || []) map.set(keyOf(name, row), row);
    for (const row of local.stores?.[name] || []) {
      const key = keyOf(name, row);
      const other = map.get(key);
      const localWins = !other || (row.updatedAt || 0) > (other.updatedAt || 0);
      if (name === 'goals' && other) map.set(key, localWins ? mergeGoal(row, other) : mergeGoal(other, row));
      else if (localWins) map.set(key, row);
    }
    stores[name] = [...map.entries()]
      .filter(([key, row]) => {
        const t = tombs.get(`${name}:${key}`);
        return !t || t.deletedAt < (row.updatedAt || 0);
      })
      .map(([, row]) => row);
  }
  const deleted = [...tombs.values()].filter((t) => t.deletedAt >= limit);
  // Conta ou dívida cadastrada nos dois aparelhos vira uma só.
  const { snap: merged } = dedupeSnapshot({ stores, deleted }, now);
  return { merged, localChanged: differs(merged, local), remoteChanged: differs(merged, remote) };
}

// ---- Algo mudou? --------------------------------------------------------
// Antes, as três fotos inteiras viravam texto a cada sincronização (lento
// com anos de dados). Agora compara registro a registro: mesma hora de
// alteração = mesma versão (é a própria regra da junção). Só objetivos
// (que são juntados) e dados antigos sem hora (0 ou 1) são comparados pelo
// conteúdo.
const sortObj = (v) => (Array.isArray(v) ? v.map(sortObj) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortObj(v[k])])) : v);
const stableText = (row) => JSON.stringify(sortObj(row));

function sameRow(name, a, b) {
  if (a === b) return true;
  const ua = a.updatedAt || 0;
  if (ua !== (b.updatedAt || 0)) return false;
  if (ua > 1 && name !== 'goals') return true;
  return stableText(a) === stableText(b);
}

function differs(merged, snap) {
  for (const name of SYNC_STORES) {
    const rows = snap.stores?.[name] || [];
    const mine = merged.stores[name];
    if (rows.length !== mine.length) return true;
    const byKey = new Map(rows.map((r) => [keyOf(name, r), r]));
    for (const row of mine) {
      const other = byKey.get(keyOf(name, row));
      if (!other || !sameRow(name, row, other)) return true;
    }
  }
  const tombKeys = (list) => (list || []).map((t) => `${t.key}@${t.deletedAt}`).sort().join('\n');
  return tombKeys(merged.deleted) !== tombKeys(snap.deleted);
}

// ---- Login do Google (Google Identity Services) -------------------------

export class AuthError extends Error {}

let gisPromise = null;
function loadGis() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { gisPromise = null; reject(new Error('Sem conexão com o Google.')); };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

// Carrega o script do Google antes do toque (a janela abre mais rápido).
export function preload() { loadGis().catch(() => {}); }

// Pede um acesso ao Drive (vale cerca de 1 hora). Abre a janela do Google;
// precisa ser chamado a partir de um toque da pessoa.
export async function requestToken(clientId, { consent = false, hint = '' } = {}) {
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      // Já sabe a conta: a janela abre e fecha sozinha, sem escolher conta.
      ...(hint ? { login_hint: hint } : {}),
      callback: (resp) => {
        if (resp.error) return reject(new AuthError(resp.error_description || resp.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(resp, 'https://www.googleapis.com/auth/drive.appdata')) {
          return reject(new AuthError('É preciso permitir o acesso ao Google Drive para sincronizar.'));
        }
        // files: a pessoa deixou o app guardar os comprovantes (ela pode
        // desmarcar essa permissão na janela do Google).
        resolve({
          token: resp.access_token,
          expiresAt: Date.now() + (Number(resp.expires_in) - 60) * 1000,
          files: google.accounts.oauth2.hasGrantedAllScopes(resp, FILES_SCOPE),
        });
      },
      error_callback: (err) => reject(new AuthError(
        err.type === 'popup_closed' ? 'A janela do Google foi fechada.'
          : err.type === 'popup_failed_to_open' ? 'O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente de novo.'
            : 'Não foi possível entrar com o Google.',
      )),
    });
    client.requestAccessToken({ prompt: consent ? 'consent' : '' });
  });
}

export async function revokeToken(token) {
  try { await loadGis(); google.accounts.oauth2.revoke(token, () => {}); } catch { /* sem internet */ }
}

// ---- Google Drive -------------------------------------------------------

async function api(token, url, options = {}) {
  const res = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } });
  if (res.status === 401) throw new AuthError('O acesso ao Google expirou.');
  return res;
}

export async function userEmail(token) {
  const res = await api(token, 'https://www.googleapis.com/oauth2/v3/userinfo');
  return res.ok ? (await res.json()).email || '' : '';
}

export async function findFile(token) {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const res = await api(token, `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`);
  if (!res.ok) throw new Error(`Erro ao procurar o arquivo no Drive (${res.status}).`);
  return (await res.json()).files?.[0]?.id || null;
}

// Devolve a foto guardada no Drive, ou null se o arquivo não existir mais.
export async function download(token, fileId) {
  const res = await api(token, `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Erro ao baixar do Drive (${res.status}).`);
  const data = await res.json();
  if (data?.app !== 'financas' || !data.stores) throw new Error('O arquivo do Drive não é deste app.');
  return { stores: data.stores, deleted: data.deleted || [] };
}

// Cria ou atualiza o arquivo. Devolve o id do arquivo.
export async function upload(token, fileId, snap) {
  const body = JSON.stringify({ app: 'financas', version: 1, savedAt: new Date().toISOString(), ...snap });
  if (fileId) {
    const res = await api(token, `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
    });
    if (res.ok) return fileId;
    if (res.status !== 404) throw new Error(`Erro ao enviar para o Drive (${res.status}).`);
  }
  return createFile(token, FILE_NAME, body);
}

// Cria um arquivo novo na pasta escondida do app. Devolve o id.
async function createFile(token, name, body) {
  const boundary = `financas${Date.now()}`;
  const meta = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' });
  const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`
    + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const res = await api(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart,
  });
  if (!res.ok) throw new Error(`Erro ao criar o arquivo no Drive (${res.status}).`);
  return (await res.json()).id;
}

// ---- Cópias semanais ----------------------------------------------------
// O arquivo de sincronização guarda só a versão mais nova: se os dados se
// estragarem num aparelho, o estrago vai para o Drive também. Por isso, uma
// vez por semana, uma cópia completa (o mesmo formato de "Exportar backup")
// vai para um arquivo à parte, e ficam as COPY_KEEP mais novas.
export const COPY_PREFIX = 'financas-copia-';
export const COPY_KEEP = 4;
export const COPY_EVERY_DAYS = 7;
const DAY_MS = 86400000;

// Função pura: com a lista de cópias do Drive ({ id, createdTime }), diz se
// já é hora de outra (due), quais apagar (remove) e quando foi a mais nova.
// force: fazer uma cópia agora mesmo (botão "Guardar uma cópia agora").
export function copyPlan(copies, now = Date.now(), { force = false } = {}) {
  const sorted = [...copies].sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime)));
  const newestAt = sorted[0] ? Date.parse(sorted[0].createdTime) : 0;
  const due = force || now - newestAt >= COPY_EVERY_DAYS * DAY_MS;
  return { due, newestAt, remove: sorted.slice(due ? COPY_KEEP - 1 : COPY_KEEP) };
}

export async function listCopies(token) {
  const q = encodeURIComponent(`name contains '${COPY_PREFIX}' and trashed=false`);
  const res = await api(token, `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=50`);
  if (!res.ok) throw new Error(`Erro ao procurar as cópias no Drive (${res.status}).`);
  return (await res.json()).files || [];
}

// data: o mesmo objeto de "Exportar backup" (db.exportAll()).
export function createCopy(token, data) {
  return createFile(token, `${COPY_PREFIX}${String(data.exportedAt).slice(0, 10)}.json`, JSON.stringify(data));
}

export async function downloadCopy(token, fileId) {
  const res = await api(token, `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  if (!res.ok) throw new Error(`Erro ao baixar a cópia do Drive (${res.status}).`);
  const data = await res.json();
  if (data?.app !== 'financas' || !Array.isArray(data.transactions)) throw new Error('Esta cópia não é um backup deste app.');
  return data;
}

export async function deleteFile(token, fileId) {
  const res = await api(token, `https://www.googleapis.com/drive/v3/files/${fileId}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`Erro ao apagar do Drive (${res.status}).`);
}

// ---- Comprovantes (pasta visível do Drive) ------------------------------

const FOLDER = 'application/vnd.google-apps.folder';
const folderCache = new Map();
const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

// Acha (ou cria) a pasta `name` dentro de `parent`. Devolve o id.
async function ensureFolder(token, name, parent) {
  const key = `${parent}/${name}`;
  if (folderCache.has(key)) return folderCache.get(key);
  const query = encodeURIComponent(`name='${q(name)}' and '${q(parent)}' in parents and mimeType='${FOLDER}' and trashed=false`);
  const res = await api(token, `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id)&orderBy=createdTime&pageSize=1`);
  if (!res.ok) throw new Error(`Erro ao procurar a pasta no Drive (${res.status}).`);
  let id = (await res.json()).files?.[0]?.id;
  if (!id) {
    const made = await api(token, 'https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
    });
    if (!made.ok) throw new Error(`Erro ao criar a pasta no Drive (${made.status}).`);
    id = (await made.json()).id;
  }
  folderCache.set(key, id);
  return id;
}

// Pasta do mês (cria as que faltarem). folders: core.receiptFolders(data).
export async function receiptFolder(token, folders) {
  let parent = 'root';
  for (const name of folders) parent = await ensureFolder(token, name, parent);
  return parent;
}

// Envia o arquivo para a pasta. Devolve o id do arquivo.
export async function uploadReceipt(token, folderId, name, blob) {
  const boundary = `financas${Date.now()}`;
  const meta = JSON.stringify({ name, parents: [folderId] });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
    `--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`, blob, `\r\n--${boundary}--`,
  ]);
  const res = await api(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
  });
  if (!res.ok) throw new Error(`Erro ao enviar o comprovante (${res.status}).`);
  return (await res.json()).id;
}

// Leva o arquivo para outra pasta (o lançamento mudou de mês).
export async function moveFile(token, fileId, folderId) {
  const info = await api(token, `https://www.googleapis.com/drive/v3/files/${fileId}?fields=parents`);
  if (info.status === 404) return false;
  if (!info.ok) throw new Error(`Erro ao mover o comprovante (${info.status}).`);
  const from = ((await info.json()).parents || []).join(',');
  const res = await api(token, `https://www.googleapis.com/drive/v3/files/${fileId}?addParents=${folderId}&removeParents=${from}&fields=id`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  if (!res.ok && res.status !== 404) throw new Error(`Erro ao mover o comprovante (${res.status}).`);
  return res.ok;
}

// Manda para a lixeira do Drive (dá para recuperar por 30 dias).
export async function trashFile(token, fileId) {
  const res = await api(token, `https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok && res.status !== 404 && res.status !== 403) throw new Error(`Erro ao apagar o comprovante (${res.status}).`);
}
