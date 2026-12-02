// Sincronização com o Google Drive (telas e controle).
import * as db from './db.js?v=76';
import * as core from './core.js?v=76';
import * as sync from './sync.js?v=76';
import { GOOGLE_CLIENT_ID } from './config.js?v=76';
import { load } from './data.js?v=76';
import { $, closeSheet, esc, formatDateTime, openSheet, render, state, toast } from './ui.js?v=76';

export const TOKEN_KEY = 'financas-google-token';
export let syncRunning = false;
export let syncAgain = false;
export let syncTimer = null;
export let changeCount = 0;
// Alterações deste aparelho que ainda não chegaram ao Drive (sobrevive a
// fechar o app: no dia seguinte o app ainda sabe que falta enviar).
export const PENDING_KEY = 'financas-sync-pending';
export const hasPending = () => Boolean(localStorage.getItem(PENDING_KEY));
function markPending() { if (!hasPending()) localStorage.setItem(PENDING_KEY, String(Date.now())); }
function clearPending() { localStorage.removeItem(PENDING_KEY); }

export function storedToken() {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || 'null');
    return t && t.expiresAt > Date.now() ? t.token : null;
  } catch { return null; }
}
export function saveToken(t) { localStorage.setItem(TOKEN_KEY, JSON.stringify(t)); }
export function forgetToken() { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); }

export function syncSubtitle() {
  const s = state.sync;
  if (!GOOGLE_CLIENT_ID) return 'Ainda não configurada';
  if (!s.enabled) return 'Desligada · toque para conectar';
  if (s.status === 'syncing') return 'Sincronizando…';
  if (s.status === 'error') return `Erro: ${esc(s.error)}`;
  return `${esc(s.email || 'Conectado')} · ${formatDateTime(s.lastAt)}`;
}
// Faixa na tela inicial quando é preciso um toque para sincronizar.
export const SNOOZE_KEY = 'financas-backup-snooze';
export const STALE_SYNC_DAYS = 7;
export const STALE_BACKUP_DAYS = 30;

export function syncBanner() {
  const s = state.sync;
  if (!s.enabled) return backupBanner();
  const days = core.daysSince(s.lastAt);
  const stale = days >= STALE_SYNC_DAYS && days !== Infinity;
  if (s.status === 'needs-auth' && hasPending()) {
    return '<button class="sync-banner warn" data-action="sync-now">☁️ Há alterações ainda não enviadas ao Google Drive · toque para enviar</button>';
  }
  if (s.status === 'needs-auth') {
    return `<button class="sync-banner${stale ? ' warn' : ''}" data-action="sync-now">☁️ ${stale
      ? `Sem sincronizar há ${days} dias · toque para sincronizar` : 'Toque para sincronizar com o Google Drive'}</button>`;
  }
  if (s.status === 'error') return `<button class="sync-banner error" data-action="sync-now">⚠️ Não sincronizou: ${esc(s.error)} · tentar de novo</button>`;
  if (s.status === 'syncing') return '<div class="sync-banner muted">☁️ Sincronizando…</div>';
  if (stale) return `<button class="sync-banner warn" data-action="sync-now">☁️ Sem sincronizar há ${days} dias · sincronizar agora</button>`;
  return '';
}
// Sem Google Drive: lembra de guardar uma cópia (dá para adiar 14 dias).
export function backupBanner() {
  if (state.transactions.length < 10) return '';
  if (core.daysSince(state.backupAt) < STALE_BACKUP_DAYS) return '';
  if (Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now()) return '';
  const when = state.backupAt ? `Último backup há ${core.daysSince(state.backupAt)} dias.` : 'Você ainda não tem nenhuma cópia.';
  return `<div class="sync-banner warn backup-banner">
    <button class="x" data-action="backup-snooze" aria-label="Lembrar daqui a 14 dias">✕</button>
    Guarde uma cópia dos seus dados. ${when}
    <span class="backup-actions"><button class="chip" data-action="sync">☁️ Ligar o Drive</button>
      <button class="chip" data-action="export">💾 Exportar</button></span></div>`;
}
// Pede ao navegador para não apagar os dados sozinho (falta de espaço,
// site pouco usado). Em app instalado, normalmente é aceito na hora.
export async function protectStorage() {
  if (!navigator.storage?.persist) { state.persisted = null; return; }
  try {
    state.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { state.persisted = null; }
}

export function setSyncStatus(status, error = '') {
  state.sync.status = status;
  state.sync.error = error;
  // Só redesenha telas que mostram o estado (sem atrapalhar formulários abertos).
  if ((state.view === 'home' || state.view === 'settings') && $('#sheet').hidden) render();
  const info = $('#sync-info');
  if (info) info.textContent = syncSubtitle().replace(/&amp;/g, '&');
}

export async function getToken(interactive, consent = false) {
  const saved = storedToken();
  if (saved) return saved;
  if (!interactive) return null;
  lastPromptAt = Date.now();
  const t = await sync.requestToken(GOOGLE_CLIENT_ID, { consent, hint: state.sync.email });
  saveToken(t);
  return t.token;
}
// Junta os dados deste aparelho com os do Drive.
// interactive = veio de um toque (pode abrir a janela do Google).
export async function runSync({ interactive = false } = {}) {
  if (!state.sync.enabled || !GOOGLE_CLIENT_ID) return;
  if (!navigator.onLine) { if (interactive) toast('Sem internet. Sincroniza quando a conexão voltar.'); return; }
  if (syncRunning) { syncAgain = true; return; }
  syncRunning = true;
  clearTimeout(syncTimer);
  try {
    const token = await getToken(interactive);
    if (!token) { setSyncStatus('needs-auth'); return; }
    setSyncStatus('syncing');
    const before = changeCount;
    const local = await db.snapshot();
    let fileId = state.sync.fileId || await sync.findFile(token);
    let remote = fileId ? await sync.download(token, fileId) : null;
    if (fileId && !remote) {
      // O arquivo sumiu do Drive (foi apagado): procura outro ou cria de novo.
      fileId = await sync.findFile(token);
      remote = fileId ? await sync.download(token, fileId) : null;
    }
    const { merged, localChanged, remoteChanged } = sync.mergeSnapshots(local, remote);
    if (changeCount !== before) { syncAgain = true; return; } // mexeram nos dados: tenta de novo
    if (localChanged) await db.applySnapshot(merged);
    if (remoteChanged || !fileId) fileId = await sync.upload(token, fileId, merged);
    state.sync.fileId = fileId;
    state.sync.lastAt = Date.now();
    if (changeCount === before) clearPending();
    await db.setSetting('syncFileId', fileId);
    await db.setSetting('syncLastAt', state.sync.lastAt);
    if (localChanged) {
      await load();
      if ($('#sheet').hidden) render();
      toast('Dados atualizados do Google Drive');
    }
    setSyncStatus('ok');
    if (interactive && !localChanged) toast('Sincronizado');
  } catch (err) {
    if (err instanceof sync.AuthError) {
      forgetToken();
      setSyncStatus('needs-auth');
      if (interactive) toast(err.message);
    } else {
      console.warn('Sync:', err);
      setSyncStatus('error', navigator.onLine ? (err.message || 'erro desconhecido') : 'sem internet');
    }
  } finally {
    syncRunning = false;
    if (syncAgain) { syncAgain = false; scheduleSync(1500); }
  }
}

export function scheduleSync(delay = 3000) {
  if (!state.sync.enabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => runSync(), delay);
}

// Com o app aberto, confere o Drive a cada 5 minutos para trazer o que foi
// alterado no outro aparelho (as alterações deste já sobem logo depois de
// salvas). Só com a tela visível e internet; não abre a janela do Google:
// se o acesso venceu, aparece o aviso de sempre na tela inicial.
export const AUTO_SYNC_MS = 5 * 60 * 1000;
let lastAutoSync = Date.now();

export function autoSyncTick(now = Date.now()) {
  if (!state.sync.enabled || document.visibilityState !== 'visible' || !navigator.onLine) return false;
  if (now - Math.max(lastAutoSync, state.sync.lastAt || 0) < AUTO_SYNC_MS) return false;
  lastAutoSync = now;
  runSync();
  return true;
}

// O acesso do Google vale cerca de 1 hora e só pode ser renovado a partir
// de um toque (o navegador bloqueia a janela do Google sem toque). Por isso,
// se há algo para enviar e o acesso venceu, o próprio toque que salvou (ou o
// próximo toque no app) renova o acesso e envia. Se a pessoa fechar a janela
// do Google, espera 10 minutos antes de abrir de novo.
export const PROMPT_COOLDOWN_MS = 10 * 60 * 1000;
let lastPromptAt = 0;

export function canRenewNow(now = Date.now()) {
  return state.sync.enabled && Boolean(GOOGLE_CLIENT_ID) && navigator.onLine
    && !storedToken() && hasPending()
    && Boolean(navigator.userActivation?.isActive)
    && now - lastPromptAt >= PROMPT_COOLDOWN_MS;
}

function onLocalChange() {
  changeCount += 1;
  markPending();
  if (canRenewNow() && !syncRunning) { clearTimeout(syncTimer); runSync({ interactive: true }); return; }
  scheduleSync();
}

export function setupSync() {
  setInterval(autoSyncTick, 30 * 1000);
  db.onChange(onLocalChange);
  // Alterações pendentes de outro dia/sessão: o primeiro toque no app envia.
  document.addEventListener('pointerup', () => {
    if (state.sync.status === 'needs-auth' && !syncRunning && canRenewNow()) runSync({ interactive: true });
  }, true);
  window.addEventListener('online', () => scheduleSync(500));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - state.sync.lastAt > 60000) scheduleSync(500);
  });
  if (state.sync.enabled) { sync.preload(); runSync(); }
}

export async function connectSync() {
  try {
    const t = await sync.requestToken(GOOGLE_CLIENT_ID, { consent: true });
    saveToken(t);
    const email = await sync.userEmail(t.token);
    state.sync.enabled = true;
    state.sync.email = email;
    state.sync.fileId = null;
    await db.setSetting('syncEnabled', true);
    await db.setSetting('syncEmail', email);
    closeSheet();
    await runSync({ interactive: true });
  } catch (err) {
    const box = $('#sync-errors');
    if (box) box.textContent = err.message || 'Não foi possível conectar.';
  }
}

export async function disconnectSync({ deleteRemote = false } = {}) {
  const token = storedToken();
  if (deleteRemote) {
    try {
      const t = token || await getToken(true);
      const id = state.sync.fileId || await sync.findFile(t);
      if (id) await sync.deleteFile(t, id);
    } catch (err) {
      alert(`Não foi possível apagar do Drive: ${err.message}`);
      return;
    }
  }
  // Cancelar a autorização no Google desconectaria todos os aparelhos:
  // só faz isso quando a cópia do Drive também é apagada.
  if (token && deleteRemote) sync.revokeToken(token);
  forgetToken();
  Object.assign(state.sync, { enabled: false, email: '', fileId: null, lastAt: 0, status: 'off', error: '' });
  for (const key of ['syncEnabled', 'syncEmail', 'syncFileId', 'syncLastAt']) await db.setSetting(key, null);
  closeSheet(); render();
  toast(deleteRemote ? 'Cópia do Drive apagada e sincronização desligada' : 'Sincronização desligada');
}

export function openSyncSheet() {
  const s = state.sync;
  if (GOOGLE_CLIENT_ID) sync.preload();
  if (!GOOGLE_CLIENT_ID) {
    openSheet('Sincronizar com o Google Drive', `
      <p>A sincronização ainda não foi configurada neste app.</p>
      <p class="muted small">Falta o código do Google (ID do cliente OAuth) no arquivo <code>js/config.js</code>.</p>
      <button class="btn secondary" type="button" data-close>Fechar</button>`);
    return;
  }
  if (!s.enabled) {
    openSheet('Sincronizar com o Google Drive', `<div id="sync-sheet">
      <p>Entre com sua conta Google para ver os mesmos dados no celular e no computador.</p>
      <ul class="small muted sync-list">
        <li>Os dados ficam numa pasta escondida do <strong>seu</strong> Google Drive, que só este app enxerga.</li>
        <li>Os dados deste aparelho e os que já estiverem no Drive são <strong>juntados</strong>; nada é apagado.</li>
        <li>Se o mesmo item for alterado em dois aparelhos, fica a alteração mais recente.</li>
        <li>O app continua funcionando sem internet e sincroniza quando a conexão voltar.</li>
      </ul>
      <div class="errors" id="sync-errors"></div>
      <button class="btn" type="button" id="sync-connect">Entrar com o Google</button>
      <button class="btn secondary" type="button" data-close>Agora não</button></div>`);
    $('#sync-connect').addEventListener('click', connectSync);
    return;
  }
  openSheet('Sincronizar com o Google Drive', `<div id="sync-sheet">
    <div class="invoice-total sync-box">
      <div><small>Conta</small><strong>${esc(s.email || '—')}</strong></div>
      <div><small>Última sincronização</small><strong>${formatDateTime(s.lastAt)}</strong></div>
    </div>
    <p class="small muted" id="sync-info">${syncSubtitle()}</p>
    <p class="small muted">O app sincroniza sozinho ao abrir, logo depois de cada alteração e, com o app aberto, a cada 5 minutos (para trazer o que mudou no outro aparelho). Por segurança, o acesso do Google vale cerca de 1 hora e só pode ser renovado com um toque: quando ele vence e há alterações para enviar, o próprio toque que salvou (ou o próximo toque no app) abre rapidamente a janela do Google e envia.</p>
    <button class="btn" type="button" id="sync-now">Sincronizar agora</button>
    <button class="btn secondary" type="button" id="sync-off">Desligar neste aparelho</button>
    <button class="btn danger" type="button" id="sync-delete">Apagar a cópia do Google Drive</button>
    <p class="muted small">Desligar não apaga nada: os dados continuam neste aparelho e no Drive.</p>
    <button class="btn secondary" type="button" data-close>Fechar</button></div>`);
  $('#sync-now').addEventListener('click', () => runSync({ interactive: true }));
  $('#sync-off').addEventListener('click', () => {
    if (confirm('Desligar a sincronização neste aparelho? Os dados continuam aqui e no Google Drive.')) disconnectSync();
  });
  $('#sync-delete').addEventListener('click', () => {
    if (confirm('Apagar a cópia dos seus dados que está no Google Drive e desligar a sincronização? Os dados deste aparelho continuam aqui. Outros aparelhos conectados vão enviar a cópia deles de novo na próxima sincronização.')) disconnectSync({ deleteRemote: true });
  });
}
