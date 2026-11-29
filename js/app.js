// Ponto de entrada: carrega os dados, liga os eventos e começa.
import * as db from './db.js?v=28';
import * as core from './core.js?v=28';
import { GOOGLE_CLIENT_ID } from './config.js?v=28';
import { openBossSheet, openDebtForm, openHeroSheet, saveProfile } from './arena.js?v=28';
import { exportBackup, importBackup, importStatementFile, openExportCSV, openReminders, setupBackgroundReminders } from './files.js?v=28';
import { copyPreviousPlan, openAccountForm, openCardForm, openCardSheet, openCategories, openInvestmentSheet, openPlanWizard, openTransactionForm, togglePaid } from './forms.js?v=28';
import { openGoalForm, openGoalSheet } from './goals-ui.js?v=28';
import { openSyncSheet, protectStorage, runSync, setupSync, SNOOZE_KEY } from './sync-ui.js?v=28';
import { $, closeSheet, emptyState, setTheme, state, toast } from './ui.js?v=28';
import { listResultsHtml, openListFilters, render, showMoreResults } from './views.js?v=28';

// ---- Carregar dados -----------------------------------------------------

// touchDefaults: depois de "Apagar todos os dados", os padrões recriados
// precisam valer mais que as exclusões (senão a sincronização os apagaria).
export async function load({ touchDefaults = false } = {}) {
  const auto = { touch: touchDefaults };
  // Cores vão direto para o HTML: só aceita cores válidas (veja core.safeColor).
  const clean = (rows) => rows.map(core.withSafeColor);
  state.categories = clean(await db.getAll('categories'));
  if (!state.categories.length && !(await db.getSetting('seeded'))) {
    await db.putMany('categories', core.DEFAULT_CATEGORIES.map((c) => ({ ...c })), auto);
    await db.setSetting('seeded', true);
    state.categories = clean(await db.getAll('categories'));
  }

  state.accounts = clean(await db.getAll('accounts'));
  if (!state.accounts.length) {
    await db.put('accounts', { ...core.DEFAULT_ACCOUNT, createdAt: Date.now() }, auto);
    state.accounts = clean(await db.getAll('accounts'));
  }
  state.accounts.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  // Lançamentos de versões antigas (ou de backups antigos) não tinham conta
  // nem situação: vão para a primeira conta e contam como pagos.
  state.transactions = await db.getAll('transactions');
  const fixed = core.repairTransactions(state.transactions, state.accounts);
  if (fixed.length) await db.putMany('transactions', fixed, { touch: false });

  // Planejamentos por mês. Os limites da versão antiga (iguais para todos os
  // meses) viram o planejamento do mês atual, uma única vez.
  const plans = await db.getAll('plans');
  const oldBudgets = await db.getAll('budgets');
  if (!plans.length && oldBudgets.length && !(await db.getSetting('budgetsMigrated'))) {
    const plan = core.emptyPlan(core.monthKey(core.todayISO()));
    for (const b of oldBudgets) if (b.limit > 0) plan.limits[b.categoryId] = b.limit;
    await db.put('plans', plan, { touch: false });
    plans.push(plan);
  }
  if (oldBudgets.length) await db.setSetting('budgetsMigrated', true);
  state.plans = new Map(plans.map((p) => [p.month, p]));

  state.cards = clean(await db.getAll('cards')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  state.goals = clean(await db.getAll('goals')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  state.debts = (await db.getAll('debts')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  state.profile = (await db.get('profile', 'hero')) || null;

  // Categoria "Dívidas" (nova): criada uma vez por aparelho.
  if (!(await db.getSetting('debtCategorySeeded'))) {
    const base = core.DEFAULT_CATEGORIES.find((c) => c.id === core.DEBT_CATEGORY_ID);
    if (base && !state.categories.some((c) => c.id === core.DEBT_CATEGORY_ID)) {
      const cat = { ...base };
      await db.put('categories', cat, { touch: false });
      state.categories.push(cat);
    }
    await db.setSetting('debtCategorySeeded', true);
  }

  // Consignado (desconto em folha): parcelas vencidas contam como pagas.
  const payroll = new Set(state.debts.filter((d) => d.payroll).map((d) => d.id));
  const today = core.todayISO();
  const autoPaid = state.transactions.filter((t) => payroll.has(t.debtId) && !t.paid && t.date <= today);
  if (autoPaid.length) {
    autoPaid.forEach((t) => { t.paid = true; });
    await db.putMany('transactions', autoPaid);
  }
  state.reminders = { days: 3, notify: false, ...(await db.getSetting('reminders', {})) };
  state.backupAt = await db.getSetting('backupAt', 0);
  state.undo = await db.getSetting('localUndoInfo', null);
  Object.assign(state.sync, {
    enabled: !!GOOGLE_CLIENT_ID && !!(await db.getSetting('syncEnabled')),
    email: await db.getSetting('syncEmail', ''),
    lastAt: await db.getSetting('syncLastAt', 0),
    fileId: await db.getSetting('syncFileId', null),
  });
}

const SEARCH_PAUSE_MS = 200;

export function bind() {
  $('#prev-month').addEventListener('click', () => { state.month = core.shiftMonth(state.month, -1); render(); });
  $('#next-month').addEventListener('click', () => { state.month = core.shiftMonth(state.month, 1); render(); });
  $('#add-btn').addEventListener('click', () => openTransactionForm());
  $('#sheet-backdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

  document.querySelector('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    state.view = b.dataset.view;
    render();
    window.scrollTo(0, 0);
  });

  $('#sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });

  $('#view').addEventListener('click', async (e) => {
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) return togglePaid(toggle.dataset.toggle);
    const edit = e.target.closest('[data-edit]');
    if (edit) return openTransactionForm(state.transactions.find((t) => t.id === edit.dataset.edit));
    const acc = e.target.closest('[data-account]');
    if (acc) {
      const account = state.accounts.find((a) => a.id === acc.dataset.account);
      return core.isInvestment(account) ? openInvestmentSheet(account) : openAccountForm(account);
    }
    const card = e.target.closest('[data-card]');
    if (card) return openCardSheet(card.dataset.card, card.dataset.invoice);
    const go = e.target.closest('[data-go]');
    if (go) {
      state.view = go.dataset.go;
      if (go.dataset.filterGo) state.filter = go.dataset.filterGo;
      if (go.dataset.reportGo) state.reportTab = go.dataset.reportGo;
      if (go.dataset.go === 'list') state.listMode = go.dataset.modeGo || 'list';
      render(); window.scrollTo(0, 0); return;
    }
    const pick = e.target.closest('[data-hero-pick]');
    if (pick) { await saveProfile({ hero: pick.dataset.heroPick }); render(); return openHeroSheet(); }
    const boss = e.target.closest('[data-boss]');
    if (boss) return openBossSheet(boss.dataset.boss);
    const goal = e.target.closest('[data-goal]');
    if (goal) return openGoalSheet(goal.dataset.goal);
    const lm = e.target.closest('[data-list-mode]');
    if (lm) { state.listMode = lm.dataset.listMode; render(); return; }
    const cd = e.target.closest('[data-cal-day]');
    if (cd) { state.calDay = cd.dataset.calDay; render(); return; }
    const tg = e.target.closest('[data-tag-go]');
    if (tg) {
      state.view = 'list'; state.listMode = 'list'; state.filter = 'all'; state.query = '';
      state.listFilter = { source: '', category: '', status: '', tag: tg.dataset.tagGo };
      render(); window.scrollTo(0, 0); return;
    }
    const th = e.target.closest('[data-theme-set]');
    if (th) { setTheme(th.dataset.themeSet); render(); return; }
    const rt = e.target.closest('[data-report-tab]');
    if (rt) { state.reportTab = rt.dataset.reportTab; render(); return; }
    const rk = e.target.closest('[data-report-type]');
    if (rk) { state.reportType = rk.dataset.reportType; render(); return; }
    const rp = e.target.closest('[data-report-period]');
    if (rp) { state.reportPeriod = Number(rp.dataset.reportPeriod); render(); return; }
    const f = e.target.closest('[data-filter]');
    if (f) { state.filter = f.dataset.filter; render(); return; }
    const a = e.target.closest('[data-action]');
    if (!a) return;
    switch (a.dataset.action) {
      case 'new-account': return openAccountForm();
      case 'new-investment': return openAccountForm(null, { kind: 'investment', icon: '📈' });
      case 'new-transfer': return openTransactionForm(null, { type: 'transfer' });
      case 'new-card': return openCardForm();
      case 'list-filters': return openListFilters();
      case 'reports': state.view = 'reports'; render(); window.scrollTo(0, 0); return;
      case 'plan-new':
      case 'plan-edit': return openPlanWizard(state.month);
      case 'plan-copy': return copyPreviousPlan();
      case 'plan-delete':
        if (!confirm(`Excluir o planejamento de ${core.monthLabel(state.month).toLowerCase()}?`)) return;
        await db.remove('plans', state.month);
        state.plans.delete(state.month);
        render(); toast('Planejamento excluído');
        return;
      case 'categories': return openCategories();
      case 'goals': state.view = 'goals'; render(); window.scrollTo(0, 0); return;
      case 'bosses': state.view = 'bosses'; render(); window.scrollTo(0, 0); return;
      case 'hero': return openHeroSheet();
      case 'new-debt': return openDebtForm();
      case 'new-goal': return openGoalForm();
      case 'reminders': return openReminders();
      case 'export-csv': return openExportCSV();
      case 'import-statement': return $('#statement-file').click();
      case 'export': return exportBackup();
      case 'import': return $('#import-file').click();
      case 'reset':
        if (!confirm(`Apagar TODOS os lançamentos, contas, cartões, categorias, planejamentos e objetivos deste aparelho?${state.sync.enabled ? ' Com a sincronização ligada, eles também serão apagados do Google Drive e dos outros aparelhos.' : ''} Uma cópia fica guardada neste aparelho para você poder desfazer.`)) return;
        await db.saveUndoCopy('apagar todos os dados');
        await db.wipeAll();
        await load({ touchDefaults: true }); render(); toast('Dados apagados · dá para desfazer em Ajustes');
        return;
      case 'undo-restore': {
        const info = state.undo;
        if (!info) return;
        if (!confirm(`Voltar os dados como estavam antes de ${info.reason} (${new Date(info.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })})? O que foi feito depois disso será substituído.`)) return;
        await db.restoreUndoCopy();
        await load(); render(); toast('Dados de antes restaurados');
        return;
      }
      case 'list-more': showMoreResults(); $('#list-results').innerHTML = listResultsHtml(); return;
      case 'sync': return openSyncSheet();
      case 'sync-now': return runSync({ interactive: true });
      case 'backup-snooze':
        localStorage.setItem(SNOOZE_KEY, String(Date.now() + 14 * 86400000));
        render(); return;
    }
  });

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
// se há versão nova (no máximo uma vez a cada 30 minutos).
const UPDATE_CHECK_MS = 30 * 60 * 1000;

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
