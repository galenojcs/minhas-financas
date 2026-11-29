// Telas principais: início, lançamentos, calendário, relatórios, contas,
// orçamento e ajustes. render() redesenha a tela atual.
import * as core from './core.js?v=33';
import { donut, bars, line } from './charts.js?v=33';
import { bossesHomeCard, checkBossAttacks, heroPanel, viewBosses } from './arena.js?v=33';
import { syncReminderQueue } from './files.js?v=33';
import { goalMini, viewGoals } from './goals-ui.js?v=33';
import { syncBanner, syncSubtitle } from './sync-ui.js?v=33';
import { $, accById, cardById, catById, centsToInput, closeSheet, currentTheme, emptyState, esc, formatDateTime, monthTx, openSheet, planFor, state } from './ui.js?v=33';

export const TITLES = { settings: 'Ajustes', goals: 'Objetivos', bosses: 'Arena' };

export function render() {
  const monthNav = !TITLES[state.view];
  $('#month-label').textContent = monthNav ? core.monthLabel(state.month) : TITLES[state.view];
  $('#prev-month').style.visibility = monthNav ? '' : 'hidden';
  $('#next-month').style.visibility = monthNav ? '' : 'hidden';
  document.querySelectorAll('.tabbar button').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === state.view));
  const views = { home: viewHome, list: viewList, accounts: viewAccounts, budget: viewBudget, settings: viewSettings, reports: viewReports, goals: viewGoals, bosses: viewBosses };
  // Durante o desenho os dados não mudam: as faturas são calculadas uma vez.
  core.withCache(() => {
    $('#view').innerHTML = views[state.view]();
    if (state.view === 'bosses' || state.view === 'home') checkBossAttacks();
    syncReminderQueue();
  });
}

export function txRow(t) {
  const onCard = core.isCardPurchase(t);
  let c;
  let where;
  if (t.type === 'transfer') {
    const into = core.isInvestment(accById(t.toAccountId));
    const out = core.isInvestment(accById(t.accountId));
    c = into && !out ? { name: 'Aplicação', icon: '📈', color: '#2e9d6a' }
      : out && !into ? { name: 'Resgate', icon: '💰', color: '#c9a227' }
        : { name: 'Transferência', icon: '🔁', color: '#5b6cf0' };
    where = `${esc(accById(t.accountId).name)} → ${esc(accById(t.toAccountId).name)}`;
  } else if (t.type === 'yield') {
    c = t.amount >= 0 ? { name: 'Rendimento', icon: '📈', color: '#2e9d6a' } : { name: 'Desvalorização', icon: '📉', color: '#e0506b' };
    where = esc(accById(t.accountId).name);
  } else if (t.type === 'invoice') {
    const card = cardById(t.cardId);
    c = { name: `Fatura ${card.name}`, icon: '💳', color: card.color };
    const from = t.financed ? `⚔️ ${state.debts.find((d) => d.id === t.debtId)?.name || 'Parcelamento'}` : accById(t.accountId).name;
    where = `${esc(from)} → ${esc(card.icon)} ${esc(card.name)} (${core.monthShort(t.invoiceKey)})`;
  } else {
    c = catById(t.categoryId);
    where = `${esc(c.name)} · ${onCard ? `${esc(cardById(t.cardId).icon)} ${esc(cardById(t.cardId).name)}` : esc(accById(t.accountId).name)}`;
  }
  const isYield = t.type === 'yield';
  const sign = t.type === 'income' || (isYield && t.amount > 0) ? '+' : t.type === 'expense' || (isYield && t.amount < 0) ? '−' : '';
  const amtClass = isYield ? (t.amount < 0 ? 'expense' : 'income') : t.type;
  const series = core.seriesLabel(t);
  // Compras no cartão e faturas parceladas não têm "pago/pendente": quem diz
  // isso é a fatura. Pagamento de fatura pode estar agendado (data futura).
  const togglable = !onCard && !t.financed && !isYield;
  const late = togglable && !t.paid && core.isLate(t.date);
  const payLabel = t.paid ? 'Marcar como pendente' : (t.type === 'income' ? 'Marcar como recebido' : 'Marcar como pago');
  return `<div class="tx ${togglable && !t.paid ? 'pending' : ''}">
    <button class="tx-main" data-edit="${esc(t.id)}">
      <span class="ico" style="background:${c.color}22">${esc(c.icon)}</span>
      <span class="info"><strong>${esc(t.description || c.name)}${series ? ` <em class="tag">${esc(series)}</em>` : ''}</strong>
        <span>${where} · ${core.formatDate(t.date)}${late ? ` · <b class="expense">${t.type === 'income' ? 'atrasado' : 'vencido'}</b>` : ''}${t.tags?.length ? ` · <span class="tx-tags">${t.tags.map((x) => `#${esc(x)}`).join(' ')}</span>` : ''}</span></span>
      <span class="amt ${amtClass}">${sign} ${core.formatMoney(Math.abs(t.amount))}</span>
    </button>
    ${togglable
      ? `<button class="pay-btn ${t.paid ? 'on' : ''}" data-toggle="${esc(t.id)}" aria-label="${payLabel}" title="${payLabel}">${t.paid ? '✓' : ''}</button>`
      : `<span class="pay-btn card-mark" title="${isYield ? 'Rendimento' : onCard ? 'Compra no cartão' : 'Pagamento de fatura'}" aria-hidden="true">${isYield ? '📈' : '💳'}</span>`}
  </div>`;
}
// Cartãozinho com a fatura atual, limite usado e botão para abrir.
export function cardTile(card) {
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

export function viewHome() {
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
  const inv = core.investmentsTotal(state.accounts, state.transactions, state.month);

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

    ${inv.count ? `<button class="card invest-tile" data-go="accounts">
      <span class="ico">📈</span>
      <span class="info"><small class="muted">Investido</small><strong>${core.formatMoney(inv.balance)}</strong></span>
      <span class="yield"><small class="muted">Rendeu no mês</small>
        <strong class="${inv.yieldMonth < 0 ? 'expense' : 'income'}">${inv.yieldMonth < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(inv.yieldMonth))}</strong></span>
    </button>` : ''}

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
export function searchText(t) {
  const parts = [t.description, core.formatMoney(t.amount), centsToInput(t.amount), ...(t.tags || []).map((x) => `#${x} ${x}`)];
  if (t.categoryId) parts.push(catById(t.categoryId).name);
  if (t.accountId) parts.push(accById(t.accountId).name);
  if (t.toAccountId) parts.push(accById(t.toAccountId).name);
  if (t.cardId) parts.push(cardById(t.cardId).name);
  if (t.type === 'transfer') parts.push('transferencia');
  if (t.type === 'invoice') parts.push('fatura pagamento');
  return core.normalizeText(parts.join(' '));
}

export const activeFilterCount = () => Object.values(state.listFilter).filter(Boolean).length;
// Com texto na busca, procura em todos os meses; sem texto, só no mês aberto.
export function filteredList() {
  const q = core.normalizeText(state.query);
  let txs = q ? state.transactions : monthTx();
  if (q) {
    const words = q.split(/\s+/);
    txs = txs.filter((t) => { const text = searchText(t); return words.every((w) => text.includes(w)); });
  }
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

// Busca em todos os meses pode achar centenas de lançamentos: mostra os
// LIST_PAGE mais recentes e um botão "Mostrar mais" (desenhar tudo de uma vez
// travava a digitação no celular). Nova busca ou filtro volta para o começo.
export const LIST_PAGE = 100;
let listPage = { sig: '', limit: LIST_PAGE };
export function showMoreResults() { listPage.limit += 2 * LIST_PAGE; }

export function listResultsHtml() {
  const txs = filteredList();
  const sum = core.summarize(txs);
  const searching = !!core.normalizeText(state.query) || activeFilterCount() || state.filter !== 'all';
  const sig = JSON.stringify([state.query, state.filter, state.listFilter, state.month]);
  if (sig !== listPage.sig) listPage = { sig, limit: LIST_PAGE };
  const shown = searching && txs.length > listPage.limit ? core.sortByDateDesc(txs).slice(0, listPage.limit) : txs;
  const groups = core.groupByDay(shown);
  // "Saldo no fim do dia" só faz sentido vendo o mês inteiro, sem filtros.
  const showDayBalance = !searching;
  return `
    ${searching ? `<p class="muted small result-info">${txs.length} lançamento(s)${state.query.trim() ? ' em todos os meses' : ''} ·
      <span class="income">+${core.formatMoney(sum.income)}</span> · <span class="expense">−${core.formatMoney(sum.expense)}</span>${shown.length < txs.length ? ` · mostrando os ${shown.length} mais recentes` : ''}</p>` : ''}
    ${groups.length ? groups.map((g) => `
      <div class="day">
        <div class="day-head"><span>${core.formatDate(g.date)}</span>
          <span class="${g.total >= 0 ? 'income' : 'expense'}">${g.total ? core.formatMoney(g.total) : ''}</span></div>
        <div class="tx-list">${g.items.map(txRow).join('')}</div>
        ${showDayBalance ? `<div class="day-balance">Saldo no fim do dia <strong>${core.formatMoney(core.balanceAtEndOfDay(state.accounts, state.transactions, g.date))}</strong></div>` : ''}
      </div>`).join('')
      : emptyState('📭', searching ? 'Nada encontrado.' : 'Nenhum lançamento neste mês.')}
    ${shown.length < txs.length ? `<button class="btn secondary" type="button" data-action="list-more">Mostrar mais (faltam ${txs.length - shown.length})</button>` : ''}`;
}

export function viewList() {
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

export function openListFilters() {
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

export function viewCalendar() {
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
    // Pagamento de fatura já feito aparece pela própria fatura; agendado é conta a pagar.
    if (core.isCardPurchase(t) || t.financed || (t.type === 'invoice' && t.paid)) continue;
    if (!t.paid) add(t.date, t.type === 'income' ? 'in' : 'out');
    else add(t.date, 'done');
  }
  for (const i of invoices) add(i.due, i.remaining ? 'out' : 'done');
  const pending = core.pendingSummary(txs);
  const toPay = pending.expense + invoices.reduce((s, i) => s + i.remaining, 0);
  const toReceive = pending.income;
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

export function invoiceItem(i) {
  const label = i.remaining ? (i.status === 'overdue' ? 'Vencida em' : 'Vence em') : 'Paga · venceu em';
  return `<button class="menu-item" data-card="${esc(i.card.id)}" data-invoice="${esc(i.key)}">
    <span class="e">${esc(i.card.icon)}</span><div>Fatura ${esc(i.card.name)}
    <small class="${i.status === 'overdue' ? 'expense' : ''}">${label} ${core.formatDate(i.due)}</small></div>
    <strong class="${i.remaining ? 'expense' : 'income'}">${core.formatMoney(i.remaining || i.total)}</strong></button>`;
}

// ---- Relatórios ---------------------------------------------------------

export function viewReports() {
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

export function viewAccounts() {
  const current = core.accountBalances(state.accounts, state.transactions, { paidOnly: true });
  const forecast = core.forecastByAccount(state.accounts, state.transactions, state.month, state.cards);
  const endLabel = core.formatDate(core.monthEnd(state.month)).slice(0, 5);
  const best = core.bestCardToday(state.cards);
  const cash = core.cashAccounts(state.accounts);
  const invest = core.investmentAccounts(state.accounts);
  const sumOf = (map, list) => list.reduce((s, a) => s + (map.get(a.id) || 0), 0);
  const inv = core.investmentsTotal(state.accounts, state.transactions, state.month);
  const signed = (v) => `${v < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(v))}`;
  return `
    <section class="hero">
      <div class="label">Saldo atual nas contas</div>
      <div class="big">${core.formatMoney(sumOf(current, cash))}</div>
      <div class="split">
        <div><small>Previsto em ${endLabel}</small><strong>${core.formatMoney(sumOf(forecast, cash))}</strong></div>
        ${invest.length ? `<div><small>Investido</small><strong>${core.formatMoney(inv.balance)}</strong></div>`
    : `<div><small>Contas</small><strong>${cash.length}</strong></div>`}
      </div>
    </section>
    ${cash.map((a) => `
      <button class="card account" data-account="${esc(a.id)}">
        <span class="ico" style="background:${a.color}22">${esc(a.icon)}</span>
        <span class="info"><strong>${esc(a.name)}</strong>
          <span class="muted small">Previsto em ${endLabel}: <span class="${forecast.get(a.id) < 0 ? 'expense' : ''}">${core.formatMoney(forecast.get(a.id))}</span></span></span>
        <span class="amt ${current.get(a.id) < 0 ? 'expense' : ''}">${core.formatMoney(current.get(a.id))}</span>
      </button>`).join('')}
    <button class="btn" data-action="new-account">Nova conta</button>
    ${state.accounts.length > 1 ? '<button class="btn secondary" data-action="new-transfer">Transferir entre contas</button>' : ''}

    <h3 class="section-title" style="margin-top:26px">📈 Investimentos</h3>
    ${invest.length ? `<section class="card stats">
        <div><small>Você colocou</small><strong>${core.formatMoney(inv.applied)}</strong></div>
        <div><small>Rendeu no mês</small><strong class="${inv.yieldMonth < 0 ? 'expense' : 'income'}">${signed(inv.yieldMonth)}</strong></div>
        <div><small>Rendeu no total</small><strong class="${inv.yieldTotal < 0 ? 'expense' : 'income'}">${signed(inv.yieldTotal)}</strong></div>
      </section>
      ${invest.map((a) => {
    const s = core.investmentSummary(a, state.transactions, state.month);
    return `<button class="card account" data-account="${esc(a.id)}">
        <span class="ico" style="background:${a.color}22">${esc(a.icon)}</span>
        <span class="info"><strong>${esc(a.name)}</strong>
          <span class="muted small">Rendeu no mês: <span class="${s.yieldMonth < 0 ? 'expense' : 'income'}">${signed(s.yieldMonth)}</span></span></span>
        <span class="amt">${core.formatMoney(s.balance)}</span>
      </button>`;
  }).join('')}`
    : `<section class="card">${emptyState('📈', 'Cadastre onde você investe (Tesouro, CDB, poupança, corretora). Aplicar vira transferência, não despesa: o dinheiro só muda de lugar.')}</section>`}
    <button class="btn" data-action="new-investment">Novo investimento</button>

    <h3 class="section-title" style="margin-top:26px">Cartões de crédito</h3>
    ${best && state.cards.length > 1 ? `<div class="card hint">💡 Melhor cartão para comprar hoje: <strong>${esc(best.card.name)}</strong>
      <span class="muted small">(${best.days} dias até pagar, vence ${core.formatDate(best.due)})</span></div>` : ''}
    ${state.cards.map(cardTile).join('') || `<section class="card">${emptyState('💳', 'Cadastre seus cartões para acompanhar faturas, limite e parcelas.')}</section>`}
    <button class="btn" data-action="new-card">Novo cartão</button>`;
}

export function budgetRow(s) {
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
export function planStatus(month = state.month) {
  const plan = planFor(month);
  if (!plan) return null;
  const expenses = core.planExpenses(state.transactions, state.cards, month, plan.cardMode);
  const status = core.budgetStatus(expenses, state.categories, core.planBudgets(plan));
  return { plan, expenses, status, totals: core.planTotals(plan) };
}

export function viewBudget() {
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

export function viewSettings() {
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
      ${item('export', '💾', 'Exportar backup', `Salva um arquivo com todos os seus dados · último: ${state.backupAt ? formatDateTime(state.backupAt) : 'nunca'}`)}
      ${item('import', '📂', 'Importar backup', 'Substitui os dados atuais pelos do arquivo')}
      ${state.undo ? item('undo-restore', '↩️', `Desfazer: ${esc(state.undo.reason)}`, `Volta os dados como estavam em ${formatDateTime(state.undo.at)}`) : ''}
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <p class="muted small storage-note">${state.persisted === true
        ? '🔒 Este navegador guarda os dados de forma permanente: não apaga sozinho.'
        : state.persisted === false
          ? '⚠️ Este navegador pode apagar os dados se faltar espaço ou se o app ficar muito tempo sem uso. Instale o app na tela inicial e mantenha a sincronização ligada.'
          : '⚠️ Não foi possível confirmar se o navegador guarda os dados para sempre. Mantenha a sincronização ligada.'}</p>
    </section>
    <section class="card">
      ${item('reset', '🗑️', 'Apagar todos os dados', 'Não dá para desfazer')}
    </section>
    <p class="muted small" style="text-align:center">${state.transactions.length} lançamento(s) em ${state.accounts.length} conta(s) neste aparelho.<br>Os dados não saem do seu celular.</p>`;
}

// ---- Painel inferior (sheet) --------------------------------------------
