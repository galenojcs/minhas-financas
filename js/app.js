// Telas e navegação. Usa db.js (dados) e core.js (regras).
import * as db from './db.js?v=15';
import * as core from './core.js?v=15';
import { donut, bars, line } from './charts.js?v=15';
import * as statement from './statement.js?v=15';
import * as sync from './sync.js?v=15';
import { GOOGLE_CLIENT_ID } from './config.js?v=15';
import * as art from './bosses-art.js?v=15';
import * as hero from './hero.js?v=15';
import * as heroArt from './hero-art.js?v=15';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  view: 'home',
  month: core.monthKey(core.todayISO()),
  filter: 'all',
  query: '',
  listFilter: { source: '', category: '', status: '', tag: '' },
  listMode: 'list',
  calDay: null,
  reportTab: 'categories',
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
  // Sincronização com o Google Drive (configuração só deste aparelho).
  sync: { enabled: false, email: '', lastAt: 0, fileId: null, status: 'off', error: '' },
};

// ---- Carregar dados -----------------------------------------------------

// touchDefaults: depois de "Apagar todos os dados", os padrões recriados
// precisam valer mais que as exclusões (senão a sincronização os apagaria).
async function load({ touchDefaults = false } = {}) {
  const auto = { touch: touchDefaults };
  state.categories = await db.getAll('categories');
  if (!state.categories.length && !(await db.getSetting('seeded'))) {
    await db.putMany('categories', core.DEFAULT_CATEGORIES.map((c) => ({ ...c })), auto);
    await db.setSetting('seeded', true);
    state.categories = await db.getAll('categories');
  }

  state.accounts = await db.getAll('accounts');
  if (!state.accounts.length) {
    await db.put('accounts', { ...core.DEFAULT_ACCOUNT, createdAt: Date.now() }, auto);
    state.accounts = await db.getAll('accounts');
  }
  state.accounts.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  // Lançamentos de versões antigas (ou de backups antigos) não tinham conta
  // nem situação: vão para a primeira conta e contam como pagos.
  state.transactions = await db.getAll('transactions');
  const validIds = new Set(state.accounts.map((a) => a.id));
  const fixed = [];
  for (const t of state.transactions) {
    let changed = false;
    const onCard = core.isCardPurchase(t);
    if (!onCard && (!t.accountId || !validIds.has(t.accountId))) { t.accountId = state.accounts[0].id; changed = true; }
    if (typeof t.paid !== 'boolean') { t.paid = true; changed = true; }
    if (changed) fixed.push(t);
  }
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

  state.cards = (await db.getAll('cards')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  state.goals = (await db.getAll('goals')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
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
  Object.assign(state.sync, {
    enabled: !!GOOGLE_CLIENT_ID && !!(await db.getSetting('syncEnabled')),
    email: await db.getSetting('syncEmail', ''),
    lastAt: await db.getSetting('syncLastAt', 0),
    fileId: await db.getSetting('syncFileId', null),
  });
}

const planFor = (month) => state.plans.get(month) || null;

const cardById = (id) => state.cards.find((c) => c.id === id)
  || { id, name: 'Cartão removido', icon: '💳', color: '#8a8f98', closingDay: 1, dueDay: 10, limit: 0 };

const catById = (id) => state.categories.find((c) => c.id === id)
  || { name: 'Sem categoria', icon: '❔', color: '#8a8f98' };
const accById = (id) => state.accounts.find((a) => a.id === id)
  || { name: 'Conta removida', icon: '❔', color: '#8a8f98' };
const monthTx = () => core.byMonth(state.transactions, state.month);

// ---- Renderização -------------------------------------------------------

const TITLES = { settings: 'Ajustes', goals: 'Objetivos', bosses: 'Arena' };

function render() {
  const monthNav = !TITLES[state.view];
  $('#month-label').textContent = monthNav ? core.monthLabel(state.month) : TITLES[state.view];
  $('#prev-month').style.visibility = monthNav ? '' : 'hidden';
  $('#next-month').style.visibility = monthNav ? '' : 'hidden';
  document.querySelectorAll('.tabbar button').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === state.view));
  const views = { home: viewHome, list: viewList, accounts: viewAccounts, budget: viewBudget, settings: viewSettings, reports: viewReports, goals: viewGoals, bosses: viewBosses };
  $('#view').innerHTML = views[state.view]();
  if (state.view === 'bosses' || state.view === 'home') checkBossAttacks();
  syncReminderQueue();
}

function txRow(t) {
  const onCard = core.isCardPurchase(t);
  let c;
  let where;
  if (t.type === 'transfer') {
    c = { name: 'Transferência', icon: '🔁', color: '#5b6cf0' };
    where = `${esc(accById(t.accountId).name)} → ${esc(accById(t.toAccountId).name)}`;
  } else if (t.type === 'invoice') {
    const card = cardById(t.cardId);
    c = { name: `Fatura ${card.name}`, icon: '💳', color: card.color };
    where = `${esc(accById(t.accountId).name)} → ${esc(card.icon)} ${esc(card.name)} (${core.monthShort(t.invoiceKey)})`;
  } else {
    c = catById(t.categoryId);
    where = `${esc(c.name)} · ${onCard ? `${esc(cardById(t.cardId).icon)} ${esc(cardById(t.cardId).name)}` : esc(accById(t.accountId).name)}`;
  }
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '';
  const series = core.seriesLabel(t);
  // Compras no cartão e pagamentos de fatura não têm "pago/pendente":
  // quem diz isso é a fatura.
  const togglable = !onCard && t.type !== 'invoice';
  const late = togglable && !t.paid && t.date < core.todayISO();
  const payLabel = t.paid ? 'Marcar como pendente' : (t.type === 'income' ? 'Marcar como recebido' : 'Marcar como pago');
  return `<div class="tx ${togglable && !t.paid ? 'pending' : ''}">
    <button class="tx-main" data-edit="${esc(t.id)}">
      <span class="ico" style="background:${c.color}22">${esc(c.icon)}</span>
      <span class="info"><strong>${esc(t.description || c.name)}${series ? ` <em class="tag">${esc(series)}</em>` : ''}</strong>
        <span>${where} · ${core.formatDate(t.date)}${late ? ` · <b class="expense">${t.type === 'income' ? 'atrasado' : 'vencido'}</b>` : ''}${t.tags?.length ? ` · <span class="tx-tags">${t.tags.map((x) => `#${esc(x)}`).join(' ')}</span>` : ''}</span></span>
      <span class="amt ${t.type}">${sign} ${core.formatMoney(t.amount)}</span>
    </button>
    ${togglable
      ? `<button class="pay-btn ${t.paid ? 'on' : ''}" data-toggle="${esc(t.id)}" aria-label="${payLabel}" title="${payLabel}">${t.paid ? '✓' : ''}</button>`
      : `<span class="pay-btn card-mark" title="${onCard ? 'Compra no cartão' : 'Pagamento de fatura'}" aria-hidden="true">💳</span>`}
  </div>`;
}

// Cartãozinho com a fatura atual, limite usado e botão para abrir.
function cardTile(card) {
  const today = core.todayISO();
  const key = core.invoiceKeyFor(card, today);
  const inv = core.invoiceInfo(card, state.transactions, key, today);
  const usage = core.cardUsage(card, state.transactions);
  const pct = Math.min(100, Math.round(usage.ratio * 100));
  const level = usage.ratio >= 1 ? 'over' : usage.ratio >= 0.8 ? 'warn' : 'ok';
  return `<button class="card credit" data-card="${esc(card.id)}">
    <div class="credit-head">
      <span class="ico" style="background:${card.color}22">${esc(card.icon)}</span>
      <span class="info"><strong>${esc(card.name)}</strong>
        <span>Fecha ${core.formatDate(inv.closing).slice(0, 5)} · vence ${core.formatDate(inv.due).slice(0, 5)}</span></span>
      <span class="amt expense">${core.formatMoney(inv.total)}</span>
    </div>
    ${usage.limit ? `<div class="bar ${level}"><span style="width:${pct}%"></span></div>
    <div class="bottom small muted"><span>Usado ${core.formatMoney(usage.used)} de ${core.formatMoney(usage.limit)}</span>
      <span>Disponível ${core.formatMoney(usage.available)}</span></div>` : ''}
  </button>`;
}

function emptyState(emoji, text) {
  return `<div class="empty"><span class="emoji">${emoji}</span>${text}</div>`;
}

function viewHome() {
  const txs = monthTx();
  const sum = core.summarize(txs);
  const current = core.currentBalance(state.accounts, state.transactions);
  const forecast = core.forecastBalance(state.accounts, state.transactions, state.month, state.cards);
  const pending = core.pendingSummary(txs);
  // Faturas que vencem neste mês e ainda não foram pagas entram em "A pagar".
  const invoicesDue = core.unpaidInvoices(state.cards, state.transactions, core.monthEnd(state.month))
    .filter((i) => core.monthKey(i.due) === state.month);
  pending.expense += invoicesDue.reduce((s, i) => s + i.remaining, 0);
  const byCat = core.expensesByCategory(txs, state.categories);
  const status = (planStatus()?.status || []).filter((s) => s.level !== 'ok');
  const recent = core.sortByDateDesc(txs).slice(0, 5);
  const endLabel = core.formatDate(core.monthEnd(state.month)).slice(0, 5);
  const today = core.todayISO();
  const bills = core.upcomingBills(state.transactions, state.cards, today, state.reminders.days);
  const lateCount = bills.filter((b) => b.overdue).length;
  const billTx = bills.filter((b) => b.kind === 'tx').slice(0, 6);
  const billInv = bills.filter((b) => b.kind === 'invoice');
  const activeGoals = state.goals.filter((g) => core.goalProgress(g).status !== 'done');
  // Fatura que já aparece em "Contas a vencer" não se repete em "Faturas a pagar".
  const shownInv = new Set(billInv.map((b) => `${b.invoice.card.id}|${b.invoice.key}`));
  const otherInvoices = invoicesDue.filter((i) => !shownInv.has(`${i.card.id}|${i.key}`));

  return `${syncBanner()}
    <section class="hero">
      <div class="label">Saldo atual</div>
      <div class="big">${core.formatMoney(current)}</div>
      <div class="split">
        <div><small>Receitas do mês</small><strong>${core.formatMoney(sum.income)}</strong></div>
        <div><small>Despesas do mês</small><strong>${core.formatMoney(sum.expense)}</strong></div>
      </div>
    </section>

    <section class="card stats">
      <div title="Saldo previsto em ${endLabel}"><small>Fim do mês</small><strong class="${forecast < 0 ? 'expense' : ''}">${core.formatMoney(forecast)}</strong></div>
      <button data-go="list" data-filter-go="pending"><small>A receber</small><strong class="income">${core.formatMoney(pending.income)}</strong></button>
      <button data-go="list" data-filter-go="pending"><small>A pagar</small><strong class="expense">${core.formatMoney(pending.expense)}</strong></button>
    </section>

    ${bills.length ? `<section class="card"><div class="card-head"><h3>🔔 Contas a vencer</h3>
      <button class="chip" data-go="list" data-mode-go="calendar">Calendário</button></div>
      <p class="muted small" style="margin:-4px 0 8px">${lateCount ? `<span class="expense">${lateCount} vencida(s)</span> · ` : ''}pendentes até ${core.formatDate(core.addDaysISO(today, state.reminders.days))}</p>
      ${billInv.map((b) => invoiceItem(b.invoice)).join('')}
      ${billTx.length ? `<div class="tx-list flat">${billTx.map((b) => txRow(b.tx)).join('')}</div>` : ''}
      ${bills.length - billInv.length > billTx.length ? `<p class="muted small" style="margin:8px 0 0">e mais ${bills.length - billInv.length - billTx.length} no calendário.</p>` : ''}</section>` : ''}

    ${status.length ? `<section class="card"><h3>⚠️ Atenção ao orçamento</h3>
      ${status.slice(0, 3).map(budgetRow).join('')}</section>` : ''}

    ${otherInvoices.length ? `<section class="card"><h3>💳 Faturas a pagar neste mês</h3>
      ${otherInvoices.map(invoiceItem).join('')}</section>` : ''}

    ${state.cards.length ? `<h3 class="section-title">Cartões de crédito · faturas atuais</h3>${state.cards.map(cardTile).join('')}` : ''}

    ${state.profile && (state.debts.length || state.cards.length) ? heroPanel() : ''}
    ${bossesHomeCard()}

    ${activeGoals.length ? `<section class="card"><div class="card-head"><h3>🏆 Objetivos</h3>
      <button class="chip" data-go="goals">Ver todos</button></div>
      ${activeGoals.slice(0, 2).map(goalMini).join('')}</section>` : ''}

    <section class="card"><div class="card-head"><h3>Despesas por categoria</h3>
      <button class="chip" data-go="reports" data-report-go="categories">Relatórios</button></div>
      ${byCat.length ? donut(byCat) : emptyState('🍩', 'Nenhuma despesa neste mês.')}</section>

    <section class="card"><div class="card-head"><h3>Últimos 6 meses</h3>
      <button class="chip" data-go="reports" data-report-go="monthly">Ver mais</button></div>
      ${bars(core.monthlySeries(state.transactions, state.month, 6))}</section>

    <section class="card"><div class="card-head"><h3>Últimos lançamentos</h3>
      ${txs.length > 5 ? '<button class="chip" data-go="list">Ver todos</button>' : ''}</div>
      ${recent.length ? `<div class="tx-list flat">${recent.map(txRow).join('')}</div>`
        : emptyState('🪙', 'Toque no <strong>+</strong> para registrar seu primeiro lançamento.')}
    </section>`;
}

// Texto pesquisável de um lançamento (descrição, categoria, conta, cartão, valor).
function searchText(t) {
  const parts = [t.description, core.formatMoney(t.amount), centsToInput(t.amount), ...(t.tags || []).map((x) => `#${x} ${x}`)];
  if (t.categoryId) parts.push(catById(t.categoryId).name);
  if (t.accountId) parts.push(accById(t.accountId).name);
  if (t.toAccountId) parts.push(accById(t.toAccountId).name);
  if (t.cardId) parts.push(cardById(t.cardId).name);
  if (t.type === 'transfer') parts.push('transferencia');
  if (t.type === 'invoice') parts.push('fatura pagamento');
  return core.normalizeText(parts.join(' '));
}

const activeFilterCount = () => Object.values(state.listFilter).filter(Boolean).length;

// Com texto na busca, procura em todos os meses; sem texto, só no mês aberto.
function filteredList() {
  const q = core.normalizeText(state.query);
  let txs = q ? state.transactions : monthTx();
  if (q) txs = txs.filter((t) => q.split(/\s+/).every((w) => searchText(t).includes(w)));
  if (state.filter === 'pending') txs = txs.filter((t) => !t.paid);
  else if (state.filter !== 'all') txs = txs.filter((t) => t.type === state.filter);
  const f = state.listFilter;
  if (f.source) {
    txs = f.source.startsWith('card:')
      ? txs.filter((t) => t.cardId === f.source.slice(5))
      : txs.filter((t) => t.accountId === f.source || t.toAccountId === f.source);
  }
  if (f.category) txs = txs.filter((t) => t.categoryId === f.category);
  if (f.tag) txs = txs.filter((t) => core.hasTag(t, f.tag));
  if (f.status === 'paid') txs = txs.filter((t) => t.paid);
  if (f.status === 'pending') txs = txs.filter((t) => !t.paid);
  return txs;
}

function listResultsHtml() {
  const txs = filteredList();
  const groups = core.groupByDay(txs);
  const sum = core.summarize(txs);
  const searching = !!core.normalizeText(state.query) || activeFilterCount() || state.filter !== 'all';
  // "Saldo no fim do dia" só faz sentido vendo o mês inteiro, sem filtros.
  const showDayBalance = !searching;
  return `
    ${searching ? `<p class="muted small result-info">${txs.length} lançamento(s)${state.query.trim() ? ' em todos os meses' : ''} ·
      <span class="income">+${core.formatMoney(sum.income)}</span> · <span class="expense">−${core.formatMoney(sum.expense)}</span></p>` : ''}
    ${groups.length ? groups.map((g) => `
      <div class="day">
        <div class="day-head"><span>${core.formatDate(g.date)}</span>
          <span class="${g.total >= 0 ? 'income' : 'expense'}">${g.total ? core.formatMoney(g.total) : ''}</span></div>
        <div class="tx-list">${g.items.map(txRow).join('')}</div>
        ${showDayBalance ? `<div class="day-balance">Saldo no fim do dia <strong>${core.formatMoney(core.balanceAtEndOfDay(state.accounts, state.transactions, g.date))}</strong></div>` : ''}
      </div>`).join('')
      : emptyState('📭', searching ? 'Nada encontrado.' : 'Nenhum lançamento neste mês.')}`;
}

function viewList() {
  const mode = (v, label) => `<button type="button" data-list-mode="${v}" class="${state.listMode === v ? 'on transfer-on' : ''}">${label}</button>`;
  const toggle = `<div class="segmented" style="margin-bottom:12px">${mode('list', 'Lista')}${mode('calendar', 'Calendário')}</div>`;
  if (state.listMode === 'calendar') return toggle + viewCalendar();
  const chip = (v, label) => `<button class="chip ${state.filter === v ? 'active' : ''}" data-filter="${v}">${label}</button>`;
  const n = activeFilterCount();
  return `${toggle}
    <div class="search-row">
      <input type="search" id="list-search" placeholder="Buscar em todos os meses…" value="${esc(state.query)}" aria-label="Buscar lançamentos" autocomplete="off">
      <button class="chip ${n ? 'active' : ''}" data-action="list-filters">Filtros${n ? ` (${n})` : ''}</button>
    </div>
    <div class="filters">${chip('all', 'Todos')}${chip('expense', 'Despesas')}${chip('income', 'Receitas')}${chip('pending', 'Pendentes')}${chip('transfer', 'Transferências')}</div>
    <div id="list-results">${listResultsHtml()}</div>`;
}

function openListFilters() {
  const f = state.listFilter;
  const opt = (v, label, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${label}</option>`;
  const tags = core.allTags(state.transactions);
  openSheet('Filtros', `
    <form id="filter-form">
      <div class="field"><label for="lf-source">Conta ou cartão</label>
        <select id="lf-source">${opt('', 'Todas', f.source)}
          ${state.accounts.map((a) => opt(a.id, `${esc(a.icon)} ${esc(a.name)}`, f.source)).join('')}
          ${state.cards.map((c) => opt(`card:${c.id}`, `${esc(c.icon)} ${esc(c.name)}`, f.source)).join('')}</select></div>
      <div class="field"><label for="lf-category">Categoria</label>
        <select id="lf-category">${opt('', 'Todas', f.category)}
          ${state.categories.map((c) => opt(c.id, `${esc(c.icon)} ${esc(c.name)} (${c.type === 'income' ? 'receita' : 'despesa'})`, f.category)).join('')}</select></div>
      <div class="field"><label for="lf-status">Situação</label>
        <select id="lf-status">${opt('', 'Todas', f.status)}${opt('paid', 'Pagos / recebidos', f.status)}${opt('pending', 'Pendentes', f.status)}</select></div>
      ${tags.length ? `<div class="field"><label for="lf-tag">Tag</label>
        <select id="lf-tag">${opt('', 'Todas', f.tag)}${tags.map((x) => opt(x.tag, `#${esc(x.tag)} (${x.count})`, f.tag)).join('')}</select></div>` : ''}
      <button class="btn" type="submit">Aplicar</button>
      <button class="btn secondary" type="button" id="lf-clear">Limpar filtros</button>
    </form>`);
  const apply = (values) => { state.listFilter = values; closeSheet(); render(); };
  $('#filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    apply({ source: $('#lf-source').value, category: $('#lf-category').value, status: $('#lf-status').value, tag: $('#lf-tag')?.value || '' });
  });
  $('#lf-clear').addEventListener('click', () => apply({ source: '', category: '', status: '', tag: '' }));
}

// ---- Calendário de contas -----------------------------------------------

function viewCalendar() {
  const today = core.todayISO();
  const txs = monthTx();
  const invoices = core.invoicesDueIn(state.cards, state.transactions, state.month, today);
  if (!state.calDay || core.monthKey(state.calDay) !== state.month) {
    state.calDay = core.monthKey(today) === state.month ? today : `${state.month}-01`;
  }
  // Marcas de cada dia: 'out' (a pagar), 'in' (a receber), 'done' (já pago).
  const byDay = new Map();
  const add = (date, mark) => { if (!byDay.has(date)) byDay.set(date, new Set()); byDay.get(date).add(mark); };
  for (const t of txs) {
    if (t.type === 'invoice' || core.isCardPurchase(t)) continue;
    if (!t.paid) add(t.date, t.type === 'income' ? 'in' : 'out');
    else add(t.date, 'done');
  }
  for (const i of invoices) add(i.due, i.remaining ? 'out' : 'done');
  const toPay = txs.filter((t) => !t.paid && t.type === 'expense' && !core.isCardPurchase(t)).reduce((s, t) => s + t.amount, 0)
    + invoices.reduce((s, i) => s + i.remaining, 0);
  const toReceive = txs.filter((t) => !t.paid && t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const overdue = core.upcomingBills(state.transactions, state.cards, today, 0).filter((b) => b.overdue).length;

  const cell = (date) => {
    if (!date) return '<span class="cal-cell blank"></span>';
    const marks = byDay.get(date) || new Set();
    const cls = [date === today ? 'today' : '', date === state.calDay ? 'sel' : '', marks.has('out') && date < today ? 'late' : ''].join(' ');
    return `<button class="cal-cell ${cls}" data-cal-day="${date}" aria-label="${core.formatDate(date)}">
      <span>${Number(date.slice(8))}</span><span class="dots">${['out', 'in', 'done'].filter((m) => marks.has(m)).map((m) => `<i class="dot ${m}"></i>`).join('')}</span></button>`;
  };

  const dayTxs = core.sortByDateDesc(txs.filter((t) => t.date === state.calDay));
  const dayInvoices = invoices.filter((i) => i.due === state.calDay);
  return `
    <section class="card stats">
      <div><small>A pagar no mês</small><strong class="expense">${core.formatMoney(toPay)}</strong></div>
      <div><small>A receber no mês</small><strong class="income">${core.formatMoney(toReceive)}</strong></div>
      <div><small>Vencidas (total)</small><strong class="${overdue ? 'expense' : ''}">${overdue}</strong></div>
    </section>
    <section class="card calendar">
      <div class="cal-grid cal-head">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
      ${core.calendarWeeks(state.month).map((w) => `<div class="cal-grid">${w.map(cell).join('')}</div>`).join('')}
      <div class="cal-legend small muted"><span><i class="dot out"></i> a pagar</span><span><i class="dot in"></i> a receber</span><span><i class="dot done"></i> pago</span></div>
    </section>
    <h3 class="section-title">${core.formatDate(state.calDay)}</h3>
    ${dayInvoices.length ? `<section class="card">${dayInvoices.map(invoiceItem).join('')}</section>` : ''}
    ${dayTxs.length ? `<div class="tx-list">${dayTxs.map(txRow).join('')}</div>`
      : dayInvoices.length ? '' : `<section class="card">${emptyState('📅', 'Nada neste dia.')}</section>`}`;
}

function invoiceItem(i) {
  const label = i.remaining ? (i.status === 'overdue' ? 'Vencida em' : 'Vence em') : 'Paga · venceu em';
  return `<button class="menu-item" data-card="${esc(i.card.id)}" data-invoice="${esc(i.key)}">
    <span class="e">${esc(i.card.icon)}</span><div>Fatura ${esc(i.card.name)}
    <small class="${i.status === 'overdue' ? 'expense' : ''}">${label} ${core.formatDate(i.due)}</small></div>
    <strong class="${i.remaining ? 'expense' : 'income'}">${core.formatMoney(i.remaining || i.total)}</strong></button>`;
}

// ---- Relatórios ---------------------------------------------------------

function viewReports() {
  const tab = (v, label) => `<button type="button" data-report-tab="${v}" class="${state.reportTab === v ? 'on transfer-on' : ''}">${label}</button>`;
  const kind = (v, label) => `<button class="chip ${state.reportType === v ? 'active' : ''}" data-report-type="${v}">${label}</button>`;
  const txs = monthTx();
  let body = '';

  if (state.reportTab === 'categories') {
    const rows = core.expensesByCategory(txs, state.categories, state.reportType);
    const total = rows.reduce((s, r) => s + r.total, 0);
    body = `<div class="filters">${kind('expense', 'Despesas')}${kind('income', 'Receitas')}</div>
      <section class="card"><h3>${state.reportType === 'income' ? 'Receitas' : 'Despesas'} por categoria · ${core.formatMoney(total)}</h3>
        ${rows.length ? `${donut(rows)}
        <div style="margin-top:12px">${rows.map((r) => `<div class="report-row">
          <span class="ico" style="background:${r.color}22">${esc(r.icon)}</span>
          <span class="info"><strong>${esc(r.name)}</strong>
            <span class="bar"><span style="width:${Math.round((r.total / rows[0].total) * 100)}%;background:${r.color}"></span></span></span>
          <span class="right"><strong class="${state.reportType}">${core.formatMoney(r.total)}</strong>
            <small>${((r.total / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</small></span></div>`).join('')}</div>`
          : emptyState('🍩', `Nenhuma ${state.reportType === 'income' ? 'receita' : 'despesa'} neste mês.`)}
      </section>`;
  } else if (state.reportTab === 'daily') {
    const points = core.dailySeries(state.transactions, state.month, state.reportType);
    const total = points.reduce((s, p) => s + p.total, 0);
    const days = points.filter((p) => p.total);
    const color = state.reportType === 'income' ? 'var(--income)' : 'var(--expense)';
    const daysPassed = state.month === core.monthKey(core.todayISO()) ? Number(core.todayISO().slice(8)) : points.length;
    body = `<div class="filters">${kind('expense', 'Despesas')}${kind('income', 'Receitas')}</div>
      <section class="card"><h3>${state.reportType === 'income' ? 'Receitas' : 'Despesas'} por dia</h3>
        ${line(points, { color, label: 'Total por dia do mês' })}
        <div class="stats" style="padding:8px 0 0;box-shadow:none">
          <div><small>Total</small><strong class="${state.reportType}">${core.formatMoney(total)}</strong></div>
          <div><small>Média por dia</small><strong>${core.formatMoney(Math.round(total / Math.max(1, daysPassed)))}</strong></div>
          <div><small>Maior dia</small><strong>${days.length ? core.formatMoney(Math.max(...days.map((d) => d.total))) : '—'}</strong></div>
        </div></section>
      ${days.length ? `<section class="card"><h3>Dias com movimento</h3>
        ${days.slice().reverse().map((d) => `<div class="limit-row"><label>${core.formatDate(d.date)}</label><strong class="${state.reportType}">${core.formatMoney(d.total)}</strong></div>`).join('')}</section>` : ''}`;
  } else if (state.reportTab === 'tags') {
    const rows = core.totalsByTag(txs, state.reportType);
    const max = rows[0]?.total || 1;
    body = `<div class="filters">${kind('expense', 'Despesas')}${kind('income', 'Receitas')}</div>
      <section class="card"><h3>${state.reportType === 'income' ? 'Receitas' : 'Despesas'} por tag</h3>
        ${rows.length ? rows.map((r) => `<button class="report-row" data-tag-go="${esc(r.tag)}">
          <span class="ico">#</span>
          <span class="info"><strong>${esc(r.tag)}</strong>
            <span class="bar"><span style="width:${Math.round((r.total / max) * 100)}%"></span></span></span>
          <span class="right"><strong class="${state.reportType}">${core.formatMoney(r.total)}</strong>
            <small>${r.count} lanç.</small></span></button>`).join('')
          : emptyState('#️⃣', 'Nenhum lançamento com tag neste mês.<br>Adicione tags ao criar ou editar um lançamento.')}
        ${rows.length ? '<p class="muted small" style="margin:10px 0 0">Um lançamento com duas tags conta nas duas. Toque numa tag para ver os lançamentos.</p>' : ''}
      </section>`;
  } else {
    const series = core.monthlySeries(state.transactions, state.month, state.reportPeriod);
    const period = (n) => `<button class="chip ${state.reportPeriod === n ? 'active' : ''}" data-report-period="${n}">${n} meses</button>`;
    const sum = series.reduce((a, s) => ({ income: a.income + s.income, expense: a.expense + s.expense }), { income: 0, expense: 0 });
    body = `<div class="filters">${period(3)}${period(6)}${period(12)}</div>
      <section class="card"><h3>Balanço mensal · ${core.monthShort(series[0].key)}/${series[0].key.slice(2, 4)} a ${core.monthShort(series.at(-1).key)}/${series.at(-1).key.slice(2, 4)}</h3>
        ${bars(series)}
        <div class="stats" style="padding:8px 0 0;box-shadow:none">
          <div><small>Receitas</small><strong class="income">${core.formatMoney(sum.income)}</strong></div>
          <div><small>Despesas</small><strong class="expense">${core.formatMoney(sum.expense)}</strong></div>
          <div><small>Balanço</small><strong class="${sum.income - sum.expense < 0 ? 'expense' : ''}">${core.formatMoney(sum.income - sum.expense)}</strong></div>
        </div></section>
      <section class="card">${series.slice().reverse().map((s) => `<div class="month-row">
        <strong>${esc(core.monthLabel(s.key))}</strong>
        <div><span class="muted">Receitas</span><span class="income">${core.formatMoney(s.income)}</span></div>
        <div><span class="muted">Despesas</span><span class="expense">${core.formatMoney(s.expense)}</span></div>
        <div><span class="muted">Balanço</span><strong class="${s.balance < 0 ? 'expense' : ''}">${core.formatMoney(s.balance)}</strong></div></div>`).join('')}</section>`;
  }

  return `<div class="segmented four" style="margin-bottom:14px">${tab('categories', 'Categorias')}${tab('daily', 'Por dia')}${tab('monthly', 'Mensal')}${tab('tags', 'Tags')}</div>${body}`;
}

function viewAccounts() {
  const current = core.accountBalances(state.accounts, state.transactions, { paidOnly: true });
  const forecast = core.forecastByAccount(state.accounts, state.transactions, state.month, state.cards);
  const endLabel = core.formatDate(core.monthEnd(state.month)).slice(0, 5);
  const best = core.bestCardToday(state.cards);
  return `
    <section class="hero">
      <div class="label">Saldo atual em todas as contas</div>
      <div class="big">${core.formatMoney(core.totalOf(current))}</div>
      <div class="split">
        <div><small>Previsto em ${endLabel}</small><strong>${core.formatMoney(core.totalOf(forecast))}</strong></div>
        <div><small>Contas</small><strong>${state.accounts.length}</strong></div>
      </div>
    </section>
    ${state.accounts.map((a) => `
      <button class="card account" data-account="${esc(a.id)}">
        <span class="ico" style="background:${a.color}22">${esc(a.icon)}</span>
        <span class="info"><strong>${esc(a.name)}</strong>
          <span class="muted small">Previsto em ${endLabel}: <span class="${forecast.get(a.id) < 0 ? 'expense' : ''}">${core.formatMoney(forecast.get(a.id))}</span></span></span>
        <span class="amt ${current.get(a.id) < 0 ? 'expense' : ''}">${core.formatMoney(current.get(a.id))}</span>
      </button>`).join('')}
    <button class="btn" data-action="new-account">Nova conta</button>
    ${state.accounts.length > 1 ? '<button class="btn secondary" data-action="new-transfer">Transferir entre contas</button>' : ''}

    <h3 class="section-title" style="margin-top:26px">Cartões de crédito</h3>
    ${best && state.cards.length > 1 ? `<div class="card hint">💡 Melhor cartão para comprar hoje: <strong>${esc(best.card.name)}</strong>
      <span class="muted small">(${best.days} dias até pagar, vence ${core.formatDate(best.due)})</span></div>` : ''}
    ${state.cards.map(cardTile).join('') || `<section class="card">${emptyState('💳', 'Cadastre seus cartões para acompanhar faturas, limite e parcelas.')}</section>`}
    <button class="btn" data-action="new-card">Novo cartão</button>`;
}

function budgetRow(s) {
  const pct = Math.min(100, Math.round(s.ratio * 100));
  const restText = s.remaining >= 0
    ? `Resta ${core.formatMoney(s.remaining)}`
    : `Passou ${core.formatMoney(-s.remaining)}`;
  return `<div class="budget-row">
    <div class="top"><span>${esc(s.category.icon)} ${esc(s.category.name)}</span>
      <strong>${Math.round(s.ratio * 100)}%</strong></div>
    <div class="bar ${s.level}"><span style="width:${pct}%"></span></div>
    <div class="bottom"><span>${core.formatMoney(s.spent)} de ${core.formatMoney(s.limit)}</span>
      <span class="${s.level === 'over' ? 'expense' : ''}">${restText}</span></div></div>`;
}

// Status do planejamento do mês (ou null se não houver).
function planStatus(month = state.month) {
  const plan = planFor(month);
  if (!plan) return null;
  const expenses = core.planExpenses(state.transactions, state.cards, month, plan.cardMode);
  const status = core.budgetStatus(expenses, state.categories, core.planBudgets(plan));
  return { plan, expenses, status, totals: core.planTotals(plan) };
}

function viewBudget() {
  const ps = planStatus();
  const prev = planFor(core.shiftMonth(state.month, -1));
  if (!ps) {
    return `<section class="card">${emptyState('🎯', `Nenhum planejamento para ${esc(core.monthLabel(state.month).toLowerCase())}.<br>Diga quanto ganha, quanto quer guardar e quanto pode gastar em cada categoria.`)}
      <button class="btn" data-action="plan-new">Definir planejamento</button>
      ${prev ? '<button class="btn secondary" data-action="plan-copy">Copiar do mês anterior</button>' : ''}</section>`;
  }
  const { plan, expenses, status, totals } = ps;
  const actualIncome = core.summarize(monthTx()).income;
  const spentPlanned = status.reduce((s, x) => s + x.spent, 0);
  const unplanned = core.unplannedSpending(expenses, state.categories, plan);
  const unplannedTotal = unplanned.reduce((s, r) => s + r.total, 0);
  const totalSpent = spentPlanned + unplannedTotal;
  const left = totals.limitsTotal - totalSpent;
  return `
    <section class="hero">
      <div class="label">Gasto no mês</div>
      <div class="big">${core.formatMoney(totalSpent)}</div>
      <div class="split">
        <div><small>Gastos planejados</small><strong>${core.formatMoney(totals.limitsTotal)}</strong></div>
        <div><small>${left >= 0 ? 'Ainda pode gastar' : 'Acima do planejado'}</small><strong>${core.formatMoney(Math.abs(left))}</strong></div>
      </div>
    </section>
    <section class="card stats four">
      <div><small>Renda planejada</small><strong>${core.formatMoney(totals.income)}</strong></div>
      <div><small>Receitas do mês</small><strong class="income">${core.formatMoney(actualIncome)}</strong></div>
      <div><small>Balanço planejado</small><strong class="${totals.plannedBalance < 0 ? 'expense' : ''}">${core.formatMoney(totals.plannedBalance)}</strong></div>
      <div><small>Economia planejada</small><strong>${String(totals.plannedSavingsPct).replace('.', ',')}%</strong></div>
    </section>
    <section class="card"><h3>Por categoria</h3>
      ${status.length ? status.map(budgetRow).join('') : '<p class="muted small">Nenhuma categoria com limite.</p>'}</section>
    ${unplanned.length ? `<section class="card"><h3>Fora do planejamento</h3>
      ${unplanned.map((r) => `<div class="limit-row"><label>${esc(r.icon)} ${esc(r.name)}</label><strong class="expense">${core.formatMoney(r.total)}</strong></div>`).join('')}
      <p class="muted small">Gastos em categorias sem limite. Edite o planejamento para incluí-las.</p></section>` : ''}
    <p class="muted small" style="margin:0 4px 12px">Compras no cartão contam ${plan.cardMode === 'invoice' ? 'pela data de vencimento da fatura' : 'pela data da compra'}.</p>
    <button class="btn" data-action="plan-edit">Editar planejamento</button>
    <button class="btn danger" data-action="plan-delete">Excluir planejamento deste mês</button>`;
}

function viewSettings() {
  const item = (action, emoji, title, sub) => `<button class="menu-item" data-action="${action}">
    <span class="e">${emoji}</span><div>${title}<small>${sub}</small></div><span class="muted">›</span></button>`;
  return `
    <section class="card">
      ${item('categories', '🏷️', 'Categorias', 'Criar ou remover categorias')}
      ${item('plan-edit', '🎯', 'Planejamento do mês', 'Renda, meta de economia e limites por categoria')}
      ${item('reports', '📊', 'Relatórios', 'Por categoria, por dia, mensal e por tag')}
      ${item('goals', '🏆', 'Objetivos', 'Metas de economia com valor e prazo')}
      ${item('bosses', '⚔️', 'Chefões (dívidas)', 'Derrote empréstimos, consignados e faturas atrasadas')}
      ${item('reminders', '🔔', 'Lembretes', `Contas que vencem em ${state.reminders.days ? `até ${state.reminders.days} dia(s)` : 'no dia'}${state.reminders.notify ? ' · notificações ligadas' : ''}`)}
    </section>
    <section class="card"><h3>Aparência</h3>
      <div class="segmented three theme-choice" role="group" aria-label="Tema">
        ${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, label]) =>
          `<button type="button" data-theme-set="${v}" class="${currentTheme() === v ? 'on transfer-on' : ''}" aria-pressed="${currentTheme() === v}">${label}</button>`).join('')}
      </div>
      <p class="muted small" style="margin:8px 0 0">${currentTheme() === 'auto' ? 'Segue o modo claro ou escuro do aparelho.' : 'Vale só para este aparelho.'}</p>
    </section>
    <section class="card"><h3>Sincronização</h3>
      ${item('sync', '☁️', 'Google Drive', syncSubtitle())}
    </section>
    <section class="card"><h3>Extratos e planilhas</h3>
      ${item('import-statement', '📥', 'Importar extrato', 'Arquivo CSV ou OFX baixado do banco')}
      ${item('export-csv', '📤', 'Exportar lançamentos (CSV)', 'Abre no Excel ou no Google Planilhas')}
      <input type="file" id="statement-file" accept=".csv,.ofx,.qfx,.txt,text/csv" hidden>
    </section>
    <section class="card"><h3>Backup</h3>
      ${item('export', '💾', 'Exportar backup', 'Salva um arquivo com todos os seus dados')}
      ${item('import', '📂', 'Importar backup', 'Substitui os dados atuais pelos do arquivo')}
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </section>
    <section class="card">
      ${item('reset', '🗑️', 'Apagar todos os dados', 'Não dá para desfazer')}
    </section>
    <p class="muted small" style="text-align:center">${state.transactions.length} lançamento(s) em ${state.accounts.length} conta(s) neste aparelho.<br>Os dados não saem do seu celular.</p>`;
}

// ---- Painel inferior (sheet) --------------------------------------------

let lastFocus = null;
function openSheet(title, html) {
  if ($('#sheet').hidden) lastFocus = document.activeElement;
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheet-backdrop').hidden = false;
  $('#sheet').scrollTop = 0;
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheet-backdrop').hidden = true;
  document.body.style.overflow = '';
  lastFocus?.focus?.();
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, msg.length > 60 ? 6000 : 2400);
}

function centsToInput(cents) {
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const accountOptions = (selected) => state.accounts.map((a) =>
  `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(a.icon)} ${esc(a.name)}</option>`).join('');

const PAID_LABEL = { expense: 'Já foi pago', income: 'Já foi recebido', transfer: 'Já foi feita' };

// ---- Formulário de lançamento ------------------------------------------

function openTransactionForm(existing, preset = {}) {
  if (existing?.type === 'invoice') return openInvoicePaymentDetail(existing);
  const today = core.todayISO();
  const defaultDate = state.month === core.monthKey(today) ? today : `${state.month}-01`;
  const form = existing ? { ...existing } : {
    type: 'expense', amount: 0, description: '', categoryId: '',
    accountId: state.accounts[0].id, toAccountId: state.accounts[1]?.id || '',
    date: defaultDate, paid: defaultDate <= today, ...preset,
  };
  let paidTouched = !!existing;
  const isSeries = !!existing?.seriesId;

  const catsHtml = () => state.categories
    .filter((c) => c.type === form.type)
    .map((c) => `<button type="button" data-cat="${esc(c.id)}" class="${form.categoryId === c.id ? 'on' : ''}">
      <span class="e">${esc(c.icon)}</span>${esc(c.name)}</button>`).join('');

  const tagSuggest = core.allTags(state.transactions).slice(0, 8);
  const title = existing ? 'Editar lançamento' : 'Novo lançamento';
  openSheet(title, `
    <form id="tx-form" novalidate>
      <div class="field"><div class="segmented three">
        <button type="button" data-type="expense">Despesa</button>
        <button type="button" data-type="income">Receita</button>
        <button type="button" data-type="transfer">Transferência</button>
      </div></div>
      <div class="field"><label for="f-amount" id="f-amount-label">Valor (R$)</label>
        <input id="f-amount" class="amount-input" inputmode="decimal" placeholder="0,00" autocomplete="off"
          value="${form.amount ? centsToInput(form.amount) : ''}"></div>
      <div class="field"><label for="f-desc">Descrição</label>
        <input id="f-desc" type="text" maxlength="80" placeholder="Ex.: Aluguel, padaria, salário" value="${esc(form.description)}"></div>
      <div class="field" id="f-cat-field"><label>Categoria</label><div class="cat-grid" id="cat-grid"></div>
        <div class="debt-hint" id="f-debt-hint" hidden>⚔️ É uma dívida parcelada (empréstimo, consignado, acordo)?
          <button type="button" class="chip" id="f-to-arena">Cadastrar na Arena</button>
          <small>Na Arena ela vira um chefão: as parcelas são criadas sozinhas e cada pagamento tira vida dele. Aqui você registra só este pagamento.</small></div></div>
      <div class="field"><label for="f-tags">Tags <span class="muted small">(opcional, separe por vírgula)</span></label>
        <input id="f-tags" type="text" maxlength="120" placeholder="Ex.: viagem, trabalho" autocomplete="off" value="${esc((form.tags || []).join(', '))}">
        ${tagSuggest.length ? `<div class="tag-suggest">${tagSuggest.map((x) => `<button type="button" class="chip" data-add-tag="${esc(x.tag)}">#${esc(x.tag)}</button>`).join('')}</div>` : ''}</div>
      <div class="row2">
        <div class="field"><label for="f-account" id="f-account-label">Conta</label>
          <select id="f-account"></select></div>
        <div class="field" id="f-to-field"><label for="f-to">Para a conta</label>
          <select id="f-to"><option value="">Escolha…</option>${accountOptions(form.toAccountId)}</select></div>
      </div>
      <div class="row2">
        <div class="field"><label for="f-date">Data</label>
          <input id="f-date" type="date" value="${esc(form.date)}"></div>
        <div class="field" id="f-paid-field"><label>&nbsp;</label>
          <label class="switch"><input type="checkbox" id="f-paid" ${form.paid ? 'checked' : ''}>
            <span id="f-paid-label">${PAID_LABEL[form.type]}</span></label></div>
      </div>
      ${existing ? (isSeries ? `<p class="muted small">Faz parte de uma série (${esc(core.seriesLabel(existing))}). As alterações valem só para este lançamento.</p>` : '') : `
      <div class="field"><label for="f-repeat">Repetição</label>
        <div class="row2">
          <select id="f-repeat">
            <option value="once">Não repete</option>
            <option value="installments">Parcelado</option>
            <option value="monthly">Fixo todo mês</option>
          </select>
          <input id="f-count" type="number" min="2" max="120" value="2" inputmode="numeric" aria-label="Quantidade de meses" hidden>
        </div>
        <p class="muted small" id="f-repeat-hint"></p></div>`}
      <div class="errors" id="f-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${existing ? `<button class="btn danger" type="button" id="f-delete">Excluir lançamento</button>
        ${isSeries ? '<button class="btn danger" type="button" id="f-delete-next">Excluir este e os próximos da série</button>' : ''}` : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);

  const formEl = $('#tx-form');

  function refreshType() {
    formEl.querySelectorAll('[data-type]').forEach((b) => {
      b.className = b.dataset.type === form.type ? `on ${form.type}-on` : '';
    });
    const transfer = form.type === 'transfer';
    $('#f-cat-field').hidden = transfer;
    $('#f-to-field').hidden = !transfer;
    $('#f-account-label').textContent = transfer ? 'Da conta' : form.type === 'expense' && state.cards.length ? 'Conta ou cartão' : 'Conta';
    $('#f-paid-label').textContent = PAID_LABEL[form.type];
    $('#cat-grid').innerHTML = catsHtml();
    refreshDebtHint();
    // Só despesas podem ir para o cartão de crédito.
    const sel = $('#f-account');
    const current = sel.value || (form.cardId ? `card:${form.cardId}` : form.accountId);
    const canCard = form.type === 'expense' && state.cards.length;
    sel.innerHTML = canCard
      ? `<optgroup label="Contas">${accountOptions()}</optgroup><optgroup label="Cartões de crédito">${state.cards.map((c) =>
        `<option value="card:${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</optgroup>`
      : accountOptions();
    sel.value = current;
    if (sel.selectedIndex < 0) sel.value = state.accounts[0].id;
    refreshCard();
    refreshRepeat();
  }

  // Categoria "Dívidas" num lançamento avulso: sugere cadastrar o chefão.
  function refreshDebtHint() {
    $('#f-debt-hint').hidden = !(form.type === 'expense' && form.categoryId === core.DEBT_CATEGORY_ID && !existing?.debtId);
  }

  // Compra no cartão: não tem "pago/pendente" (quem paga é a fatura) e
  // mostra em qual fatura a compra vai cair.
  function refreshCard() {
    const value = $('#f-account').value;
    const card = value.startsWith('card:') ? state.cards.find((c) => `card:${c.id}` === value) : null;
    $('#f-paid-field').hidden = !!card;
    let hint = $('#f-card-hint');
    if (!hint) {
      hint = document.createElement('p');
      hint.id = 'f-card-hint';
      hint.className = 'muted small';
      $('#f-account').closest('.row2').after(hint);
    }
    const date = $('#f-date').value;
    if (card && date) {
      const key = core.invoiceKeyFor(card, date);
      const { due } = core.invoiceDates(card, key);
      hint.textContent = `Entra na fatura de ${core.monthLabel(key).toLowerCase()} (vence ${core.formatDate(due)}).`;
    } else hint.textContent = '';
  }

  function refreshRepeat() {
    const sel = $('#f-repeat');
    if (!sel) return;
    const count = $('#f-count');
    count.hidden = sel.value === 'once';
    const n = Math.max(2, Math.min(120, parseInt(count.value, 10) || 2));
    const amount = core.parseAmount($('#f-amount').value);
    const hint = $('#f-repeat-hint');
    $('#f-amount-label').textContent = sel.value === 'installments' ? 'Valor total (R$)' : 'Valor (R$)';
    if (sel.value === 'once' || !Number.isFinite(amount) || amount <= 0) { hint.textContent = sel.value === 'installments' ? 'Informe o valor total e o número de parcelas.' : ''; return; }
    if (sel.value === 'installments') {
      const parts = core.splitInstallments(amount, n);
      hint.textContent = `${n}x de ${core.formatMoney(parts[parts.length - 1])}${parts[0] !== parts[1] ? ` (1ª de ${core.formatMoney(parts[0])})` : ''}, uma por mês.`;
    } else {
      hint.textContent = `${core.formatMoney(amount)} por mês durante ${n} meses (total ${core.formatMoney(amount * n)}).`;
    }
  }

  refreshType();
  if (!existing) setTimeout(() => $('#f-amount').focus(), 60);

  formEl.addEventListener('input', (e) => {
    if (['f-amount', 'f-count', 'f-repeat'].includes(e.target.id)) refreshRepeat();
    if (e.target.id === 'f-paid') paidTouched = true;
    if (e.target.id === 'f-date' && !paidTouched) $('#f-paid').checked = e.target.value <= core.todayISO();
    if (e.target.id === 'f-date') refreshCard();
  });
  formEl.addEventListener('change', (e) => {
    if (e.target.id === 'f-account') refreshCard();
    if (e.target.id === 'f-repeat') {
      $('#f-count').value = e.target.value === 'monthly' ? 12 : 2;
      refreshRepeat();
    }
  });

  formEl.addEventListener('click', async (e) => {
    const typeBtn = e.target.closest('[data-type]');
    if (typeBtn) {
      form.type = typeBtn.dataset.type;
      const cat = state.categories.find((c) => c.id === form.categoryId);
      if (cat && cat.type !== form.type) form.categoryId = '';
      refreshType();
      return;
    }
    const tagBtn = e.target.closest('[data-add-tag]');
    if (tagBtn) {
      const input = $('#f-tags');
      input.value = core.parseTags(`${input.value},${tagBtn.dataset.addTag}`).join(', ');
      return;
    }
    if (e.target.id === 'f-to-arena') {
      state.view = 'bosses';
      render();
      return openDebtForm(null, { name: $('#f-desc').value.trim(), installmentValue: core.parseAmount($('#f-amount').value) || 0, accountId: $('#f-account').value.startsWith('card:') ? undefined : $('#f-account').value });
    }
    const catBtn = e.target.closest('[data-cat]');
    if (catBtn) {
      form.categoryId = catBtn.dataset.cat;
      $('#cat-grid').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === catBtn));
      refreshDebtHint();
      return;
    }
    if (e.target.id === 'f-delete') {
      if (!confirm('Excluir este lançamento?')) return;
      await db.remove('transactions', existing.id);
      state.transactions = state.transactions.filter((x) => x.id !== existing.id);
      closeSheet(); render(); toast('Lançamento excluído');
    }
    if (e.target.id === 'f-delete-next') {
      const ids = state.transactions
        .filter((x) => x.seriesId === existing.seriesId && x.seriesIndex >= existing.seriesIndex)
        .map((x) => x.id);
      if (!confirm(`Excluir ${ids.length} lançamento(s) desta série (este e os próximos)?`)) return;
      await db.removeMany('transactions', ids);
      state.transactions = state.transactions.filter((x) => !ids.includes(x.id));
      closeSheet(); render(); toast(`${ids.length} lançamento(s) excluído(s)`);
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const transfer = form.type === 'transfer';
    const source = $('#f-account').value;
    const cardId = source.startsWith('card:') ? source.slice(5) : null;
    const record = {
      ...form,
      id: existing?.id || core.uid(),
      createdAt: existing?.createdAt || Date.now(),
      amount: core.parseAmount($('#f-amount').value),
      description: $('#f-desc').value.trim(),
      date: $('#f-date').value,
      accountId: cardId ? null : source,
      cardId,
      toAccountId: transfer ? $('#f-to').value : null,
      categoryId: transfer ? null : form.categoryId,
      tags: core.parseTags($('#f-tags').value),
      paid: cardId ? true : $('#f-paid').checked,
    };
    const errors = core.validateTransaction(record);
    if (errors.length) { $('#f-errors').innerHTML = errors.map(esc).join('<br>'); return; }

    let records = [record];
    if (!existing) {
      const mode = $('#f-repeat').value;
      const count = Math.max(2, Math.min(120, parseInt($('#f-count').value, 10) || 2));
      records = core.buildSeries(record, mode, count);
      if (cardId) records.forEach((r) => { r.paid = true; });
    }
    await db.putMany('transactions', records);
    const ids = new Set(records.map((r) => r.id));
    state.transactions = state.transactions.filter((x) => !ids.has(x.id)).concat(records);
    state.month = core.monthKey(record.date);
    closeSheet(); render();
    toast(existing ? 'Lançamento atualizado' : records.length > 1 ? `${records.length} lançamentos criados` : 'Lançamento salvo');
  });
}

async function togglePaid(id) {
  const t = state.transactions.find((x) => x.id === id);
  if (!t) return;
  const debt = t.debtId && state.debts.find((d) => d.id === t.debtId);
  const before = debt && core.debtStatus(debt, state.transactions);
  t.paid = !t.paid;
  await db.put('transactions', t);
  render();
  if (debt && t.paid) return afterHit(debt, before, t.amount);
  toast(t.paid ? (t.type === 'income' ? 'Marcado como recebido' : 'Marcado como pago') : 'Marcado como pendente');
}

// ---- Contas -------------------------------------------------------------

function openAccountForm(existing) {
  const acc = existing ? { ...existing } : {
    name: '', icon: '🏦', initialBalance: 0,
    color: core.ACCOUNT_COLORS[state.accounts.length % core.ACCOUNT_COLORS.length],
  };
  const used = existing ? state.transactions.filter((t) => t.accountId === existing.id || t.toAccountId === existing.id).length : 0;
  openSheet(existing ? 'Editar conta' : 'Nova conta', `
    <form id="acc-form" novalidate>
      <div class="field" style="display:flex;gap:8px">
        <input id="a-icon" type="text" maxlength="4" value="${esc(acc.icon)}" style="width:64px;text-align:center" aria-label="Emoji">
        <input id="a-name" type="text" maxlength="30" placeholder="Ex.: Nubank, Itaú, Poupança" value="${esc(acc.name)}" aria-label="Nome da conta"></div>
      <div class="field"><label for="a-initial">Saldo inicial (R$)</label>
        <input id="a-initial" inputmode="decimal" placeholder="0,00" value="${acc.initialBalance ? centsToInput(acc.initialBalance) : ''}">
        <p class="muted small">Quanto havia na conta antes do primeiro lançamento no app. Pode ser negativo (ex.: -150,00).</p></div>
      <div class="field"><label>Cor</label><div class="colors">
        ${core.ACCOUNT_COLORS.map((c) => `<button type="button" data-color="${c}" class="${c === acc.color ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}
      </div></div>
      <div class="errors" id="a-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${existing ? `<button class="btn danger" type="button" id="a-delete">Excluir conta</button>
        ${used ? `<p class="muted small">Esta conta tem ${used} lançamento(s). Para excluí-la, mova ou exclua esses lançamentos antes.</p>` : ''}` : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);

  const formEl = $('#acc-form');
  if (!existing) setTimeout(() => $('#a-name').focus(), 60);

  formEl.addEventListener('click', async (e) => {
    const color = e.target.closest('[data-color]');
    if (color) {
      acc.color = color.dataset.color;
      formEl.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b === color));
      return;
    }
    if (e.target.id === 'a-delete') {
      if (used) { $('#a-errors').textContent = 'Não dá para excluir uma conta que tem lançamentos.'; return; }
      if (state.accounts.length === 1) { $('#a-errors').textContent = 'É preciso ter pelo menos uma conta.'; return; }
      if (!confirm(`Excluir a conta "${existing.name}"?`)) return;
      await db.remove('accounts', existing.id);
      state.accounts = state.accounts.filter((a) => a.id !== existing.id);
      closeSheet(); render(); toast('Conta excluída');
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#a-name').value.trim();
    if (!name) { $('#a-errors').textContent = 'Dê um nome para a conta.'; $('#a-name').focus(); return; }
    const raw = $('#a-initial').value.trim();
    const initial = raw ? core.parseAmount(raw) : 0;
    if (!Number.isFinite(initial)) { $('#a-errors').textContent = 'Saldo inicial inválido.'; return; }
    const record = {
      ...acc,
      id: existing?.id || `acc-${core.uid()}`,
      createdAt: existing?.createdAt || Date.now(),
      name,
      icon: $('#a-icon').value.trim() || '🏦',
      initialBalance: initial,
    };
    await db.put('accounts', record);
    state.accounts = state.accounts.filter((a) => a.id !== record.id).concat(record)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    closeSheet(); render(); toast(existing ? 'Conta atualizada' : 'Conta criada');
  });
}

// ---- Cartões de crédito -------------------------------------------------

function openCardForm(existing) {
  const card = existing ? { ...existing } : {
    name: '', icon: '💳', limit: 0, closingDay: 1, dueDay: 10,
    payAccountId: state.accounts[0].id,
    color: core.ACCOUNT_COLORS[(state.cards.length + 3) % core.ACCOUNT_COLORS.length],
  };
  const used = existing ? state.transactions.filter((t) => t.cardId === existing.id).length : 0;
  const dayOptions = (sel) => Array.from({ length: 31 }, (_, i) => i + 1)
    .map((d) => `<option value="${d}" ${d === sel ? 'selected' : ''}>Dia ${d}</option>`).join('');
  openSheet(existing ? 'Editar cartão' : 'Novo cartão', `
    <form id="card-form" novalidate>
      <div class="field" style="display:flex;gap:8px">
        <input id="k-icon" type="text" maxlength="4" value="${esc(card.icon)}" style="width:64px;text-align:center" aria-label="Emoji">
        <input id="k-name" type="text" maxlength="30" placeholder="Ex.: Nubank, Itaú Visa" value="${esc(card.name)}" aria-label="Nome do cartão"></div>
      <div class="field"><label for="k-limit">Limite (R$)</label>
        <input id="k-limit" inputmode="decimal" placeholder="0,00" value="${card.limit ? centsToInput(card.limit) : ''}"></div>
      <div class="row2">
        <div class="field"><label for="k-closing">Fecha no</label><select id="k-closing">${dayOptions(card.closingDay)}</select></div>
        <div class="field"><label for="k-due">Vence no</label><select id="k-due">${dayOptions(card.dueDay)}</select></div>
      </div>
      <p class="muted small" style="margin-top:-6px">Compras feitas no dia do fechamento ou depois entram na fatura do mês seguinte.</p>
      <div class="field"><label for="k-account">Fatura paga pela conta</label>
        <select id="k-account">${accountOptions(card.payAccountId)}</select></div>
      <div class="field"><label>Cor</label><div class="colors">
        ${core.ACCOUNT_COLORS.map((c) => `<button type="button" data-color="${c}" class="${c === card.color ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}
      </div></div>
      <div class="errors" id="k-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${existing ? `<button class="btn danger" type="button" id="k-delete">Excluir cartão</button>
        ${used ? `<p class="muted small">Este cartão tem ${used} lançamento(s). Para excluí-lo, exclua esses lançamentos antes.</p>` : ''}` : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);

  const formEl = $('#card-form');
  if (!existing) setTimeout(() => $('#k-name').focus(), 60);

  formEl.addEventListener('click', async (e) => {
    const color = e.target.closest('[data-color]');
    if (color) {
      card.color = color.dataset.color;
      formEl.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b === color));
      return;
    }
    if (e.target.id === 'k-delete') {
      if (used) { $('#k-errors').textContent = 'Não dá para excluir um cartão que tem lançamentos.'; return; }
      if (!confirm(`Excluir o cartão "${existing.name}"?`)) return;
      await db.remove('cards', existing.id);
      state.cards = state.cards.filter((c) => c.id !== existing.id);
      closeSheet(); render(); toast('Cartão excluído');
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#k-name').value.trim();
    if (!name) { $('#k-errors').textContent = 'Dê um nome para o cartão.'; $('#k-name').focus(); return; }
    const raw = $('#k-limit').value.trim();
    const limit = raw ? core.parseAmount(raw) : 0;
    if (!Number.isFinite(limit) || limit < 0) { $('#k-errors').textContent = 'Limite inválido.'; return; }
    const record = {
      ...card,
      id: existing?.id || `card-${core.uid()}`,
      createdAt: existing?.createdAt || Date.now(),
      name,
      icon: $('#k-icon').value.trim() || '💳',
      limit,
      closingDay: Number($('#k-closing').value),
      dueDay: Number($('#k-due').value),
      payAccountId: $('#k-account').value,
    };
    await db.put('cards', record);
    state.cards = state.cards.filter((c) => c.id !== record.id).concat(record)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    closeSheet(); render(); toast(existing ? 'Cartão atualizado' : 'Cartão criado');
  });
}

const STATUS_CLASS = { open: '', closed: 'warn', paid: 'income', overdue: 'expense', empty: '' };

// Fatura de um cartão, com navegação entre meses.
function openCardSheet(cardId, key) {
  const card = cardById(cardId);
  const today = core.todayISO();
  key = key || core.invoiceKeyFor(card, today);
  const inv = core.invoiceInfo(card, state.transactions, key, today);
  const usage = core.cardUsage(card, state.transactions);
  const pct = Math.min(100, Math.round(usage.ratio * 100));
  openSheet(`${card.icon} ${card.name}`, `<div id="card-sheet">
    <div class="invoice-nav">
      <button class="icon-btn" data-inv="${core.shiftMonth(key, -1)}" aria-label="Fatura anterior">‹</button>
      <div><strong>Fatura de ${esc(core.monthLabel(key).toLowerCase())}</strong>
        <span class="badge ${STATUS_CLASS[inv.status]}">${core.INVOICE_STATUS[inv.status]}</span></div>
      <button class="icon-btn" data-inv="${core.shiftMonth(key, 1)}" aria-label="Próxima fatura">›</button>
    </div>
    <div class="invoice-total">
      <div><small>Total da fatura</small><strong>${core.formatMoney(inv.total)}</strong></div>
      <div><small>Fecha em</small><strong>${core.formatDate(inv.closing)}</strong></div>
      <div><small>Vence em</small><strong>${core.formatDate(inv.due)}</strong></div>
    </div>
    ${inv.paid ? `<p class="small">Pago: <strong class="income">${core.formatMoney(inv.paid)}</strong>${inv.remaining ? ` · falta <strong class="expense">${core.formatMoney(inv.remaining)}</strong>` : ''}</p>` : ''}
    ${inv.remaining ? `<button class="btn" type="button" data-pay-invoice>Pagar fatura (${core.formatMoney(inv.remaining)})</button>` : ''}
    <button class="btn secondary" type="button" data-card-expense>Adicionar despesa neste cartão</button>
    ${usage.limit ? `<div style="margin:18px 0 6px" class="small"><div class="bar ${usage.ratio >= 1 ? 'over' : usage.ratio >= 0.8 ? 'warn' : ''}"><span style="width:${pct}%"></span></div>
      <div class="bottom muted" style="display:flex;justify-content:space-between;margin-top:4px"><span>Limite usado ${core.formatMoney(usage.used)} de ${core.formatMoney(usage.limit)}</span><span>Disponível ${core.formatMoney(usage.available)}</span></div></div>` : ''}
    <h3 class="small muted" style="margin-top:18px">Compras nesta fatura (${inv.purchases.length})</h3>
    ${inv.purchases.length ? `<div class="tx-list" style="box-shadow:none;border:1px solid var(--line)">${inv.purchases.map(txRow).join('')}</div>`
      : '<p class="muted small">Nenhuma compra nesta fatura.</p>'}
    ${inv.payments.length ? `<h3 class="small muted" style="margin-top:18px">Pagamentos</h3>
      <div class="tx-list" style="box-shadow:none;border:1px solid var(--line)">${inv.payments.map(txRow).join('')}</div>` : ''}
    <button class="btn secondary" type="button" data-edit-card style="margin-top:18px">Editar cartão</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
  </div>`);

  $('#card-sheet').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-inv]');
    if (nav) return openCardSheet(cardId, nav.dataset.inv);
    if (e.target.closest('[data-pay-invoice]')) return openPayInvoice(card, key);
    if (e.target.closest('[data-card-expense]')) {
      return openTransactionForm(null, { type: 'expense', cardId: card.id, accountId: null, paid: true });
    }
    if (e.target.closest('[data-edit-card]')) return openCardForm(card);
    const edit = e.target.closest('[data-edit]');
    if (edit) return openTransactionForm(state.transactions.find((t) => t.id === edit.dataset.edit));
  });
}

function openPayInvoice(card, key) {
  const today = core.todayISO();
  const inv = core.invoiceInfo(card, state.transactions, key, today);
  openSheet(`Pagar fatura · ${card.name}`, `
    <form id="pay-form" novalidate>
      <p class="muted small" style="margin-top:-8px">Fatura de ${esc(core.monthLabel(key).toLowerCase())}, vence ${core.formatDate(inv.due)}. Você pode pagar o total ou só uma parte.</p>
      <div class="field"><label for="p-amount">Valor pago (R$)</label>
        <input id="p-amount" class="amount-input" inputmode="decimal" value="${centsToInput(inv.remaining)}"></div>
      <div class="row2">
        <div class="field"><label for="p-account">Pago com a conta</label>
          <select id="p-account">${accountOptions(card.payAccountId)}</select></div>
        <div class="field"><label for="p-date">Data</label>
          <input id="p-date" type="date" value="${today}"></div>
      </div>
      <div class="errors" id="p-errors"></div>
      <button class="btn" type="submit">Confirmar pagamento</button>
      <button class="btn secondary" type="button" id="p-back">Voltar</button>
    </form>`);
  $('#p-back').addEventListener('click', () => openCardSheet(card.id, key));
  $('#pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const record = {
      id: core.uid(), createdAt: Date.now(), type: 'invoice', paid: true,
      amount: core.parseAmount($('#p-amount').value),
      accountId: $('#p-account').value, cardId: card.id, invoiceKey: key,
      date: $('#p-date').value, description: `Fatura ${card.name}`,
    };
    const errors = core.validateTransaction(record);
    if (errors.length) { $('#p-errors').innerHTML = errors.map(esc).join('<br>'); return; }
    await db.put('transactions', record);
    state.transactions.push(record);
    render();
    openCardSheet(card.id, key);
    toast('Pagamento registrado');
  });
}

function openInvoicePaymentDetail(t) {
  const card = cardById(t.cardId);
  openSheet('Pagamento de fatura', `
    <div class="invoice-total">
      <div><small>Valor</small><strong>${core.formatMoney(t.amount)}</strong></div>
      <div><small>Data</small><strong>${core.formatDate(t.date)}</strong></div>
      <div><small>Conta</small><strong>${esc(accById(t.accountId).name)}</strong></div>
    </div>
    <p class="small">Fatura de ${esc(core.monthLabel(t.invoiceKey).toLowerCase())} do cartão ${esc(card.icon)} ${esc(card.name)}.</p>
    <button class="btn secondary" type="button" id="ip-open">Ver fatura</button>
    <button class="btn danger" type="button" id="ip-delete">Excluir pagamento</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>`);
  $('#ip-open').addEventListener('click', () => openCardSheet(t.cardId, t.invoiceKey));
  $('#ip-delete').addEventListener('click', async () => {
    if (!confirm('Excluir este pagamento? A fatura volta a ficar em aberto.')) return;
    await db.remove('transactions', t.id);
    state.transactions = state.transactions.filter((x) => x.id !== t.id);
    closeSheet(); render(); toast('Pagamento excluído');
  });
}

// ---- Orçamento e categorias ---------------------------------------------

async function savePlan(plan) {
  await db.put('plans', plan);
  state.plans.set(plan.month, plan);
}

// Assistente do planejamento em 3 passos:
// 1) renda + % de economia → orçamento; 2) limites por categoria; 3) cartão.
function openPlanWizard(month, draft, step = 1) {
  const existing = planFor(month);
  const plan = draft || structuredClone(existing || {
    ...core.emptyPlan(month),
    income: core.summarize(core.byMonth(state.transactions, month)).income || core.averageIncome(state.transactions, month),
  });
  const title = `Planejamento · ${core.monthLabel(month)}`;
  const steps = ['Renda', 'Categorias', 'Cartão'];
  const crumbs = `<div class="steps">${steps.map((s, i) =>
    `<span class="${i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>`;

  if (step === 1) {
    openSheet(title, `${crumbs}
      <form id="plan-form" novalidate>
        <div class="field"><label for="w-income">Quanto você ganha por mês? (R$)</label>
          <input id="w-income" class="amount-input" inputmode="decimal" placeholder="0,00" value="${plan.income ? centsToInput(plan.income) : ''}"></div>
        <div class="field"><label for="w-pct">Quanto quer economizar por mês? (%)</label>
          <input id="w-pct" type="number" min="0" max="100" step="1" inputmode="numeric" value="${plan.savingsPct}"></div>
        <div class="plan-result" id="w-result"></div>
        <div class="errors" id="w-errors"></div>
        <button class="btn" type="submit">Continuar</button>
        <button class="btn secondary" type="button" data-close>Cancelar</button>
      </form>`);
    const update = () => {
      plan.income = core.parseAmount($('#w-income').value) || 0;
      plan.savingsPct = Math.min(100, Math.max(0, parseInt($('#w-pct').value, 10) || 0));
      const t = core.planTotals(plan);
      $('#w-result').innerHTML = `<small>Seu orçamento mensal de gastos será</small><strong>${core.formatMoney(t.budget)}</strong>
        <small>e você vai economizar</small><strong class="income">${core.formatMoney(t.savings)}</strong>`;
    };
    update();
    $('#plan-form').addEventListener('input', update);
    $('#plan-form').addEventListener('submit', (e) => {
      e.preventDefault();
      update();
      if (plan.income <= 0) { $('#w-errors').textContent = 'Informe quanto você ganha por mês.'; return; }
      openPlanWizard(month, plan, 2);
    });
    return;
  }

  if (step === 2) {
    const cats = state.categories.filter((c) => c.type === 'expense');
    // Sugestão: quanto foi gasto em cada categoria no mês anterior.
    const lastMonth = core.expensesByCategory(core.byMonth(state.transactions, core.shiftMonth(month, -1)), state.categories);
    const last = new Map(lastMonth.map((r) => [r.categoryId, r.total]));
    openSheet(title, `${crumbs}
      <div class="plan-result sticky" id="w-total"></div>
      <form id="plan-form" novalidate>
        <p class="muted small">Preencha o limite de gastos de cada categoria. Deixe em branco a que não quiser planejar.</p>
        ${cats.map((c) => `<div class="limit-row">
          <label for="w-${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}
            ${last.get(c.id) ? `<small class="muted">mês passado: ${core.formatMoney(last.get(c.id))}</small>` : ''}</label>
          <input id="w-${esc(c.id)}" data-limit="${esc(c.id)}" inputmode="decimal" placeholder="Sem limite"
            value="${plan.limits[c.id] ? centsToInput(plan.limits[c.id]) : ''}"></div>`).join('')}
        <div class="errors" id="w-errors"></div>
        <button class="btn" type="submit" style="margin-top:14px">Continuar</button>
        <button class="btn secondary" type="button" id="w-back">Voltar</button>
      </form>`);
    const update = () => {
      const limits = {};
      for (const input of document.querySelectorAll('[data-limit]')) {
        const v = core.parseAmount(input.value);
        if (Number.isFinite(v) && v > 0) limits[input.dataset.limit] = v;
      }
      plan.limits = limits;
      const t = core.planTotals(plan);
      const pct = t.budget ? Math.min(100, Math.round((t.limitsTotal / t.budget) * 100)) : 0;
      $('#w-total').innerHTML = `<div class="row-between"><small>Total categorizado</small><strong>${core.formatMoney(t.limitsTotal)} de ${core.formatMoney(t.budget)}</strong></div>
        <div class="bar ${t.uncategorized < 0 ? 'over' : ''}"><span style="width:${pct}%"></span></div>
        <small class="${t.uncategorized < 0 ? 'expense' : 'muted'}">${t.uncategorized >= 0
          ? `${core.formatMoney(t.uncategorized)} sem categoria`
          : `${core.formatMoney(-t.uncategorized)} acima do orçamento (sua economia fica menor)`}</small>`;
    };
    update();
    $('#plan-form').addEventListener('input', update);
    $('#w-back').addEventListener('click', () => { update(); openPlanWizard(month, plan, 1); });
    $('#plan-form').addEventListener('submit', (e) => {
      e.preventDefault();
      update();
      if (!Object.keys(plan.limits).length) { $('#w-errors').textContent = 'Defina o limite de pelo menos uma categoria.'; return; }
      openPlanWizard(month, plan, 3);
    });
    return;
  }

  // Passo 3
  const option = (value, titleText, text) => `<label class="choice ${plan.cardMode === value ? 'on' : ''}">
    <input type="radio" name="w-card" value="${value}" ${plan.cardMode === value ? 'checked' : ''}>
    <span><strong>${titleText}</strong><small>${text}</small></span></label>`;
  openSheet(title, `${crumbs}
    <form id="plan-form" novalidate>
      <p class="small">Como contar as compras feitas no cartão de crédito?</p>
      ${option('purchase', 'Pela data da compra', 'A compra entra no planejamento do mês em que foi feita.')}
      ${option('invoice', 'Pela data da fatura', 'A compra entra no planejamento do mês em que a fatura vence.')}
      <button class="btn" type="submit" style="margin-top:14px">${existing ? 'Salvar planejamento' : 'Criar planejamento'}</button>
      <button class="btn secondary" type="button" id="w-back">Voltar</button>
    </form>`);
  $('#plan-form').addEventListener('change', (e) => {
    plan.cardMode = e.target.value;
    document.querySelectorAll('.choice').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
  });
  $('#w-back').addEventListener('click', () => openPlanWizard(month, plan, 2));
  $('#plan-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await savePlan({ ...plan, month });
    state.month = month;
    state.view = 'budget';
    render();
    openSheet('Tudo pronto! 🎉', `<p>Seu planejamento de ${esc(core.monthLabel(month).toLowerCase())} foi ${existing ? 'atualizado' : 'criado'}.</p>
      <p class="muted small">Quando uma categoria passar de 80% do limite, ela aparece em "Atenção ao orçamento" na tela inicial.</p>
      <button class="btn" type="button" data-close>Ver planejamento</button>`);
  });
}

async function copyPreviousPlan() {
  const prev = planFor(core.shiftMonth(state.month, -1));
  if (!prev) return;
  await savePlan({ ...structuredClone(prev), month: state.month });
  render();
  toast('Planejamento copiado do mês anterior');
}

function openCategories() {
  const list = (type) => state.categories.filter((c) => c.type === type).map((c) => `
    <div class="limit-row"><label>${esc(c.icon)} ${esc(c.name)}</label>
      <button class="chip" data-del-cat="${esc(c.id)}" aria-label="Remover ${esc(c.name)}">Remover</button></div>`).join('');
  openSheet('Categorias', `<div id="cat-sheet">
    <h3 class="small muted">Despesas</h3>${list('expense')}
    <h3 class="small muted" style="margin-top:18px">Receitas</h3>${list('income')}
    <form id="cat-form" style="margin-top:20px">
      <h3 class="small">Nova categoria</h3>
      <div class="field"><div class="segmented" id="cat-type">
        <button type="button" data-ctype="expense" class="on expense-on">Despesa</button>
        <button type="button" data-ctype="income">Receita</button></div></div>
      <div class="field" style="display:flex;gap:8px">
        <input id="c-icon" type="text" maxlength="4" placeholder="🙂" style="width:64px;text-align:center" aria-label="Emoji">
        <input id="c-name" type="text" maxlength="30" placeholder="Nome da categoria" aria-label="Nome"></div>
      <button class="btn" type="submit">Adicionar</button>
      <button class="btn secondary" type="button" data-close>Fechar</button>
    </form></div>`);

  let ctype = 'expense';
  // O listener fica no #cat-sheet, que é recriado a cada abertura (não acumula).
  $('#cat-sheet').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-ctype]');
    if (t) {
      ctype = t.dataset.ctype;
      document.querySelectorAll('[data-ctype]').forEach((b) => {
        b.className = b.dataset.ctype === ctype ? `on ${ctype}-on` : '';
      });
      return;
    }
    const del = e.target.closest('[data-del-cat]');
    if (del) {
      const id = del.dataset.delCat;
      const used = state.transactions.some((x) => x.categoryId === id);
      if (used && !confirm('Há lançamentos nesta categoria. Eles continuarão salvos, mas aparecerão como "Sem categoria". Remover mesmo assim?')) return;
      await db.remove('categories', id);
      state.categories = state.categories.filter((c) => c.id !== id);
      openCategories(); render();
    }
  });

  $('#cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#c-name').value.trim();
    if (!name) { $('#c-name').focus(); return; }
    const palette = ['#5b6cf0', '#e8833a', '#3a9be8', '#e0506b', '#a35be0', '#c9a227', '#2e9d6a', '#4f8f3a'];
    const cat = {
      id: `cat-${core.uid()}`, name, type: ctype,
      icon: $('#c-icon').value.trim() || '🏷️',
      color: palette[state.categories.length % palette.length],
    };
    await db.put('categories', cat);
    state.categories.push(cat);
    openCategories(); render(); toast('Categoria criada');
  });
}

// ---- Objetivos ----------------------------------------------------------

function goalSubtitle(g, p) {
  if (p.status === 'done') return '🎉 Objetivo alcançado!';
  if (p.status === 'late') return `O prazo passou · faltam ${core.formatMoney(p.remaining)}`;
  if (g.deadline) return `Faltam ${core.formatMoney(p.remaining)} · guarde ${core.formatMoney(p.perMonth)} por mês (${p.monthsLeft} ${p.monthsLeft === 1 ? 'mês' : 'meses'})`;
  return `Faltam ${core.formatMoney(p.remaining)}`;
}

function goalMini(g) {
  const p = core.goalProgress(g);
  const pct = Math.min(100, Math.round(p.ratio * 100));
  return `<button class="budget-row goal-mini" data-goal="${esc(g.id)}">
    <div class="top"><span>${esc(g.icon)} ${esc(g.name)}</span><strong>${pct}%</strong></div>
    <div class="bar"><span style="width:${pct}%;background:${g.color}"></span></div>
    <div class="bottom"><span>${core.formatMoney(p.saved)} de ${core.formatMoney(p.target)}</span>
      <span class="${p.status === 'late' ? 'expense' : ''}">${g.deadline ? `até ${core.formatDate(g.deadline)}` : 'sem prazo'}</span></div></button>`;
}

function goalCard(g) {
  const p = core.goalProgress(g);
  const pct = Math.min(100, Math.round(p.ratio * 100));
  return `<button class="card credit" data-goal="${esc(g.id)}">
    <div class="credit-head">
      <span class="ico" style="background:${g.color}22">${esc(g.icon)}</span>
      <span class="info"><strong>${esc(g.name)}</strong>
        <span>${g.deadline ? `Até ${core.formatDate(g.deadline)}` : 'Sem prazo'}</span></span>
      <span class="amt ${p.status === 'done' ? 'income' : ''}">${pct}%</span>
    </div>
    <div class="bar"><span style="width:${pct}%;background:${g.color}"></span></div>
    <div class="bottom small muted"><span>${core.formatMoney(p.saved)} de ${core.formatMoney(p.target)}</span></div>
    <div class="small ${p.status === 'late' ? 'expense' : p.status === 'done' ? 'income' : 'muted'}" style="margin-top:4px">${goalSubtitle(g, p)}</div>
  </button>`;
}

function viewGoals() {
  const all = state.goals.map((g) => ({ g, p: core.goalProgress(g) }));
  const saved = all.reduce((s, x) => s + x.p.saved, 0);
  const target = all.reduce((s, x) => s + x.p.target, 0);
  const active = all.filter((x) => x.p.status !== 'done');
  const done = all.filter((x) => x.p.status === 'done');
  return `
    <section class="hero">
      <div class="label">Total guardado nos objetivos</div>
      <div class="big">${core.formatMoney(saved)}</div>
      <div class="split">
        <div><small>Soma das metas</small><strong>${core.formatMoney(target)}</strong></div>
        <div><small>Em andamento</small><strong>${active.length}</strong></div>
      </div>
    </section>
    ${active.map((x) => goalCard(x.g)).join('') || (done.length ? '' : `<section class="card">${emptyState('🏆', 'Crie um objetivo, como "Viagem" ou "Reserva de emergência", e acompanhe quanto já guardou.')}</section>`)}
    <button class="btn" data-action="new-goal">Novo objetivo</button>
    ${done.length ? `<h3 class="section-title" style="margin-top:22px">Alcançados</h3>${done.map((x) => goalCard(x.g)).join('')}` : ''}
    <p class="muted small" style="margin:14px 4px">O que você guarda num objetivo não sai do saldo das contas do app. Se quiser ver esse dinheiro separado, crie uma conta "Reserva" e faça transferências para ela.</p>`;
}

function openGoalForm(existing) {
  const goal = existing ? structuredClone(existing) : {
    name: '', icon: '🏆', target: 0, deadline: '', deposits: [],
    color: core.ACCOUNT_COLORS[(state.goals.length + 4) % core.ACCOUNT_COLORS.length],
  };
  openSheet(existing ? 'Editar objetivo' : 'Novo objetivo', `
    <form id="goal-form" novalidate>
      <div class="field" style="display:flex;gap:8px">
        <input id="g-icon" type="text" maxlength="4" value="${esc(goal.icon)}" style="width:64px;text-align:center" aria-label="Emoji">
        <input id="g-name" type="text" maxlength="40" placeholder="Ex.: Viagem, Reserva de emergência" value="${esc(goal.name)}" aria-label="Nome do objetivo"></div>
      <div class="row2">
        <div class="field"><label for="g-target">Quanto quer juntar (R$)</label>
          <input id="g-target" inputmode="decimal" placeholder="0,00" value="${goal.target ? centsToInput(goal.target) : ''}"></div>
        <div class="field"><label for="g-deadline">Até quando <span class="muted small">(opcional)</span></label>
          <input id="g-deadline" type="date" value="${esc(goal.deadline)}"></div>
      </div>
      ${existing ? '' : `<div class="field"><label for="g-initial">Já tem guardado (R$) <span class="muted small">(opcional)</span></label>
        <input id="g-initial" inputmode="decimal" placeholder="0,00"></div>`}
      <p class="muted small" id="g-hint"></p>
      <div class="field"><label class="switch"><input type="checkbox" id="g-emergency" ${goal.emergency ? 'checked' : ''}>
        <span>🛡️ É a minha reserva de emergência (vira o escudo do herói)</span></label></div>
      <div class="field"><label>Cor</label><div class="colors">
        ${core.ACCOUNT_COLORS.map((c) => `<button type="button" data-color="${c}" class="${c === goal.color ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}
      </div></div>
      <div class="errors" id="g-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${existing ? '<button class="btn danger" type="button" id="g-delete">Excluir objetivo</button>' : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);
  const formEl = $('#goal-form');
  if (!existing) setTimeout(() => $('#g-name').focus(), 60);

  // Mostra quanto precisa guardar por mês enquanto a pessoa digita.
  const hint = () => {
    const target = core.parseAmount($('#g-target').value);
    const initial = core.parseAmount($('#g-initial')?.value || '') || 0;
    const preview = { ...goal, target, deadline: $('#g-deadline').value, deposits: existing ? goal.deposits : [{ amount: initial }] };
    const p = core.goalProgress(preview);
    $('#g-hint').textContent = Number.isFinite(target) && target > 0 && preview.deadline && p.status === 'active'
      ? `Para chegar lá, guarde ${core.formatMoney(p.perMonth)} por mês durante ${p.monthsLeft} ${p.monthsLeft === 1 ? 'mês' : 'meses'}.` : '';
  };
  hint();
  formEl.addEventListener('input', hint);

  formEl.addEventListener('click', async (e) => {
    const color = e.target.closest('[data-color]');
    if (color) {
      goal.color = color.dataset.color;
      formEl.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b === color));
      return;
    }
    if (e.target.id === 'g-delete') {
      if (!confirm(`Excluir o objetivo "${existing.name}" e o histórico de valores guardados?`)) return;
      await db.remove('goals', existing.id);
      state.goals = state.goals.filter((g) => g.id !== existing.id);
      closeSheet(); render(); toast('Objetivo excluído');
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#g-name').value.trim();
    const target = core.parseAmount($('#g-target').value);
    if (!name) { $('#g-errors').textContent = 'Dê um nome para o objetivo.'; $('#g-name').focus(); return; }
    if (!Number.isFinite(target) || target <= 0) { $('#g-errors').textContent = 'Informe quanto quer juntar.'; return; }
    const record = {
      ...goal,
      id: existing?.id || `goal-${core.uid()}`,
      createdAt: existing?.createdAt || Date.now(),
      name, target,
      icon: $('#g-icon').value.trim() || '🏆',
      deadline: $('#g-deadline').value,
      emergency: $('#g-emergency').checked,
    };
    // Só um objetivo pode ser a reserva de emergência.
    if (record.emergency) {
      for (const other of state.goals.filter((g) => g.emergency && g.id !== record.id)) await saveGoal({ ...other, emergency: false });
    }
    if (!existing) {
      const initial = core.parseAmount($('#g-initial').value);
      if (Number.isFinite(initial) && initial > 0) record.deposits = [{ id: core.uid(), date: core.todayISO(), amount: initial }];
    }
    await saveGoal(record);
    if (existing) openGoalSheet(record.id); else closeSheet();
    render(); toast(existing ? 'Objetivo atualizado' : 'Objetivo criado');
  });
}

async function saveGoal(goal) {
  await db.put('goals', goal);
  state.goals = state.goals.filter((g) => g.id !== goal.id).concat(goal)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

// Detalhe do objetivo: guardar ou retirar valores e ver o histórico.
function openGoalSheet(id) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  const p = core.goalProgress(goal);
  const pct = Math.min(100, Math.round(p.ratio * 100));
  const deposits = [...(goal.deposits || [])].sort((a, b) => b.date.localeCompare(a.date));
  let kind = 'in';
  openSheet(`${goal.icon} ${goal.name}`, `<div id="goal-sheet">
    <div class="invoice-total">
      <div><small>Guardado</small><strong class="income">${core.formatMoney(p.saved)}</strong></div>
      <div><small>Meta</small><strong>${core.formatMoney(p.target)}</strong></div>
      <div><small>Prazo</small><strong>${goal.deadline ? core.formatDate(goal.deadline) : '—'}</strong></div>
    </div>
    <div class="bar" style="margin:4px 0 6px"><span style="width:${pct}%;background:${goal.color}"></span></div>
    <p class="small ${p.status === 'late' ? 'expense' : 'muted'}">${pct}% · ${goalSubtitle(goal, p)}</p>
    <form id="dep-form" novalidate style="margin-top:14px">
      <div class="field"><div class="segmented">
        <button type="button" data-kind="in" class="on income-on">Guardar</button>
        <button type="button" data-kind="out">Retirar</button></div></div>
      <div class="row2">
        <div class="field"><label for="d-amount">Valor (R$)</label>
          <input id="d-amount" inputmode="decimal" placeholder="0,00" value="${p.perMonth ? centsToInput(p.perMonth) : ''}"></div>
        <div class="field"><label for="d-date">Data</label>
          <input id="d-date" type="date" value="${core.todayISO()}"></div>
      </div>
      <div class="errors" id="d-errors"></div>
      <button class="btn" type="submit" id="d-submit">Guardar valor</button>
    </form>
    <h3 class="small muted" style="margin-top:18px">Histórico (${deposits.length})</h3>
    ${deposits.length ? deposits.map((d) => `<div class="limit-row"><label>${core.formatDate(d.date)}</label>
      <strong class="${d.amount < 0 ? 'expense' : 'income'}">${d.amount < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(d.amount))}</strong>
      <button class="chip" type="button" data-del-dep="${esc(d.id)}" aria-label="Remover este valor">Remover</button></div>`).join('')
      : '<p class="muted small">Nenhum valor guardado ainda.</p>'}
    <button class="btn secondary" type="button" id="g-edit" style="margin-top:18px">Editar objetivo</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
  </div>`);

  $('#goal-sheet').addEventListener('click', async (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) {
      kind = k.dataset.kind;
      document.querySelectorAll('[data-kind]').forEach((b) => {
        b.className = b.dataset.kind === kind ? `on ${kind === 'in' ? 'income' : 'expense'}-on` : '';
      });
      $('#d-submit').textContent = kind === 'in' ? 'Guardar valor' : 'Retirar valor';
      return;
    }
    const del = e.target.closest('[data-del-dep]');
    if (del) {
      if (!confirm('Remover este valor do histórico?')) return;
      await saveGoal({ ...goal, deposits: goal.deposits.filter((d) => d.id !== del.dataset.delDep) });
      render(); openGoalSheet(id);
      return;
    }
    if (e.target.id === 'g-edit') openGoalForm(goal);
  });

  $('#dep-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = core.parseAmount($('#d-amount').value);
    const date = $('#d-date').value;
    if (!Number.isFinite(amount) || amount <= 0) { $('#d-errors').textContent = 'Informe um valor maior que zero.'; return; }
    if (!date) { $('#d-errors').textContent = 'Informe a data.'; return; }
    if (kind === 'out' && amount > p.saved) { $('#d-errors').textContent = `Só há ${core.formatMoney(p.saved)} guardado neste objetivo.`; return; }
    const deposit = { id: core.uid(), date, amount: kind === 'in' ? amount : -amount };
    const wasDone = p.status === 'done';
    const updated = { ...goal, deposits: [...(goal.deposits || []), deposit] };
    await saveGoal(updated);
    render(); openGoalSheet(id);
    toast(!wasDone && core.goalProgress(updated).status === 'done' ? '🎉 Objetivo alcançado!' : kind === 'in' ? 'Valor guardado' : 'Valor retirado');
  });
}

// ---- Herói --------------------------------------------------------------

// Meses da reserva sempre arredondados para baixo (2,87 → 2,8: ainda não é ferro).
const fmtMonths = (m) => (Math.floor(m * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const heroKey = () => state.profile?.hero || 'guerreiro';
const heroName = () => state.profile?.name || heroArt.HEROES[heroKey()].name;

function heroData() {
  const key = core.monthKey(core.todayISO());
  const life = hero.heroLife(state.transactions, state.plans, key);
  const prog = hero.heroProgress({
    transactions: state.transactions, plans: state.plans, cards: state.cards, debts: state.debts, goals: state.goals,
  }, key);
  return { life, prog };
}

const shieldText = (sh) => (sh.goal
  ? `${sh.tierLabel || 'Sem escudo ainda'} · reserva cobre ${fmtMonths(sh.months)} mês(es) de gastos`
  : 'Sem escudo: marque um objetivo como reserva de emergência');

function heroPicker(cls = '') {
  return `<div class="hero-grid ${cls}">${heroArt.HERO_KEYS.map((k) => `<button type="button" data-hero-pick="${k}" class="${state.profile?.hero === k ? 'on' : ''}">
    ${heroArt.heroSvg(k, 'full')}<strong>${heroArt.HEROES[k].name}</strong><small>${heroArt.HEROES[k].desc}</small></button>`).join('')}</div>`;
}

function heroPanel() {
  if (!state.profile) {
    return `<section class="card hero-pick"><h3>⚔️ Escolha seu herói</h3>
      <p class="muted small" style="margin-top:-4px">Ele enfrenta os chefões das suas dívidas. A vida dele é o dinheiro livre do mês; o escudo é a sua reserva de emergência.</p>
      ${heroPicker()}</section>`;
  }
  const { life, prog } = heroData();
  return `<button class="hero-panel" data-action="hero" id="hero-panel">
    <span class="hero-fig">${heroArt.heroSvg(heroKey(), life.phase, prog.gear, { label: heroName() })}</span>
    <span class="hero-info">
      <span class="hero-title"><strong>${esc(heroName())}</strong><small class="lvl">Nv ${prog.level}</small></span>
      <small class="muted">${prog.title}</small>
      <span class="xp-bar" role="meter" aria-label="Experiência" aria-valuenow="${Math.round(prog.ratio * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.round(prog.ratio * 100)}%"></span></span>
      <small class="muted">⭐ ${prog.xp - prog.base} / ${prog.next - prog.base} XP para o nível ${prog.level + 1}</small>
      ${life.noIncome ? '<small class="hero-warn">❤️ Lance a renda do mês para ver a vida do herói</small>'
        : `${hpBar(life.ratio, 'hero-hp-bar', 'Vida do herói')}
          <small>❤️ ${core.formatMoney(life.hp)} livres de ${core.formatMoney(life.max)}${life.deficit ? ` · <b class="expense">${core.formatMoney(life.deficit)} no vermelho</b>` : ''}</small>`}
      <small>🛡️ ${prog.shield.goal ? `${fmtMonths(prog.shield.months)} mês(es) de reserva` : 'sem escudo'}</small>
      <span class="gear-row" aria-label="Equipamentos">${prog.equipment.map((e) => `<i class="${e.got ? 'got' : ''}" title="${e.name}${e.got ? '' : ' (bloqueado)'}">${e.icon}</i>`).join('')}</span>
    </span>
  </button>`;
}

async function saveProfile(changes) {
  const profile = { id: 'hero', createdAt: Date.now(), name: '', hero: 'guerreiro', ...state.profile, ...changes };
  await db.put('profile', profile);
  state.profile = profile;
}

function openHeroSheet() {
  const { life, prog } = heroData();
  const p = state.profile;
  openSheet('Seu herói', `<div id="hero-sheet">
    <div class="boss-stage hero-stage" style="--lair-l:#e4ebfb;--lair-d:#1b2340">
      <span class="tier">Nível ${prog.level} · ${prog.title}</span>
      <div class="hero-big">${heroArt.heroSvg(p.hero, life.phase, prog.gear, { label: heroName() })}</div>
    </div>
    <div class="field" style="margin-top:12px"><label for="h-name">Nome do herói</label>
      <input id="h-name" type="text" maxlength="20" value="${esc(p.name)}" placeholder="${esc(heroArt.HEROES[p.hero].name)}"></div>
    <div class="field"><label>Personagem</label>${heroPicker('compact')}</div>

    <h3 class="sheet-h">❤️ Vida do mês</h3>
    ${life.noIncome ? '<p class="small muted">Sem renda lançada neste mês. Lance o salário (mesmo que pendente) ou defina a renda no planejamento.</p>'
      : `${hpBar(life.ratio, 'big-hp', 'Vida do herói')}
      <p class="small">Renda ${core.formatMoney(life.max)} − gastos e contas do mês ${core.formatMoney(life.spent)}${life.bleed ? ` − multas estimadas ${core.formatMoney(life.bleed)}` : ''} = <strong>${core.formatMoney(life.max - life.spent - life.bleed)}</strong> livres.</p>
      ${life.deficit ? '<p class="small expense">😵 O herói desmaiou: o mês está no vermelho. No mês que vem ele volta com a vida cheia.</p>' : ''}
      <p class="muted small">Cada gasto tira vida; cada receita devolve. Conta atrasada faz sangrar (multa e juros estimados). No vencimento de cada parcela, o chefão ataca.</p>`}

    <h3 class="sheet-h">🛡️ Escudo</h3>
    <p class="small">${shieldText(prog.shield)}.</p>
    <p class="muted small">Madeira: 1 mês · Ferro: 3 meses · Ouro: 6 meses de gastos guardados.${prog.shield.avg ? ` Seu gasto médio: ${core.formatMoney(prog.shield.avg)}/mês.` : ''}</p>

    <h3 class="sheet-h">⭐ Experiência · ${prog.xp} XP</h3>
    <div class="xp-bar big"><span style="width:${Math.round(prog.ratio * 100)}%"></span></div>
    <p class="muted small">Faltam ${prog.next - prog.xp} XP para o nível ${prog.level + 1}.</p>
    ${prog.sources.map((s) => `<div class="limit-row"><label>${s.label} <small class="muted">(${s.count})</small></label><strong>+${s.xp} XP</strong></div>`).join('')}

    <h3 class="sheet-h">🎒 Equipamentos</h3>
    ${prog.equipment.map((e) => `<div class="gear-item ${e.got ? 'got' : ''}"><span class="gear-ico">${e.icon}</span>
      <span><strong>${e.name}</strong><small>${e.got ? '✓ Conquistado' : `${e.how} · ${e.progress}`}</small></span></div>`).join('')}

    <h3 class="sheet-h">📜 Itens</h3>
    <div class="gear-item got"><span class="gear-ico">📜</span><span><strong>Pergaminho de estratégia</strong>
      <small>Na ficha de qualquer chefão: simula quanto antes ele cai se você pagar um valor a mais por mês.</small></span></div>
    <p class="muted small">Itens e equipamentos são do jogo: nunca mexem no seu dinheiro.</p>

    <button class="btn" type="button" id="h-save">Salvar</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
  </div>`);
  let chosen = p.hero;
  $('#hero-sheet').addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-hero-pick]');
    if (pick) {
      chosen = pick.dataset.heroPick;
      $('#hero-sheet').querySelectorAll('[data-hero-pick]').forEach((b) => b.classList.toggle('on', b === pick));
      $('#hero-sheet .hero-big').innerHTML = heroArt.heroSvg(chosen, life.phase, prog.gear);
      $('#h-name').placeholder = heroArt.HEROES[chosen].name;
      return;
    }
    if (e.target.id === 'h-save') {
      await saveProfile({ hero: chosen, name: $('#h-name').value.trim() });
      closeSheet(); render(); toast('Herói salvo');
    }
  });
}

// No vencimento das parcelas, os chefões atacam o herói (aviso uma vez por dia).
const ATTACK_KEY = 'financas-last-attack';
function checkBossAttacks() {
  if (!state.profile || !state.debts.length) return;
  const today = core.todayISO();
  const last = localStorage.getItem(ATTACK_KEY);
  localStorage.setItem(ATTACK_KEY, today);
  if (!last || last >= today) return;
  const attacks = hero.bossAttacks(state.debts, state.transactions, last, today);
  if (!attacks.length) return;
  const total = attacks.reduce((s, t) => s + t.amount, 0);
  const names = [...new Set(attacks.map((t) => state.debts.find((d) => d.id === t.debtId)?.name).filter(Boolean))];
  setTimeout(() => {
    $('#hero-panel')?.classList.add('hurt');
    toast(`💥 ${names.length === 1 ? names[0] : `${names.length} chefões`} atacou: −${core.formatMoney(total)} da vida do herói`);
  }, 300);
}

// ---- Chefões (dívidas) --------------------------------------------------

const debtStatuses = () => state.debts.map((d) => core.debtStatus(d, state.transactions));
const bossModel = (debt, s) => debt.model || art.defaultBossModel(debt.kind, s?.maxHp);
// Último golpe, para a barra mostrar o "dano fantasma" nos segmentos perdidos.
let lastHit = null;

// Cores do "covil" do chefão (claro / escuro).
function lairStyle(model) {
  const [l, d] = (art.BOSS_MODELS[model] || art.BOSS_MODELS.goblin).lair;
  return `--lair-l:${l};--lair-d:${d}`;
}

// Porcentagem de vida que ainda resta (nunca mostra 0% se ainda há vida).
const pctLabel = (ratio) => {
  const p = Math.max(0, Math.min(100, ratio * 100));
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};
const hpLevel = (ratio) => (ratio > 0.66 ? 'high' : ratio > 0.33 ? 'mid' : 'low');

// Barra de vida: colorida = vida que resta; cinza = vida que o chefão já perdeu.
function hpBar(ratio, extraClass = '', label = 'Vida do chefão') {
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return `<div class="hp-row ${extraClass}">
    <div class="hp ${hpLevel(ratio)}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${label}: ${pctLabel(ratio)}">
      <span style="width:${pct}%"></span></div>
    <b class="hp-pct">${pctLabel(ratio)}</b></div>`;
}

// Barra de vida em segmentos: um por parcela (vermelhos = atrasadas).
function segBar(s) {
  const total = s.debt.installments;
  if (total > 60) return hpBar(s.ratio, 'big-hp');
  const filled = s.remainingCount;
  const ghost = lastHit?.debtId === s.debt.id ? lastHit.count : 0;
  const late = s.overdue.length;
  const level = hpLevel(s.ratio);
  let cells = '';
  for (let i = 0; i < total; i++) {
    const cls = i < filled ? (i < late ? 'on late' : 'on') : i < filled + ghost ? 'lost ghost' : 'lost';
    cells += `<i class="${cls}"></i>`;
  }
  return `<div class="seg-hp ${level}" role="meter" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${filled}"
    aria-label="Vida: faltam ${filled} de ${total} parcelas">${cells}</div>`;
}

function bossCard(s) {
  const d = s.debt;
  const model = bossModel(d, s);
  const next = s.nextDue;
  return `<button class="boss-card" data-boss="${esc(d.id)}">
    <span class="boss-thumb" style="${lairStyle(model)}">${art.bossSvg(model, s.phase.key)}</span>
    <span class="info">
      <span class="boss-name"><strong>${esc(d.name)}</strong><small class="tier tier-${s.tier.key}">${s.tier.label}</small></span>
      ${hpBar(s.ratio)}
      <span class="small muted">❤️ ${core.formatMoney(s.hp)} · faltam ${s.remainingCount}</span>
      ${s.overdue.length ? `<span class="small expense">🩸 ${s.overdue.length} atrasada(s): ele está se curando</span>`
        : next ? `<span class="small muted">Próxima parcela: ${core.formatDate(next.date).slice(0, 5)}</span>` : ''}
    </span>
  </button>`;
}

function cardBossCard(b) {
  return `<button class="boss-card rotativo" data-card="${esc(b.card.id)}" data-invoice="${esc(b.key)}">
    <span class="boss-thumb" style="${lairStyle('dragao')}">${art.bossSvg('dragao', b.phase.key)}</span>
    <span class="info">
      <span class="boss-name"><strong>${esc(b.name)}</strong><small class="tier tier-rotativo">Rotativo</small></span>
      ${hpBar(b.ratio)}
      <span class="small muted">❤️ ${core.formatMoney(b.hp)} · venceu ${core.formatDate(b.inv.due).slice(0, 5)}</span>
      <span class="small expense">Juros altíssimos: derrote primeiro!</span>
    </span>
  </button>`;
}

function bossesHomeCard() {
  const active = debtStatuses().filter((s) => !s.defeated);
  const cards = core.cardBosses(state.cards, state.transactions).active;
  if (!active.length && !cards.length) return '';
  const total = active.reduce((s, x) => s + x.hp, 0) + cards.reduce((s, b) => s + b.hp, 0);
  return `<section class="card"><div class="card-head"><h3>⚔️ Chefões · ${core.formatMoney(total)}</h3>
    <button class="chip" data-action="bosses">Arena</button></div>
    <div class="boss-list">${cards.map(cardBossCard).join('')}${active.slice(0, 2).map(bossCard).join('')}</div>
    ${active.length > 2 ? `<p class="muted small" style="margin:6px 0 0">e mais ${active.length - 2} na Arena.</p>` : ''}</section>`;
}

function viewBosses() {
  const all = debtStatuses();
  const active = all.filter((s) => !s.defeated);
  const defeated = all.filter((s) => s.defeated);
  const cards = core.cardBosses(state.cards, state.transactions);
  const total = active.reduce((s, x) => s + x.hp, 0) + cards.active.reduce((s, b) => s + b.hp, 0);
  const maxTotal = active.reduce((s, x) => s + x.maxHp, 0) + cards.active.reduce((s, b) => s + b.maxHp, 0);
  const monthly = active.reduce((s, x) => s + x.debt.installmentValue, 0);
  const avalanche = core.attackOrder(active, 'avalanche');
  const snowball = core.attackOrder(active, 'snowball');
  const hasRates = active.some((s) => Number(s.debt.monthlyRate) > 0);
  const fallen = [
    ...defeated.map((s) => ({ model: bossModel(s.debt, s), name: s.debt.name, date: s.defeatedAt, value: s.maxHp })),
    ...cards.defeated.map((b) => ({ model: 'dragao', name: b.name, date: b.defeatedAt, value: b.maxHp })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const count = active.length + cards.active.length;

  return `${heroPanel()}
    <section class="hero boss-hero">
      <div class="label">Vida total dos chefões</div>
      <div class="big">${core.formatMoney(total)}</div>
      ${maxTotal ? hpBar(total / maxTotal, 'hero-hp') : ''}
      <div class="split">
        <div><small>Chefões na Arena</small><strong>${count}</strong></div>
        <div><small>Derrotados</small><strong>${fallen.length}</strong></div>
        <div><small>Parcelas/mês</small><strong>${core.formatMoney(monthly)}</strong></div>
      </div>
    </section>

    ${count ? `<div class="boss-list">${cards.active.map(cardBossCard).join('')}${active.map(bossCard).join('')}</div>`
      : `<section class="card arena-empty">
          <div class="arena-empty-art">${['slime', 'goblin', 'polvo'].map((m) => `<span class="boss-thumb" style="${lairStyle(m)}">${art.bossSvg(m, 'full')}</span>`).join('')}</div>
          <p><strong>A Arena está vazia.</strong><br><span class="muted small">Cadastre um empréstimo, consignado, financiamento ou acordo. Cada um vira um chefão, e cada parcela paga é um golpe.</span></p>
        </section>`}

    <button class="btn" data-action="new-debt">⚔️ Cadastrar dívida</button>

    ${active.length > 1 ? `<section class="card" style="margin-top:14px"><h3>🧭 Qual chefão atacar primeiro?</h3>
      <p class="small"><strong>Avalanche</strong> (economiza mais juros): ${hasRates ? avalanche.map((s) => esc(s.debt.name)).join(' → ') : '<span class="muted">informe os juros ao mês de cada dívida para ver esta ordem.</span>'}</p>
      <p class="small"><strong>Bola de neve</strong> (vitórias mais rápidas): ${snowball.map((s) => esc(s.debt.name)).join(' → ')}</p>
      <p class="muted small" style="margin:0">Pague as parcelas de todos em dia e use o dinheiro extra para golpes críticos no primeiro da lista.</p></section>` : ''}

    ${fallen.length ? `<h3 class="section-title" style="margin-top:22px">🏆 Salão dos derrotados</h3>
      <div class="trophies">${fallen.map((t) => `<div class="trophy">
        <span class="boss-thumb" style="${lairStyle(t.model)}">${art.bossSvg(t.model, 'dead')}</span>
        <strong>${esc(t.name)}</strong>
        <small>${t.date ? core.formatDate(t.date) : ''}<br>${core.formatMoney(t.value)}</small></div>`).join('')}</div>` : ''}`;
}

function openDebtForm(existing, preset = {}) {
  const today = core.todayISO();
  const debt = existing ? { ...existing } : {
    name: '', kind: 'emprestimo', installmentValue: 0, installments: 12, paidBefore: 0,
    firstDue: today, accountId: state.accounts[0].id, monthlyRate: '', payroll: false,
    ...Object.fromEntries(Object.entries(preset).filter(([, v]) => v !== undefined && v !== '')),
  };
  const inst = existing ? core.debtInstallments(existing, state.transactions) : [];
  const kindOpts = Object.entries(core.DEBT_KINDS).map(([k, v]) =>
    `<option value="${k}" ${debt.kind === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('');
  openSheet(existing ? 'Editar dívida' : 'Novo chefão', `
    <form id="debt-form" novalidate>
      <div class="field"><label for="b-name">Nome</label>
        <input id="b-name" type="text" maxlength="40" placeholder="Ex.: Consignado Banco X, Financiamento do carro" value="${esc(debt.name)}"></div>
      <div class="field"><label for="b-kind">Tipo</label><select id="b-kind">${kindOpts}</select></div>
      <div class="field"><label>Escolha o chefão</label>
        <div class="model-grid" id="b-models">${art.BOSS_MODEL_KEYS.map((k) => `<button type="button" data-model="${k}" aria-pressed="false" title="${esc(art.BOSS_MODELS[k].name)}">
          ${art.bossSvg(k, 'full')}<small>${esc(art.BOSS_MODELS[k].name.split(' ')[0])}</small></button>`).join('')}</div>
        <p class="muted small" id="b-model-name" style="margin:6px 0 0"></p></div>
      <div class="row2">
        <div class="field"><label for="b-value">Valor da parcela (R$)</label>
          <input id="b-value" inputmode="decimal" placeholder="0,00" value="${debt.installmentValue ? centsToInput(debt.installmentValue) : ''}"></div>
        <div class="field"><label for="b-count">Total de parcelas</label>
          <input id="b-count" type="number" min="1" max="600" inputmode="numeric" value="${debt.installments}"></div>
      </div>
      ${existing ? '' : `<div class="row2">
        <div class="field"><label for="b-paid">Já paguei (parcelas)</label>
          <input id="b-paid" type="number" min="0" max="599" inputmode="numeric" value="${debt.paidBefore}"></div>
        <div class="field"><label for="b-first">Vencimento da próxima</label>
          <input id="b-first" type="date" value="${esc(debt.firstDue)}"></div>
      </div>`}
      <div class="row2">
        <div class="field"><label for="b-account">Paga pela conta</label>
          <select id="b-account">${accountOptions(debt.accountId)}</select></div>
        <div class="field"><label for="b-rate">Juros ao mês (%) <span class="muted small">opcional</span></label>
          <input id="b-rate" inputmode="decimal" placeholder="Ex.: 1,8" value="${debt.monthlyRate ? String(debt.monthlyRate).replace('.', ',') : ''}"></div>
      </div>
      <div class="field"><label class="switch"><input type="checkbox" id="b-payroll" ${debt.payroll ? 'checked' : ''}>
        <span>Desconto em folha (a parcela é paga sozinha no vencimento)</span></label></div>
      <div class="plan-result" id="b-preview"></div>
      <div class="errors" id="b-errors"></div>
      <button class="btn" type="submit">${existing ? 'Salvar' : '⚔️ Começar a luta'}</button>
      ${existing ? '<button class="btn danger" type="button" id="b-delete">Excluir dívida</button>' : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);
  const form = $('#debt-form');
  if (!existing) setTimeout(() => $('#b-name').focus(), 60);

  // Modelo do chefão: sugerido pelo tipo até a pessoa escolher um.
  let model = debt.model || null;
  const showModel = () => {
    const v = read();
    const max = (v.installments || 0) * (Number.isFinite(v.installmentValue) ? v.installmentValue : 0);
    const chosen = model || art.defaultBossModel(v.kind, max);
    form.querySelectorAll('[data-model]').forEach((b) => {
      b.classList.toggle('on', b.dataset.model === chosen);
      b.setAttribute('aria-pressed', String(b.dataset.model === chosen));
    });
    const m = art.BOSS_MODELS[chosen];
    $('#b-model-name').textContent = `${m.name}: ${m.desc.toLowerCase()}${model ? '' : ' (sugerido)'}`;
    return chosen;
  };
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-model]');
    if (!b) return;
    model = b.dataset.model;
    showModel();
  });

  const read = () => ({
    name: $('#b-name').value.trim(),
    kind: $('#b-kind').value,
    installmentValue: core.parseAmount($('#b-value').value),
    installments: parseInt($('#b-count').value, 10) || 0,
    paidBefore: existing ? debt.paidBefore || 0 : Math.max(0, parseInt($('#b-paid').value, 10) || 0),
    firstDue: existing ? debt.firstDue : $('#b-first').value,
    accountId: $('#b-account').value,
    monthlyRate: parseFloat(String($('#b-rate').value).replace(',', '.')) || '',
    payroll: $('#b-payroll').checked,
  });

  const preview = () => {
    const v = read();
    const box = $('#b-preview');
    if (!Number.isFinite(v.installmentValue) || v.installmentValue <= 0 || v.installments <= 0) { box.innerHTML = ''; return; }
    const paidInApp = inst.filter((t) => t.paid).length;
    const left = Math.max(0, v.installments - v.paidBefore - (debt.amortizedCount || 0) - paidInApp);
    const max = v.installments * v.installmentValue;
    const tier = core.bossTier(max, v.kind);
    const first = existing ? (inst.find((t) => !t.paid)?.date || today) : v.firstDue;
    const end = left && first ? core.addMonthsISO(first, left - 1) : null;
    box.innerHTML = `<small>${tier.emoji} ${tier.label} · vida</small><strong>${core.formatMoney(left * v.installmentValue)}</strong>
      <small>de ${core.formatMoney(max)} · faltam ${left} parcela(s)${end ? ` · derrota prevista em ${esc(core.monthLabel(core.monthKey(end)).toLowerCase())}` : ''}</small>`;
  };
  preview();
  showModel();
  form.addEventListener('input', () => { preview(); showModel(); });
  form.addEventListener('change', (e) => {
    if (e.target.id === 'b-kind' && !existing && e.target.value === 'consignado') $('#b-payroll').checked = true;
    preview(); showModel();
  });

  $('#b-delete')?.addEventListener('click', async () => {
    const pending = inst.filter((t) => !t.paid);
    if (!confirm(`Excluir "${existing.name}"? As ${pending.length} parcela(s) pendente(s) também serão excluídas. As já pagas continuam nos lançamentos.`)) return;
    await db.removeMany('transactions', pending.map((t) => t.id));
    await db.remove('debts', existing.id);
    state.transactions = state.transactions.filter((t) => !pending.includes(t));
    state.debts = state.debts.filter((d) => d.id !== existing.id);
    closeSheet(); render(); toast('Dívida excluída');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = read();
    const err = (m) => { $('#b-errors').textContent = m; $('#b-errors').scrollIntoView({ block: 'center' }); };
    if (!v.name) return err('Dê um nome para a dívida.');
    if (!Number.isFinite(v.installmentValue) || v.installmentValue <= 0) return err('Informe o valor da parcela.');
    if (v.installments < 1) return err('Informe o total de parcelas.');
    if (v.paidBefore >= v.installments && !existing) return err('Já pagou todas? Então esse chefão já foi derrotado! 🏆');
    if (!existing && !/^\d{4}-\d{2}-\d{2}$/.test(v.firstDue)) return err('Informe o vencimento da próxima parcela.');
    if (!v.accountId) return err('Escolha a conta.');
    try {
      await saveDebt(v);
    } catch (error) {
      console.error(error);
      err(`Não foi possível salvar: ${error.message || error}. Feche e abra o app de novo e tente outra vez.`);
      $('#b-errors').scrollIntoView({ block: 'center' });
    }
  });

  async function saveDebt(v) {

    const record = {
      ...debt, ...v,
      id: existing?.id || `debt-${core.uid()}`,
      createdAt: existing?.createdAt || Date.now(),
      icon: core.DEBT_KINDS[v.kind].icon,
      model: showModel(),
      amortizedCount: debt.amortizedCount || 0,
    };
    const paidInApp = inst.filter((t) => t.paid);
    const oldPending = inst.filter((t) => !t.paid);
    const left = Math.max(0, record.installments - record.paidBefore - record.amortizedCount - paidInApp.length);
    // Recria as parcelas pendentes com os dados novos (as pagas ficam como estão).
    const firstDue = oldPending[0]?.date || (paidInApp.length ? core.addMonthsISO(paidInApp.at(-1).date, 1) : record.firstDue);
    const fresh = core.buildDebtInstallments(record, {
      fromIndex: record.paidBefore + paidInApp.length + 1, count: left, firstDue,
    });
    if (oldPending.length) await db.removeMany('transactions', oldPending.map((t) => t.id));
    await db.put('debts', record);
    if (fresh.length) await db.putMany('transactions', fresh);
    state.transactions = state.transactions.filter((t) => !oldPending.includes(t)).concat(fresh);
    state.debts = state.debts.filter((d) => d.id !== record.id).concat(record);
    if (existing) { render(); openBossSheet(record.id); toast('Dívida atualizada'); return; }
    state.view = 'bosses';
    closeSheet(); render(); window.scrollTo(0, 0);
    const s = core.debtStatus(record, state.transactions);
    toast(`${s.tier.emoji} ${s.tier.label} apareceu: ${record.name}!`);
  }
}

function openBossSheet(id) {
  const debt = state.debts.find((d) => d.id === id);
  if (!debt) return;
  const s = core.debtStatus(debt, state.transactions);
  const model = bossModel(debt, s);
  const next = s.nextDue;
  const upcoming = core.debtInstallments(debt, state.transactions).filter((t) => !t.paid).slice(0, 4);
  const phase = s.defeated ? 'dead' : s.phase.key;
  openSheet(debt.name, `<div id="boss-sheet" class="boss-sheet">
    <div class="boss-stage ${state.profile ? 'with-hero' : ''}" style="${lairStyle(model)}">
      ${state.profile ? `<div class="stage-hero" id="stage-hero">${heroArt.heroSvg(heroKey(), heroData().life.phase, heroData().prog.gear)}</div>` : ''}
      <span class="tier tier-${s.tier.key}">${s.tier.label} · ${esc(core.DEBT_KINDS[debt.kind]?.label || '')}</span>
      <div class="boss-fig ${s.defeated ? '' : `move-${art.BOSS_MODELS[model].motion}`}" id="boss-fig">${art.bossSvg(model, phase, { label: art.BOSS_MODELS[model].name })}</div>
      <p class="boss-taunt">“${esc(core.bossTaunt(debt.id, s.defeated ? core.bossPhase(0, 1) : s.phase))}”</p>
    </div>
    ${segBar(s)}
    <div class="row-between small hp-line"><span>❤️ <strong>${core.formatMoney(s.hp)}</strong> de ${core.formatMoney(s.maxHp)}</span><span>${Math.round(s.ratio * 100)}%</span></div>
    ${s.heal ? `<p class="small expense">🩸 O chefão está se curando: ${s.overdue.length} parcela(s) atrasada(s) somam cerca de ${core.formatMoney(s.heal)} de multa e juros.</p>` : ''}
    <div class="invoice-total" style="margin-top:12px">
      <div><small>Parcelas pagas</small><strong>${s.paidCount} de ${debt.installments}</strong></div>
      <div><small>Faltam</small><strong>${s.remainingCount}</strong></div>
      <div><small>Derrota prevista</small><strong>${s.payoffDate ? `${core.monthShort(core.monthKey(s.payoffDate))}/${s.payoffDate.slice(2, 4)}` : '—'}</strong></div>
    </div>
    ${s.defeated ? '<p class="income" style="text-align:center"><strong>🏆 Chefão derrotado!</strong></p>' : `
    <details class="scroll"><summary>📜 Pergaminho de estratégia: e se eu pagar a mais?</summary>
      <div class="field" style="margin:10px 0 6px"><label for="sc-extra">Valor a mais por mês (R$)</label>
        <input id="sc-extra" inputmode="decimal" placeholder="Ex.: 150,00"></div>
      <p class="small" id="sc-result">Digite um valor para ver quando o chefão cai.</p></details>`}
    ${debt.payroll && !s.defeated ? '<p class="small muted">Desconto em folha: cada parcela é um golpe automático no vencimento.</p>' : ''}
    ${upcoming.length ? `<h3 class="small muted" style="margin-top:16px">Próximas parcelas</h3>
      <div class="tx-list" style="box-shadow:none;border:1px solid var(--line)">${upcoming.map(txRow).join('')}</div>` : ''}
    <button class="btn secondary" type="button" id="boss-edit" style="margin-top:16px">Editar dívida</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
    ${s.defeated ? '' : `<div class="attack-bar">
      ${next && !debt.payroll ? `<button class="btn attack" type="button" id="boss-attack">⚔️ Atacar · parcela ${next.seriesIndex}/${next.seriesCount}<small>${core.formatMoney(next.amount)}</small></button>` : ''}
      <button class="btn crit" type="button" id="boss-crit">💥 Golpe crítico<small>amortizar</small></button>
    </div>`}
  </div>`);
  lastHit = null;

  $('#sc-extra')?.addEventListener('input', (e) => {
    const extra = core.parseAmount(e.target.value);
    const out = $('#sc-result');
    if (!Number.isFinite(extra) || extra <= 0) { out.textContent = 'Digite um valor para ver quando o chefão cai.'; return; }
    const sim = hero.simulateExtra(s.remainingCount, debt.installmentValue, extra, next?.date);
    if (!sim) return;
    out.innerHTML = sim.saved > 0
      ? `Pagando ${core.formatMoney(extra)} a mais por mês (amortizando as últimas parcelas), o chefão cai em <strong>${sim.months} ${sim.months === 1 ? 'mês' : 'meses'}</strong>${sim.payoff ? ` (${esc(core.monthLabel(core.monthKey(sim.payoff)).toLowerCase())})` : ''}: <strong class="income">${sim.saved} ${sim.saved === 1 ? 'mês' : 'meses'} antes</strong>. E ainda sobra o desconto de juros que o banco dá na amortização.`
      : `Com ${core.formatMoney(extra)} a mais por mês ainda não dá para quitar uma parcela inteira antes. Tente um valor maior (a parcela é ${core.formatMoney(debt.installmentValue)}).`;
  });

  $('#boss-sheet').addEventListener('click', async (e) => {
    if (e.target.closest('#boss-attack') && next) {
      next.paid = true;
      await db.put('transactions', next);
      return afterHit(debt, s, next.amount, { reopen: true });
    }
    if (e.target.closest('#boss-crit')) return openCriticalHit(debt);
    if (e.target.id === 'boss-edit') return openDebtForm(debt);
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) { await togglePaid(toggle.dataset.toggle); if (!$('#sheet').hidden && $('#boss-sheet')) openBossSheet(id); return; }
    const edit = e.target.closest('[data-edit]');
    if (edit) openTransactionForm(state.transactions.find((t) => t.id === edit.dataset.edit));
  });
}

// Depois de um golpe: animação, dano e (se zerou) a vitória.
function afterHit(debt, before, damage, { critical = false, reopen = false, hits = 1 } = {}) {
  const after = core.debtStatus(debt, state.transactions);
  render();
  if (after.defeated && !before?.defeated) return showVictory(debt, after);
  if (reopen || $('#boss-sheet')) {
    openBossSheet(debt.id);
    lastHit = { debtId: debt.id, count: hits };
    const bar = $('#boss-sheet .seg-hp');
    if (bar) bar.outerHTML = segBar(after);
    lastHit = null;
  }
  const heroFig = $('#stage-hero');
  if (heroFig) { heroFig.classList.remove('lunge'); void heroFig.offsetWidth; heroFig.classList.add('lunge'); }
  const fig = $('#boss-fig');
  if (fig) {
    fig.classList.remove('hit', 'crit');
    void fig.offsetWidth;
    fig.classList.add(critical ? 'crit' : 'hit');
    const dmg = document.createElement('span');
    dmg.className = `dmg ${critical ? 'crit' : ''}`;
    dmg.textContent = `−${core.formatMoney(damage)}`;
    fig.appendChild(dmg);
    if (critical) fig.insertAdjacentHTML('beforeend', '<span class="sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>');
  }
  const phaseChanged = before && before.phase.key !== after.phase.key;
  toast(`${critical ? '💥 Golpe crítico!' : '⚔️ Golpe!'} −${core.formatMoney(damage)}${phaseChanged ? ' · o chefão está enfraquecendo!' : ''}`);
}

function confetti(n = 28) {
  const colors = ['#f2b84b', '#e0505f', '#4cc58d', '#6f8cff', '#a67ce0', '#3fb7a0'];
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: n }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = ((i * 53) % 90) / 100;
    const dur = 1.6 + ((i * 29) % 70) / 100;
    return `<i style="left:${left}%;background:${colors[i % colors.length]};animation-delay:${delay}s;animation-duration:${dur}s"></i>`;
  }).join('')}</div>`;
}

function showVictory(debt, s) {
  const model = bossModel(debt, s);
  const started = core.debtInstallments(debt, state.transactions)[0]?.date || core.todayISO();
  const months = Math.max(1, Math.round(core.daysBetween(started, s.defeatedAt || core.todayISO()) / 30));
  openSheet('🏆 Vitória!', `<div class="victory">
    ${confetti()}
    <div class="boss-stage victory-stage" style="${lairStyle(model)}"><div class="boss-fig fallen">${art.bossSvg(model, 'dead')}</div></div>
    <h3>Você derrotou ${esc(debt.name)}!</h3>
    <p class="muted">${s.tier.label} vencido em ${months} ${months === 1 ? 'mês' : 'meses'} de luta no app.</p>
    <div class="invoice-total">
      <div><small>Vida total</small><strong>${core.formatMoney(s.maxHp)}</strong></div>
      <div><small>Parcelas</small><strong>${debt.installments}</strong></div>
      <div><small>Golpes críticos</small><strong>${core.formatMoney(s.extrasTotal)}</strong></div>
    </div>
    <p class="small">Agora esse dinheiro da parcela (${core.formatMoney(debt.installmentValue)}/mês) está livre. Que tal usar no próximo chefão ou guardar num objetivo?</p>
    <button class="btn" type="button" data-close>Ver o Salão dos derrotados</button></div>`);
  state.view = 'bosses';
  render();
}

// Golpe crítico: pagou a mais e o banco tirou as últimas parcelas.
function openCriticalHit(debt) {
  const s = core.debtStatus(debt, state.transactions);
  const pending = core.debtInstallments(debt, state.transactions).filter((t) => !t.paid);
  openSheet(`💥 Golpe crítico · ${debt.name}`, `
    <form id="crit-form" novalidate>
      <p class="muted small" style="margin-top:-8px">Amortizar é pagar parcelas futuras antes da hora. O banco desconta os juros, então você paga menos do que elas valem: o dano é maior que o valor pago!</p>
      <div class="row2">
        <div class="field"><label for="c-amount">Valor que você pagou (R$)</label>
          <input id="c-amount" class="amount-input" inputmode="decimal" placeholder="0,00"></div>
        <div class="field"><label for="c-count">Parcelas quitadas</label>
          <input id="c-count" type="number" min="1" max="${pending.length}" inputmode="numeric" value="1"></div>
      </div>
      <p class="muted small" style="margin-top:-6px">Confira no comprovante do banco quantas parcelas foram quitadas. Saem as últimas da lista (o prazo diminui).</p>
      <div class="row2">
        <div class="field"><label for="c-account">Pago com a conta</label><select id="c-account">${accountOptions(debt.accountId)}</select></div>
        <div class="field"><label for="c-date">Data</label><input id="c-date" type="date" value="${core.todayISO()}"></div>
      </div>
      <div class="plan-result" id="c-preview"></div>
      <div class="errors" id="c-errors"></div>
      <button class="btn" type="submit">💥 Desferir golpe</button>
      <button class="btn secondary" type="button" id="c-back">Voltar</button>
    </form>`);
  const preview = () => {
    const paid = core.parseAmount($('#c-amount').value);
    const n = Math.min(pending.length, Math.max(0, parseInt($('#c-count').value, 10) || 0));
    const removed = pending.slice(pending.length - n).reduce((t, x) => t + x.amount, 0);
    $('#c-preview').innerHTML = n ? `<small>Dano no chefão</small><strong class="expense">−${core.formatMoney(removed)}</strong>
      <small>${Number.isFinite(paid) && paid > 0 && removed > paid ? `você economiza ${core.formatMoney(removed - paid)} de juros · ` : ''}derrota ${n} ${n === 1 ? 'mês' : 'meses'} antes</small>` : '';
  };
  $('#c-amount').addEventListener('input', () => {
    const paid = core.parseAmount($('#c-amount').value);
    if (Number.isFinite(paid) && paid > 0) $('#c-count').value = Math.max(1, Math.min(pending.length, Math.floor(paid / debt.installmentValue) || 1));
    preview();
  });
  $('#c-count').addEventListener('input', preview);
  $('#c-back').addEventListener('click', () => openBossSheet(debt.id));
  $('#crit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const paid = core.parseAmount($('#c-amount').value);
    const n = parseInt($('#c-count').value, 10) || 0;
    if (!Number.isFinite(paid) || paid <= 0) { $('#c-errors').textContent = 'Informe quanto você pagou.'; return; }
    if (n < 1 || n > pending.length) { $('#c-errors').textContent = `Escolha entre 1 e ${pending.length} parcela(s).`; return; }
    const removedList = pending.slice(pending.length - n);
    const damage = removedList.reduce((t, x) => t + x.amount, 0);
    const extra = {
      id: core.uid(), createdAt: Date.now(), type: 'expense', amount: paid,
      description: `Amortização ${debt.name}`, categoryId: core.DEBT_CATEGORY_ID,
      accountId: $('#c-account').value, cardId: null, toAccountId: null,
      date: $('#c-date').value || core.todayISO(), paid: true, tags: [],
      debtId: debt.id, debtExtra: true,
    };
    const updated = { ...debt, amortizedCount: (debt.amortizedCount || 0) + n };
    await db.removeMany('transactions', removedList.map((t) => t.id));
    await db.put('transactions', extra);
    await db.put('debts', updated);
    state.transactions = state.transactions.filter((t) => !removedList.includes(t)).concat(extra);
    state.debts = state.debts.map((d) => (d.id === debt.id ? updated : d));
    afterHit(updated, s, damage, { critical: true, reopen: true, hits: n });
  });
}

// ---- Arquivos (compartilhar ou baixar) ----------------------------------

// No celular, abre o menu de compartilhar (salvar no Drive, enviar etc.);
// no computador, baixa o arquivo. Devolve false se a pessoa cancelou.
async function shareFile(blob, name, title) {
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

async function exportBackup() {
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  if (await shareFile(blob, `financas-backup-${core.todayISO()}.json`, 'Backup das finanças')) toast('Backup salvo');
}

// ---- Exportar CSV -------------------------------------------------------

const TYPE_NAME = { income: 'Receita', expense: 'Despesa', transfer: 'Transferência', invoice: 'Pagamento de fatura' };

function openExportCSV() {
  const n = monthTx().length;
  openSheet('Exportar lançamentos', `
    <p class="muted small" style="margin-top:-8px">Arquivo CSV que abre no Excel ou no Google Planilhas. Despesas e pagamentos aparecem com valor negativo.</p>
    <button class="btn" type="button" id="csv-month" ${n ? '' : 'disabled'}>Só ${esc(core.monthLabel(state.month).toLowerCase())} (${n})</button>
    <button class="btn secondary" type="button" id="csv-all" ${state.transactions.length ? '' : 'disabled'}>Todos os lançamentos (${state.transactions.length})</button>
    <button class="btn secondary" type="button" data-close>Cancelar</button>`);
  $('#csv-month').addEventListener('click', () => exportCSV(monthTx(), state.month));
  $('#csv-all').addEventListener('click', () => exportCSV(state.transactions, 'todos'));
}

async function exportCSV(txs, label) {
  const rows = [['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Cartão', 'Conta de destino', 'Valor', 'Situação', 'Parcela', 'Tags']];
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const signed = t.type === 'expense' || t.type === 'invoice' ? -t.amount : t.amount;
    rows.push([
      core.formatDate(t.date), t.description || '', TYPE_NAME[t.type] || t.type,
      t.categoryId ? catById(t.categoryId).name : '',
      t.accountId ? accById(t.accountId).name : '',
      t.cardId ? cardById(t.cardId).name : '',
      t.toAccountId ? accById(t.toAccountId).name : '',
      core.centsToDecimal(signed),
      core.isCardPurchase(t) ? 'Cartão' : t.paid ? 'Pago' : 'Pendente',
      core.seriesLabel(t) || '', (t.tags || []).join(', '),
    ]);
  }
  // O "BOM" no início faz o Excel reconhecer os acentos.
  const blob = new Blob([`﻿${core.toCSV(rows)}`], { type: 'text/csv' });
  if (await shareFile(blob, `lancamentos-${label}.csv`, 'Lançamentos')) { closeSheet(); toast('Planilha exportada'); }
}

// ---- Importar extrato ---------------------------------------------------

async function importStatementFile(file) {
  try {
    const text = statement.decodeText(await file.arrayBuffer());
    const { format, items } = statement.parseStatement(file.name, text);
    openImportPreview(file.name, format, items);
  } catch (err) {
    alert(err.message || 'Não foi possível ler o arquivo.');
  }
}

function openImportPreview(fileName, format, items) {
  const ctx = { dest: state.accounts[0].id, invert: false };
  const rows = items.map((it, i) => ({ ...it, i, categoryId: '', checked: true, touched: false }));
  const catOptions = (type, sel) => state.categories.filter((c) => c.type === type)
    .map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('');

  // Recalcula tipo, duplicados e categoria sugerida de cada linha.
  function prepare() {
    const toCard = ctx.dest.startsWith('card:');
    for (const r of rows) {
      const signed = ctx.invert ? -r.amount : r.amount;
      r.type = signed > 0 ? 'income' : 'expense';
      r.value = Math.abs(signed);
      r.blocked = toCard && r.type === 'income';
      r.dup = statement.isDuplicate({ ...r, amount: signed }, state.transactions);
      const cat = state.categories.find((c) => c.id === r.categoryId);
      if (!cat || cat.type !== r.type) r.categoryId = statement.guessCategory(r.description, r.type, state.transactions, state.categories);
      if (!r.touched) r.checked = !r.dup && !r.blocked;
      if (r.blocked) r.checked = false;
    }
  }

  function listHtml() {
    return rows.map((r) => `<div class="imp-row ${r.checked ? '' : 'off'}">
      <input type="checkbox" data-imp-check="${r.i}" ${r.checked ? 'checked' : ''} ${r.blocked ? 'disabled' : ''} aria-label="Importar ${esc(r.description)}">
      <div class="info"><strong>${esc(r.description)}</strong>
        <small>${core.formatDate(r.date)}${r.dup ? ' · <b class="warn-text">já existe no app</b>' : ''}${r.blocked ? ' · crédito no cartão (não entra)' : ''}</small>
        <select data-imp-cat="${r.i}" aria-label="Categoria">${catOptions(r.type, r.categoryId)}</select></div>
      <strong class="${r.type}">${r.type === 'income' ? '+' : '−'} ${core.formatMoney(r.value)}</strong></div>`).join('');
  }

  function summary() {
    const sel = rows.filter((r) => r.checked);
    const inc = sel.filter((r) => r.type === 'income').reduce((s, r) => s + r.value, 0);
    const exp = sel.filter((r) => r.type === 'expense').reduce((s, r) => s + r.value, 0);
    $('#imp-summary').innerHTML = `<strong>${sel.length} de ${rows.length} selecionado(s)</strong>
      <span class="small"><span class="income">+${core.formatMoney(inc)}</span> · <span class="expense">−${core.formatMoney(exp)}</span></span>`;
    $('#imp-go').disabled = !sel.length;
    $('#imp-go').textContent = sel.length ? `Importar ${sel.length} lançamento(s)` : 'Nada selecionado';
  }

  function refresh() { prepare(); $('#imp-list').innerHTML = listHtml(); summary(); }

  openSheet('Importar extrato', `<div id="imp-sheet">
    <p class="muted small" style="margin-top:-8px">${esc(fileName)} · ${format} · ${items.length} lançamento(s). Revise antes de importar: os repetidos já vêm desmarcados.</p>
    <div class="field"><label for="imp-dest">Importar para</label>
      <select id="imp-dest"><optgroup label="Contas">${accountOptions(ctx.dest)}</optgroup>
        ${state.cards.length ? `<optgroup label="Cartões de crédito">${state.cards.map((c) => `<option value="card:${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</optgroup>` : ''}</select></div>
    <label class="switch"><input type="checkbox" id="imp-invert"><span>Inverter sinais (use se os gastos vierem positivos, como na fatura do cartão)</span></label>
    <div id="imp-list" class="imp-list"></div>
    <div class="imp-summary" id="imp-summary"></div>
    <button class="btn" type="button" id="imp-go">Importar</button>
    <button class="btn secondary" type="button" data-close>Cancelar</button>
  </div>`);
  refresh();

  const sheet = $('#imp-sheet');
  sheet.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'imp-dest') {
      ctx.dest = t.value;
      // Em fatura de cartão, a maioria das linhas são compras: se a maior
      // parte vier positiva, inverte os sinais automaticamente.
      const positives = rows.filter((r) => r.amount > 0).length;
      ctx.invert = ctx.dest.startsWith('card:') ? positives > rows.length / 2 : false;
      $('#imp-invert').checked = ctx.invert;
      rows.forEach((r) => { r.touched = false; });
      refresh();
    } else if (t.id === 'imp-invert') {
      ctx.invert = t.checked;
      rows.forEach((r) => { r.touched = false; });
      refresh();
    } else if (t.dataset.impCheck) {
      const r = rows[Number(t.dataset.impCheck)];
      r.checked = t.checked; r.touched = true;
      t.closest('.imp-row').classList.toggle('off', !t.checked);
      summary();
    } else if (t.dataset.impCat) {
      rows[Number(t.dataset.impCat)].categoryId = t.value;
    }
  });

  $('#imp-go').addEventListener('click', async () => {
    const cardId = ctx.dest.startsWith('card:') ? ctx.dest.slice(5) : null;
    const records = rows.filter((r) => r.checked).map((r) => ({
      id: core.uid(), createdAt: Date.now(), type: r.type, amount: r.value,
      description: r.description.slice(0, 80), date: r.date, categoryId: r.categoryId,
      accountId: cardId ? null : ctx.dest, cardId, toAccountId: null, paid: true, tags: [],
      importId: r.importId || `imp:${r.date}:${r.amount}:${core.normalizeText(r.description)}`,
    }));
    const bad = records.filter((rec) => core.validateTransaction(rec).length);
    if (bad.length) { alert(`${bad.length} linha(s) sem categoria ou com valor inválido. Confira e tente de novo.`); return; }
    await db.putMany('transactions', records);
    state.transactions = state.transactions.concat(records);
    state.month = core.monthKey(records.map((r) => r.date).sort().at(-1));
    state.view = 'list'; state.listMode = 'list'; state.filter = 'all'; state.query = '';
    closeSheet(); render(); window.scrollTo(0, 0);
    toast(`${records.length} lançamento(s) importado(s)`);
  });
}

// ---- Lembretes ----------------------------------------------------------

// Lista de contas pendentes que o service worker lê para avisar com o app
// fechado (Android). É atualizada sempre que a tela muda.
let lastQueue = '';
function syncReminderQueue() {
  const queue = core.upcomingBills(state.transactions, state.cards, core.todayISO(), 120).map((b) => ({
    date: b.date,
    kind: b.kind === 'invoice' ? 'invoice' : b.tx.type,
    title: b.kind === 'invoice' ? `Fatura ${b.invoice.card.name}` : (b.tx.description || catById(b.tx.categoryId).name),
    amount: b.kind === 'invoice' ? b.invoice.remaining : b.tx.amount,
  }));
  const json = JSON.stringify(queue);
  if (json === lastQueue) return;
  lastQueue = json;
  db.setSetting('reminderQueue', queue).catch(() => {});
}

async function swRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  try { return (await navigator.serviceWorker.getRegistration()) || null; } catch { return null; }
}

// Liga/desliga o aviso em segundo plano (Chrome no Android com o app instalado).
async function setupBackgroundReminders() {
  const reg = await swRegistration();
  if (!reg || !('periodicSync' in reg)) return false;
  try {
    if (!state.reminders.notify) { await reg.periodicSync.unregister('lembretes'); return false; }
    const perm = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (perm.state !== 'granted') return false;
    await reg.periodicSync.register('lembretes', { minInterval: 12 * 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}

function reminderText(days) {
  const today = core.todayISO();
  const bills = core.upcomingBills(state.transactions, state.cards, today, days);
  if (!bills.length) return 'Nenhuma conta pendente para os próximos dias.';
  const late = bills.filter((b) => b.overdue).length;
  const first = bills.slice(0, 3).map((b) => (b.kind === 'invoice' ? `Fatura ${b.invoice.card.name}` : b.tx.description || catById(b.tx.categoryId).name)).join(', ');
  return `${late ? `${late} vencida(s). ` : ''}${bills.length} conta(s) pendente(s): ${first}${bills.length > 3 ? '…' : ''}`;
}

function openReminders() {
  const r = state.reminders;
  const supported = 'Notification' in window;
  const opt = (v, label) => `<option value="${v}" ${r.days === v ? 'selected' : ''}>${label}</option>`;
  openSheet('Lembretes', `
    <form id="rem-form" novalidate>
      <p class="muted small" style="margin-top:-8px">A tela inicial mostra o quadro "Contas a vencer" com as contas pendentes vencidas e as que vencem nos próximos dias.</p>
      <div class="field"><label for="r-days">Mostrar contas que vencem</label>
        <select id="r-days">${opt(0, 'Só hoje e vencidas')}${opt(1, 'Até amanhã')}${opt(3, 'Nos próximos 3 dias')}${opt(7, 'Nos próximos 7 dias')}${opt(15, 'Nos próximos 15 dias')}</select></div>
      ${supported ? `<div class="field"><label class="switch"><input type="checkbox" id="r-notify" ${r.notify ? 'checked' : ''}><span>Notificações no celular</span></label></div>
        <p class="muted small">No Android, com o app instalado pelo Chrome, o aviso chega cerca de uma vez por dia, mesmo com o app fechado. No iPhone e no computador, o aviso fica só na tela inicial do app. No app Android nativo (futuro), os lembretes serão exatos.</p>
        <p class="small" id="r-status"></p>`
        : '<p class="muted small">Este navegador não mostra notificações. O aviso fica na tela inicial do app.</p>'}
      <div class="errors" id="r-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${supported ? '<button class="btn secondary" type="button" id="r-test">Testar notificação</button>' : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);

  const askPermission = async () => {
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') {
      $('#r-errors').textContent = 'As notificações estão bloqueadas para este app. Libere nas configurações do navegador.';
      return false;
    }
    return (await Notification.requestPermission()) === 'granted';
  };

  $('#r-test')?.addEventListener('click', async () => {
    if (!(await askPermission())) return;
    const body = reminderText(Number($('#r-days').value));
    const reg = await swRegistration();
    if (reg) await reg.showNotification('Minhas Finanças', { body, icon: 'icons/icon-192.png', tag: 'teste' });
    else new Notification('Minhas Finanças', { body, icon: 'icons/icon-192.png' });
    $('#r-status').textContent = 'Notificação enviada.';
  });

  $('#rem-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    let notify = !!$('#r-notify')?.checked;
    if (notify && !(await askPermission())) { notify = false; $('#r-notify').checked = false; if (!$('#r-errors').textContent) $('#r-errors').textContent = 'Sem permissão para notificar.'; return; }
    state.reminders = { days: Number($('#r-days').value), notify };
    await db.setSetting('reminders', state.reminders);
    const background = await setupBackgroundReminders();
    closeSheet(); render();
    toast(notify ? (background ? 'Lembretes ligados' : 'Salvo. Avisos com o app fechado só no Android com o app instalado.') : 'Lembretes salvos');
  });
}

async function importBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!confirm('Importar este backup vai substituir todos os dados atuais. Continuar?')) return;
    await db.importAll(data);
    await load(); render(); toast('Backup importado');
  } catch (err) {
    alert(err.message || 'Não foi possível ler o arquivo.');
  }
}

// ---- Eventos ------------------------------------------------------------

function bind() {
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
    if (acc) return openAccountForm(state.accounts.find((a) => a.id === acc.dataset.account));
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
        if (!confirm(`Apagar TODOS os lançamentos, contas, cartões, categorias, planejamentos e objetivos deste aparelho?${state.sync.enabled ? ' Com a sincronização ligada, eles também serão apagados do Google Drive e dos outros aparelhos.' : ''} Não dá para desfazer. Dica: exporte um backup antes.`)) return;
        await db.wipeAll();
        await load({ touchDefaults: true }); render(); toast('Dados apagados');
        return;
      case 'sync': return openSyncSheet();
      case 'sync-now': return runSync({ interactive: true });
    }
  });

  // A busca atualiza só a lista (sem redesenhar a tela) para não perder o foco.
  $('#view').addEventListener('input', (e) => {
    if (e.target.id !== 'list-search') return;
    state.query = e.target.value;
    $('#list-results').innerHTML = listResultsHtml();
  });

  $('#view').addEventListener('change', (e) => {
    if (e.target.id === 'import-file' && e.target.files[0]) importBackup(e.target.files[0]);
    if (e.target.id === 'statement-file' && e.target.files[0]) { importStatementFile(e.target.files[0]); e.target.value = ''; }
  });
}

// ---- Tema (claro / escuro) ----------------------------------------------
// Guardado só neste aparelho (localStorage), para o index.html aplicar
// antes de desenhar a tela.

const THEME_KEY = 'financas-theme';
const currentTheme = () => {
  const t = localStorage.getItem(THEME_KEY);
  return t === 'light' || t === 'dark' ? t : 'auto';
};

function setTheme(theme) {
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

const TOKEN_KEY = 'financas-google-token';
let syncRunning = false;
let syncAgain = false;
let syncTimer = null;
let changeCount = 0;

function storedToken() {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || 'null');
    return t && t.expiresAt > Date.now() ? t.token : null;
  } catch { return null; }
}
function saveToken(t) { localStorage.setItem(TOKEN_KEY, JSON.stringify(t)); }
function forgetToken() { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); }

function formatDateTime(ms) {
  if (!ms) return 'nunca';
  const d = new Date(ms);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `hoje às ${time}` : `${d.toLocaleDateString('pt-BR')} às ${time}`;
}

function syncSubtitle() {
  const s = state.sync;
  if (!GOOGLE_CLIENT_ID) return 'Ainda não configurada';
  if (!s.enabled) return 'Desligada · toque para conectar';
  if (s.status === 'syncing') return 'Sincronizando…';
  if (s.status === 'error') return `Erro: ${esc(s.error)}`;
  return `${esc(s.email || 'Conectado')} · ${formatDateTime(s.lastAt)}`;
}

// Faixa na tela inicial quando é preciso um toque para sincronizar.
function syncBanner() {
  const s = state.sync;
  if (!s.enabled) return '';
  if (s.status === 'needs-auth') return '<button class="sync-banner" data-action="sync-now">☁️ Toque para sincronizar com o Google Drive</button>';
  if (s.status === 'error') return `<button class="sync-banner error" data-action="sync-now">⚠️ Não sincronizou: ${esc(s.error)} · tentar de novo</button>`;
  if (s.status === 'syncing') return '<div class="sync-banner muted">☁️ Sincronizando…</div>';
  return '';
}

function setSyncStatus(status, error = '') {
  state.sync.status = status;
  state.sync.error = error;
  // Só redesenha telas que mostram o estado (sem atrapalhar formulários abertos).
  if ((state.view === 'home' || state.view === 'settings') && $('#sheet').hidden) render();
  const info = $('#sync-info');
  if (info) info.textContent = syncSubtitle().replace(/&amp;/g, '&');
}

async function getToken(interactive, consent = false) {
  const saved = storedToken();
  if (saved) return saved;
  if (!interactive) return null;
  const t = await sync.requestToken(GOOGLE_CLIENT_ID, { consent });
  saveToken(t);
  return t.token;
}

// Junta os dados deste aparelho com os do Drive.
// interactive = veio de um toque (pode abrir a janela do Google).
async function runSync({ interactive = false } = {}) {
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

function scheduleSync(delay = 3000) {
  if (!state.sync.enabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => runSync(), delay);
}

function setupSync() {
  db.onChange(() => { changeCount += 1; scheduleSync(); });
  window.addEventListener('online', () => scheduleSync(500));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - state.sync.lastAt > 60000) scheduleSync(500);
  });
  if (state.sync.enabled) { sync.preload(); runSync(); }
}

async function connectSync() {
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

async function disconnectSync({ deleteRemote = false } = {}) {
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

function openSyncSheet() {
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
    <p class="small muted">O app sincroniza sozinho ao abrir e depois de cada alteração. Por segurança, o acesso do Google vale cerca de 1 hora: depois disso, aparece um aviso na tela inicial pedindo um toque para sincronizar.</p>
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

// ---- Início -------------------------------------------------------------

// Qualquer erro inesperado vira um aviso na tela (em vez de o botão "não fazer nada").
function showUnexpectedError(error) {
  console.error(error);
  toast(`Algo deu errado: ${error?.message || error}. Feche e abra o app de novo.`);
}

async function start() {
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
  setupSync();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js')
      .then(() => { if (state.reminders.notify) setupBackgroundReminders(); })
      .catch((err) => console.warn('SW:', err));
  }
}

start();
