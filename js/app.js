// Ponto de entrada: carrega os dados, liga os eventos e começa.
// (Importar este arquivo inicia o app: nenhum outro módulo deve importá-lo.)
import * as db from './db.js?v=88';
import * as core from './core.js?v=88';
import { openBossSheet, openDebtForm, openHeroSheet, saveProfile } from './arena.js?v=88';
import { exportBackup, importBackup, openHomeSettings, importStatementFile, openExportCSV, openReminders, setupBackgroundReminders } from './files.js?v=88';
import { copyPreviousPlan, openAccountForm, openCardForm, openCardSheet, openCategoryForm, deleteCategory, openInvestmentSheet, openPlanWizard, openTransactionForm, togglePaid } from './forms.js?v=88';
import { openGoalForm, openGoalSheet } from './goals-ui.js?v=88';
import { openSyncSheet, protectStorage, runSync, setupSync, SNOOZE_KEY } from './sync-ui.js?v=88';
import { load } from './data.js?v=88';
import { $, closeSheet, emptyState, initHideValues, render, setTheme, state, toast, toggleHideValues } from './ui.js?v=88';
import { listResultsHtml, openListFilters, showMoreResults } from './views.js?v=88';

const SEARCH_PAUSE_MS = 200;

// Abre uma tela principal e volta para o topo.
function goTo(view) {
  state.view = view;
  render();
  window.scrollTo(0, 0);
}

// ---- Ações com confirmação ----------------------------------------------

async function deletePlan() {
  if (!confirm(`Excluir o planejamento de ${core.monthLabel(state.month).toLowerCase()}?`)) return;
  await db.remove('plans', state.month);
  state.plans.delete(state.month);
  render(); toast('Planejamento excluído');
}

async function resetAll() {
  if (!confirm(`Apagar TODOS os lançamentos, contas, cartões, categorias, planejamentos e objetivos deste aparelho?${state.sync.enabled ? ' Com a sincronização ligada, eles também serão apagados do Google Drive e dos outros aparelhos.' : ''} Uma cópia fica guardada neste aparelho para você poder desfazer.`)) return;
  await db.saveUndoCopy('apagar todos os dados');
  await db.wipeAll();
  await load({ touchDefaults: true }); render(); toast('Dados apagados · dá para desfazer em Ajustes');
}

async function undoRestore() {
  const info = state.undo;
  if (!info) return;
  if (!confirm(`Voltar os dados como estavam antes de ${info.reason} (${new Date(info.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })})? O que foi feito depois disso será substituído.`)) return;
  await db.restoreUndoCopy();
  await load(); render(); toast('Dados de antes restaurados');
}

// ---- Botões com data-action ---------------------------------------------

const ACTIONS = {
  'new-account': () => openAccountForm(),
  'new-investment': () => openAccountForm(null, { kind: 'investment', icon: '📈' }),
  'new-transfer': () => openTransactionForm(null, { type: 'transfer' }),
  'new-card': () => openCardForm(),
  'list-filters': () => openListFilters(),
  'check-update': () => checkForUpdate(),
  'list-more': () => { showMoreResults(); $('#list-results').innerHTML = listResultsHtml(); },
  reports: () => goTo('reports'),
  performance: () => goTo('performance'),
  drain: () => goTo('drain'),
  goals: () => goTo('goals'),
  bosses: () => goTo('bosses'),
  'plan-new': () => openPlanWizard(state.month),
  'plan-edit': () => openPlanWizard(state.month),
  'plan-copy': () => copyPreviousPlan(),
  'plan-delete': deletePlan,
  categories: () => goTo('categories'),
  'new-category': () => openCategoryForm(null, state.catType || 'expense'),
  hero: () => openHeroSheet(),
  'new-debt': () => openDebtForm(),
  'new-goal': () => openGoalForm(),
  reminders: () => openReminders(),
  'home-settings': () => openHomeSettings(),
  'export-csv': () => openExportCSV(),
  'import-statement': () => $('#statement-file').click(),
  export: () => exportBackup(),
  import: () => $('#import-file').click(),
  reset: resetAll,
  'undo-restore': undoRestore,
  sync: () => openSyncSheet(),
  'sync-now': () => runSync({ interactive: true }),
  'month-prev': () => { state.month = core.shiftMonth(state.month, -1); render(); },
  'month-next': () => { state.month = core.shiftMonth(state.month, 1); render(); },
  'backup-snooze': () => { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 14 * 86400000)); render(); },
};

// ---- Cliques na tela ----------------------------------------------------
// O primeiro seletor que combinar com o elemento tocado decide o que fazer
// (a ordem importa: o botão de pago fica dentro da linha do lançamento).
const VIEW_CLICKS = [
  ['[data-toggle]', (el) => togglePaid(el.dataset.toggle)],
  ['[data-edit]', (el) => openTransactionForm(state.transactions.find((t) => t.id === el.dataset.edit))],
  ['[data-account]', (el) => {
    const account = state.accounts.find((a) => a.id === el.dataset.account);
    return core.isInvestment(account) ? openInvestmentSheet(account) : openAccountForm(account);
  }],
  ['[data-edit-card]', (el) => openCardForm(state.cards.find((c) => c.id === el.dataset.editCard))],
  ['[data-add-card]', (el) => {
    const card = state.cards.find((c) => c.id === el.dataset.addCard);
    openTransactionForm(null, { type: 'expense', cardId: card.id, accountId: card.payAccountId || state.accounts[0].id });
  }],
  ['[data-add-account]', (el) => openTransactionForm(null, { type: 'expense', accountId: el.dataset.addAccount })],
  ['[data-cards-tab]', (el) => { state.cardsTab = el.dataset.cardsTab; render(); }],
  ['[data-cat-type]', (el) => { state.catType = el.dataset.catType; render(); }],
  ['[data-edit-cat]', (el) => openCategoryForm(state.categories.find((c) => c.id === el.dataset.editCat))],
  ['[data-del-cat]', (el) => deleteCategory(el.dataset.delCat)],
  ['[data-cat-add]', (el) => {
    const cat = state.categories.find((c) => c.id === el.dataset.catAdd);
    openTransactionForm(null, { type: cat.type, categoryId: cat.id });
  }],
  ['[data-cat-go]', (el) => {
    Object.assign(state, { listMode: 'list', filter: 'all', query: '' });
    state.listFilter = { source: '', category: el.dataset.catGo, status: '', tag: '' };
    goTo('list');
  }],
  ['[data-card]', (el) => openCardSheet(el.dataset.card, el.dataset.invoice)],
  ['[data-go]', (el) => {
    if (el.dataset.filterGo) state.filter = el.dataset.filterGo;
    if (el.dataset.monthGo) state.month = el.dataset.monthGo;
    if (el.dataset.reportGo) { state.reportTab = el.dataset.reportGo; state.reportType = el.dataset.reportTypeGo || 'expense'; }
    if (el.dataset.go === 'list') state.listMode = el.dataset.modeGo || 'list';
    goTo(el.dataset.go);
  }],
  ['[data-hero-pick]', async (el) => { await saveProfile({ hero: el.dataset.heroPick }); render(); openHeroSheet(); }],
  ['[data-boss]', (el) => openBossSheet(el.dataset.boss)],
  ['[data-goal]', (el) => openGoalSheet(el.dataset.goal)],
  ['[data-card-tab]', (el) => { state.homeCardTab = el.dataset.cardTab; render(); }],
  ['[data-list-mode]', (el) => { state.listMode = el.dataset.listMode; render(); }],
  ['[data-cal-day]', (el) => { state.calDay = el.dataset.calDay; render(); }],
  ['[data-tag-go]', (el) => {
    Object.assign(state, { listMode: 'list', filter: 'all', query: '' });
    state.listFilter = { source: '', category: '', status: '', tag: el.dataset.tagGo };
    goTo('list');
  }],
  ['[data-theme-set]', (el) => { setTheme(el.dataset.themeSet); render(); }],
  ['[data-report-tab]', (el) => { state.reportTab = el.dataset.reportTab; render(); }],
  ['[data-report-type]', (el) => { state.reportType = el.dataset.reportType; render(); }],
  ['[data-report-period]', (el) => { state.reportPeriod = Number(el.dataset.reportPeriod); render(); }],
  ['[data-action]', (el) => ACTIONS[el.dataset.action]?.()],
];

function handleViewClick(e) {
  for (const [selector, run] of VIEW_CLICKS) {
    const el = e.target.closest(selector);
    if (el) return run(el);
  }
  return undefined;
}

export function bind() {
  $('#prev-month').addEventListener('click', () => { state.month = core.shiftMonth(state.month, -1); render(); });
  $('#next-month').addEventListener('click', () => { state.month = core.shiftMonth(state.month, 1); render(); });
  $('#toggle-values').addEventListener('click', toggleHideValues);
  $('#add-btn').addEventListener('click', () => openTransactionForm());
  $('#sheet-backdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
  document.querySelector('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) goTo(b.dataset.view);
  });
  $('#sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
  $('#view').addEventListener('click', handleViewClick);

  // A busca atualiza só a lista (sem redesenhar a tela) para não perder o foco,
  // e espera uma pausa na digitação (buscar a cada letra travava o celular).
  let searchTimer = null;
  $('#view').addEventListener('input', (e) => {
    if (e.target.id !== 'list-search') return;
    state.query = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const box = $('#list-results');
      if (box) box.innerHTML = listResultsHtml();
    }, SEARCH_PAUSE_MS);
  });

  $('#view').addEventListener('change', (e) => {
    // Listas suspensas de Lançamentos: tipo e, com "Cartões", qual cartão.
    if (e.target.id === 'list-type') { state.filter = e.target.value; state.filterCard = ''; render(); }
    if (e.target.id === 'list-card') { state.filterCard = e.target.value; render(); }
    if (e.target.id === 'import-file' && e.target.files[0]) importBackup(e.target.files[0]);
    if (e.target.id === 'statement-file' && e.target.files[0]) { importStatementFile(e.target.files[0]); e.target.value = ''; }
  });
}

// ---- Tema (claro / escuro) ----------------------------------------------
// Guardado só neste aparelho (localStorage), para o index.html aplicar
// antes de desenhar a tela.

// ---- Início -------------------------------------------------------------

// Qualquer erro inesperado vira um aviso na tela (em vez de o botão "não fazer nada").
export function showUnexpectedError(error) {
  console.error(error);
  toast(`Algo deu errado: ${error?.message || error}. Feche e abra o app de novo.`);
}
// Atalhos do ícone do app (segurar o ícone): ?novo=despesa / ?novo=receita
export function openFromShortcut() {
  const params = new URLSearchParams(location.search);
  const kind = { despesa: 'expense', receita: 'income' }[params.get('novo')];
  if (!kind) return;
  history.replaceState(null, '', location.pathname);
  openTransactionForm(null, { type: kind });
}

export async function start() {
  window.addEventListener('error', (e) => showUnexpectedError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => showUnexpectedError(e.reason));
  initHideValues();
  bind();
  try {
    await load();
  } catch (err) {
    $('#view').innerHTML = emptyState('⚠️', 'Não foi possível abrir os dados neste navegador.');
    console.error(err);
    return;
  }
  render();
  protectStorage().then(() => { if (state.view === 'settings') render(); });
  openFromShortcut();
  setupSync();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js')
      .then((reg) => {
        if (state.reminders.notify) setupBackgroundReminders();
        watchForUpdates(reg, hadController);
      })
      .catch((err) => console.warn('SW:', err));
  }
}

// ---- Nova versão --------------------------------------------------------
// Quando uma versão nova é publicada, o service worker novo assume, mas a
// tela aberta continua com o código antigo. O app avisa e recarrega quando a
// pessoa tocar (nunca sozinho, para não perder um formulário aberto). No
// iPhone o app fica dias aberto em segundo plano: ao voltar para ele, confere
// se há versão nova (no máximo uma vez por minuto: a conferência só baixa o
// sw.js, que é pequeno). Com 30 minutos, o celular demorava a atualizar.
const UPDATE_CHECK_MS = 60 * 1000;
let swReg = null;

// "Procurar atualização" em Ajustes: confere agora e, se houver versão nova,
// recarrega quando ela estiver pronta.
async function checkForUpdate() {
  if (!swReg) return toast('Atualização automática indisponível neste navegador');
  toast('Procurando atualização…');
  try {
    await swReg.update();
  } catch {
    return toast('Sem conexão: tente de novo com internet');
  }
  const pending = swReg.installing || swReg.waiting;
  if (!pending) return toast('Você já está na versão mais nova');
  toast('Baixando a versão nova…');
  // O service worker novo assume sozinho (skipWaiting) e dispara o aviso.
  pending.addEventListener('statechange', () => { if (pending.state === 'activated') showUpdateBanner(); });
}

export function showUpdateBanner() {
  if ($('#update-banner')) return;
  const b = document.createElement('button');
  b.id = 'update-banner';
  b.type = 'button';
  b.className = 'sync-banner update-banner';
  b.textContent = '✨ Nova versão do app disponível · toque para atualizar';
  b.addEventListener('click', () => {
    if (!$('#sheet').hidden && !confirm('Há um formulário aberto. Atualizar agora e perder o que não foi salvo?')) return;
    location.reload();
  });
  document.body.appendChild(b);
}

function watchForUpdates(reg, hadController) {
  swReg = reg;
  // Na primeira instalação não há versão antiga: nada a avisar.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBanner(); });
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_MS) return;
    lastCheck = Date.now();
    reg.update().catch(() => {});
  });
}

start();
