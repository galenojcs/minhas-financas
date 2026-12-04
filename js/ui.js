// Estado do app e peças de interface usadas por todas as telas
// (painel inferior, aviso rápido, formatação).
import * as core from './core.js?v=84';

export const $ = (sel) => document.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const state = {
  view: 'home',
  homeHidden: new Set(['incomeCats', 'economy']), // quadros do Início que a pessoa escondeu
  month: core.monthKey(core.todayISO()),
  filter: 'all',
  filterCard: '', // com o filtro "Cartões": '' = todos os cartões, senão o id
  query: '',
  listFilter: { source: '', category: '', status: '', tag: '' },
  listMode: 'list',
  calDay: null,
  reportTab: 'categories',
  homeCardTab: 'open', // Início → Cartões: 'open' (faturas abertas) ou 'closed'
  reportType: 'expense',
  reportPeriod: 6,
  transactions: [],
  categories: [],
  plans: new Map(),
  accounts: [],
  cards: [],
  goals: [],
  debts: [],
  profile: null,
  reminders: { days: 3, notify: false },
  persisted: null, // o navegador prometeu não apagar os dados sozinho?
  backupAt: 0, // último backup exportado neste aparelho
  undo: null, // cópia para desfazer a última importação de backup ou "apagar tudo"
  // Sincronização com o Google Drive (configuração só deste aparelho).
  sync: { enabled: false, email: '', lastAt: 0, fileId: null, copyAt: 0, status: 'off', error: '' },
};
export const planFor = (month) => state.plans.get(month) || null;

export const cardById = (id) => state.cards.find((c) => c.id === id)
  || { id, name: 'Cartão removido', icon: '💳', color: '#8a8f98', closingDay: 1, dueDay: 10, limit: 0 };

export const catById = (id) => state.categories.find((c) => c.id === id)
  || { name: 'Sem categoria', icon: '❔', color: '#8a8f98' };
export const accById = (id) => state.accounts.find((a) => a.id === id)
  || { name: 'Conta removida', icon: '❔', color: '#8a8f98' };
export const monthTx = () => core.byMonth(state.transactions, state.month);

// ---- Renderização -------------------------------------------------------

// Redesenhar a tela: views.js registra quem desenha (setRenderer). Os outros
// módulos chamam render() daqui, sem importar views.js (que importa todos
// eles: isso criava dependências circulares).
let renderer = null;
export function setRenderer(fn) { renderer = fn; }
export function render() { renderer?.(); }

export const EMOJIS = {
  category: ['🛒', '🍔', '🍕', '☕', '🍺', '🏠', '💡', '💧', '📶', '📱',
    '🚗', '⛽', '🚌', '✈️', '🏥', '💊', '🏋️', '💇', '👕', '👟',
    '🎓', '📚', '🎮', '🎬', '🎵', '🐶', '👶', '🎁', '❤️', '🧾',
    '💳', '🏦', '💰', '💼', '📈', '🪙', '🛠️', '🧹', '🌱', '🏷️'],
  account: ['🏦', '💰', '💵', '🪙', '👛', '🐷', '💳', '📈', '📊', '💎',
    '🏛️', '🏠', '💼', '🟣', '🟠', '🔵', '🟢', '🔴', '🟡', '⚫'],
  card: ['💳', '🟣', '🟠', '🔵', '🟢', '🔴', '🟡', '⚫', '⚪', '🏦',
    '🛒', '✈️', '⛽', '💎', '⭐', '🔥'],
  goal: ['🏆', '✈️', '🏖️', '🏠', '🚗', '🏍️', '💍', '🎓', '👶', '🐶',
    '💻', '📱', '🎮', '🎸', '🛡️', '🚑', '💰', '🐷', '🎁', '🌎'],
};

// Grade de emojis que preenche o campo #inputId ao tocar.
export function emojiPicker(inputId, list, current = '') {
  return `<div class="emoji-grid" role="group" aria-label="Escolher emoji">${list.map((em) =>
    `<button type="button" data-emoji="${em}" data-emoji-for="${inputId}" aria-label="Usar ${em}"
      aria-pressed="${em === current}"${em === current ? ' class="on"' : ''}>${em}</button>`).join('')}</div>`;
}

document.addEventListener('click', (e) => {
  const em = e.target.closest('[data-emoji-for]');
  if (!em) return;
  const input = document.getElementById(em.dataset.emojiFor);
  if (!input) return;
  input.value = em.dataset.emoji;
  em.parentElement.querySelectorAll('[data-emoji]').forEach((b) => {
    b.classList.toggle('on', b === em);
    b.setAttribute('aria-pressed', String(b === em));
  });
});

export function emptyState(emoji, text) {
  return `<div class="empty"><span class="emoji">${emoji}</span>${text}</div>`;
}

// Com o painel aberto, o resto da tela fica "inerte": a tecla Tab e o leitor
// de tela não passam mais pelo que está atrás dele.
const BEHIND_SHEET = ['.topbar', '#view', '#add-btn', '.tabbar'];
const setBehindInert = (on) => BEHIND_SHEET.forEach((sel) => { const el = document.querySelector(sel); if (el) el.inert = on; });

export let lastFocus = null;
export function openSheet(title, html) {
  const wasClosed = $('#sheet').hidden;
  if (wasClosed) lastFocus = document.activeElement;
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheet-backdrop').hidden = false;
  $('#sheet').scrollTop = 0;
  document.body.style.overflow = 'hidden';
  setBehindInert(true);
  // O foco entra no painel (pelo título); formulários podem levá-lo depois ao primeiro campo.
  const heading = $('#sheet-title');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
export function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheet-backdrop').hidden = true;
  document.body.style.overflow = '';
  setBehindInert(false);
  lastFocus?.focus?.();
}

// Põe o cursor num campo do painel um instante depois de abrir (a animação
// precisa começar). Se o painel já fechou, não faz nada (antes dava erro).
export function focusSoon(selector) {
  setTimeout(() => {
    const el = document.querySelector(selector);
    if (el && !$('#sheet').hidden && $('#sheet').contains(el)) el.focus();
  }, 60);
}

export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, msg.length > 60 ? 6000 : 2400);
}

// Um formatador só (toLocaleString com opções cria um novo a cada chamada:
// a busca chamava isto para cada lançamento e ficava lenta).
const inputNumber = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function centsToInput(cents) {
  return inputNumber.format(cents / 100);
}

export const accountOptions = (selected) => state.accounts.map((a) =>
  `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(a.icon)} ${esc(a.name)}</option>`).join('');

export const PAID_LABEL = { expense: 'Já foi pago', income: 'Já foi recebido', transfer: 'Já foi feita', yield: 'Já aconteceu' };

// ---- Formulário de lançamento ------------------------------------------

// ---- Arquivos (compartilhar ou baixar) ----------------------------------

// No celular, abre o menu de compartilhar (salvar no Drive, enviar etc.);
// no computador, baixa o arquivo. Devolve false se a pessoa cancelou.
export async function shareFile(blob, name, title) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return true; }
    catch (err) { if (err.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

// ---- Backup -------------------------------------------------------------

// ---- Olho: mostrar ou esconder os valores --------------------------------
// Guardado só neste aparelho: quem fechou o olho abre o app já com os valores escondidos.
export const HIDE_VALUES_KEY = 'financas-hide-values';
const EYE_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_CLOSED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

export function initHideValues() {
  let on = false;
  try { on = localStorage.getItem(HIDE_VALUES_KEY) === '1'; } catch { /* sem localStorage: começa aberto */ }
  core.setValuesHidden(on);
  paintEye();
}

export function toggleHideValues() {
  const on = !core.valuesAreHidden();
  core.setValuesHidden(on);
  try {
    if (on) localStorage.setItem(HIDE_VALUES_KEY, '1');
    else localStorage.removeItem(HIDE_VALUES_KEY);
  } catch { /* só não lembra na próxima vez */ }
  paintEye();
  render();
}

function paintEye() {
  const b = document.getElementById('toggle-values');
  if (!b) return;
  const on = core.valuesAreHidden();
  b.innerHTML = on ? EYE_CLOSED : EYE_OPEN;
  b.setAttribute('aria-pressed', String(on));
  const label = on ? 'Mostrar os valores' : 'Esconder os valores';
  b.setAttribute('aria-label', label);
  b.title = label;
  document.body.classList.toggle('values-hidden', on);
}

export const THEME_KEY = 'financas-theme';
export const currentTheme = () => {
  const t = localStorage.getItem(THEME_KEY);
  return t === 'light' || t === 'dark' ? t : 'auto';
};

export function setTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') {
    localStorage.setItem(THEME_KEY, theme);
    root.dataset.theme = theme;
  } else {
    localStorage.removeItem(THEME_KEY);
    delete root.dataset.theme;
  }
  // Cor da barra do navegador/celular.
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#14213d' : '#1f3a8a'));
}

// ---- Sincronização com o Google Drive -----------------------------------

export function formatDateTime(ms) {
  if (!ms) return 'nunca';
  const d = new Date(ms);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `hoje às ${time}` : `${d.toLocaleDateString('pt-BR')} às ${time}`;
}
