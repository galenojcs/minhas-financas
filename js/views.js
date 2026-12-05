// Telas principais: início, lançamentos, calendário, relatórios, contas,
// orçamento e ajustes. render() redesenha a tela atual.
import * as core from './core.js?v=88';
import { donut, bars, line } from './charts.js?v=88';
import { arenaHomeCard, checkBossAttacks, viewBosses } from './arena.js?v=88';
import { syncReminderQueue } from './files.js?v=88';
import { goalMini, viewGoals } from './goals-ui.js?v=88';
import { syncBanner, syncSubtitle } from './sync-ui.js?v=88';
import { $, accById, cardById, catById, centsToInput, closeSheet, currentTheme, emptyState, esc, formatDateTime, monthTx, openSheet, planFor, render, setRenderer, state } from './ui.js?v=88';
import { txRow } from './rows.js?v=88';

// Versão carregada (vem do endereço deste arquivo, ex.: views.js?v=N).
const APP_VERSION = new URL(import.meta.url).searchParams.get('v') || '?';

export { render, txRow };

setRenderer(() => renderView());

// Ícones simples de uma cor (seguem a cor do texto), no lugar de emojis
// coloridos nos botões e nos resumos.
const SVG = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  money: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  chart: '<path d="M4 19h16"/><path d="M5 15l4-4 3 3 6-7"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  list: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
export const icon = (name) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[name]}</svg>`;

export const TITLES = { settings: 'Ajustes', goals: 'Objetivos', bosses: 'Arena', cards: 'Cartões de crédito', categories: 'Categorias' };

// Desenha a tela atual (registrada no ui.js: os outros módulos chamam ui.render).
function renderView() {
  const monthNav = !TITLES[state.view];
  $('#month-label').textContent = monthNav ? core.monthLabel(state.month) : TITLES[state.view];
  $('#prev-month').style.visibility = monthNav ? '' : 'hidden';
  $('#next-month').style.visibility = monthNav ? '' : 'hidden';
  document.querySelectorAll('.tabbar button').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === state.view));
  const views = { home: viewHome, list: viewList, accounts: viewAccounts, budget: viewBudget, settings: viewSettings, cards: viewCards, reports: viewReports, goals: viewGoals, bosses: viewBosses, categories: viewCategories, performance: viewPerformance, drain: viewDrain };
  // Durante o desenho os dados não mudam: as faturas são calculadas uma vez.
  core.withCache(() => {
    $('#view').dataset.view = state.view; // o CSS alarga o Início no computador
    $('#view').innerHTML = views[state.view]();
    if (state.view === 'bosses' || state.view === 'home') checkBossAttacks();
    syncReminderQueue();
  });
}

// Bloco "Cartões de crédito" do Início, com duas abas:
//   abertas: a fatura atual de cada cartão (ainda recebendo compras)
//   fechadas: a última fatura que já fechou (a pagar, paga ou vencida)
const INV_BADGE = { closed: 'warn', overdue: 'expense', paid: 'income', scheduled: 'warn', financed: '', empty: '', open: '' };
// Fatura do mês escolhido no Início: a que VENCE naquele mês (fecha dia 30 e
// vence dia 10 → dezembro mostra a que fechou em 30/11 e vence em 10/12).
// "Faturas fechadas" mostra a fatura anterior a essa.
const homeOpenKey = (card) => {
  const m = state.month;
  return core.monthKey(core.invoiceDates(card, m).due) === m ? m : core.shiftMonth(m, -1);
};
function homeCardsSection(today) {
  const closedTab = state.homeCardTab === 'closed';
  const thisMonth = state.month === core.monthKey(today);
  let total = 0;
  const rows = state.cards.map((card) => {
    const openKey = homeOpenKey(card);
    const key = closedTab ? core.shiftMonth(openKey, -1) : openKey;
    const inv = core.invoiceInfo(card, state.transactions, key, today);
    const covered = inv.paid + inv.credit;
    const amount = covered ? inv.remaining : inv.total;
    total += amount;
    const usage = core.cardUsage(card, state.transactions);
    const pct = Math.min(100, Math.round(usage.ratio * 100));
    const level = usage.ratio >= 1 ? 'over' : usage.ratio >= 0.8 ? 'warn' : 'ok';
    const when = closedTab
      ? `Fatura de ${esc(core.monthLabel(key).toLowerCase())} · vence ${core.formatDate(inv.due)}`
      : `${inv.closing < today ? 'Fechou' : 'Fecha'} em ${core.formatDate(inv.closing)} · vence ${core.formatDate(inv.due).slice(0, 5)}`;
    const paidOff = covered && !inv.remaining && inv.total;
    return `<button type="button" class="ccard-row" data-card="${esc(card.id)}" data-invoice="${esc(key)}">
      <span class="ico" style="background:${card.color || '#5b6cf0'}22">${esc(card.icon)}</span>
      <span class="ccard-info"><strong>${esc(card.name)}</strong><small>${when}</small>
        ${closedTab && inv.total ? `<span class="badge ${INV_BADGE[inv.status] || ''}">${core.INVOICE_STATUS[inv.status]}</span>` : ''}
        ${covered && inv.total ? `<small>Fatura ${core.formatMoney(inv.total)} · pago ${core.formatMoney(inv.paid + inv.credit)}</small>` : ''}</span>
      <span class="ccard-amt ${paidOff ? 'income' : 'expense'}">${core.formatMoney(paidOff ? inv.total : amount)}</span>
      ${!closedTab && thisMonth && usage.limit ? `<span class="ccard-limit"><span class="bar ${level}"><span style="width:${pct}%"></span></span>
        <span class="bottom"><span>${pct}% do limite</span><span>Disponível ${core.formatMoney(usage.available)}</span></span></span>` : ''}
    </button>`;
  }).join('');
  const tab = (v, label) => `<button type="button" data-card-tab="${v}" class="${(state.homeCardTab || 'open') === v ? 'on transfer-on' : ''}" aria-pressed="${(state.homeCardTab || 'open') === v}">${label}</button>`;
  return `<section class="card ccards"><div class="card-head"><h3>💳 Cartões de crédito</h3>
      <button class="chip" data-go="cards">Ver mais</button></div>
    <div class="segmented ccard-tabs">${tab('open', 'Fatura do mês')}${tab('closed', 'Fatura anterior')}</div>
    ${rows}
    <div class="cards-total"><span>${closedTab ? 'Total a pagar' : 'Total'}</span><strong>${core.formatMoney(total)}</strong></div>
  </section>`;
}

// Início → "Últimos lançamentos": um bloco por cartão com as compras do mês,
// fechado até um toque (o estado aberto é guardado à parte da lista).
function homeCardGroups(txs) {
  const byCard = new Map(state.cards.map((c) => [c.id, []]));
  for (const t of txs.filter(core.isCardPurchase)) {
    if (!byCard.has(t.cardId)) byCard.set(t.cardId, []);
    byCard.get(t.cardId).push(t);
  }
  return [...byCard].filter(([, items]) => items.length).map(([id, items]) => {
    const card = cardById(id);
    const key = `home:${id}`;
    return `
      <details class="card-group home-card-group" data-card-group="${esc(key)}" style="--card-color:${esc(card.color || 'var(--primary)')}"${openCardGroups.has(key) ? ' open' : ''}>
        <summary class="card-group-head"><strong><span class="chev" aria-hidden="true">▸</span> ${esc(card.icon || '💳')} ${esc(card.name)}</strong>
          <span><small class="muted">${items.length} lanç. · </small><span class="expense">− ${core.formatMoney(core.summarize(items).expense)}</span></span></summary>
        <div class="tx-list">${core.sortByDateDesc(items).map(txRow).join('')}</div>
      </details>`;
  }).join('');
}

// Cartão de resumo do topo (só no computador: Início e Lançamentos).
const kpi = (attrs, ico, cls, label, value) => `<button class="card kpi" ${attrs}>
    <span class="kpi-ico ${cls}" aria-hidden="true">${ico}</span>
    <span class="kpi-txt"><small>${label}</small><strong>${value}</strong></span><span class="kpi-go" aria-hidden="true">›</span></button>`;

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
  // Compras no cartão ficam num bloco por cartão (fechado até um toque); as 5
  // linhas de "Últimos lançamentos" ficam para o resto do mês.
  const recent = core.sortByDateDesc(txs.filter((t) => !core.isCardPurchase(t))).slice(0, 5);
  const recentCards = homeCardGroups(txs);
  const endLabel = core.formatDate(core.monthEnd(state.month)).slice(0, 5);
  const today = core.todayISO();
  // Contas a vencer do mês escolhido: só o que vence (ou venceu) dentro dele.
  const monthLast = core.monthEnd(state.month);
  const bills = core.upcomingBills(state.transactions, state.cards, today, Math.max(0, core.daysBetween(today, monthLast)))
    .filter((b) => core.monthKey(b.date) === state.month);
  const lateCount = bills.filter((b) => b.overdue).length;
  const billTx = bills.filter((b) => b.kind === 'tx').slice(0, 6);
  const billInv = bills.filter((b) => b.kind === 'invoice');
  const activeGoals = state.goals.filter((g) => core.goalProgress(g).status !== 'done');
  // Fatura que já aparece em "Contas a vencer" não se repete em "Faturas a pagar".
  const shownInv = new Set(billInv.map((b) => `${b.invoice.card.id}|${b.invoice.key}`));
  const otherInvoices = invoicesDue.filter((i) => !shownInv.has(`${i.card.id}|${i.key}`));
  const inv = core.investmentsTotal(state.accounts, state.transactions, state.month);
  // Faturas atuais dos cartões: o que ainda falta pagar (para o resumo).
  const cardsDue = state.cards.reduce((s, c) => {
    const i = core.invoiceInfo(c, state.transactions, homeOpenKey(c), today);
    return s + (i.paid + i.credit ? i.remaining : i.total);
  }, 0);
  // Cada bloco tem a ordem do celular (uma coluna); no computador os blocos
  // se dividem em duas colunas (veja .home-cols no CSS).
  // Quadros escondidos em Ajustes → "Quadros do Início" não aparecem.
  const block = (order, html, id) => (html && !state.homeHidden.has(id) ? `<div class="home-block" style="order:${order}">${html}</div>` : '');
  const shown = (id) => !state.homeHidden.has(id);
  const byIncome = shown('incomeCats') ? core.expensesByCategory(txs, state.categories, 'income') : [];
  const perf = shown('economy') ? core.monthPerformance(state.transactions, state.categories, state.month) : null;

  return `${syncBanner()}
    <section class="kpis" aria-label="Resumo do mês">
      ${kpi('data-go="accounts"', '🏦', 'k-bal', 'Saldo atual', core.formatMoney(current))}
      ${kpi('data-go="list" data-filter-go="income"', '↑', 'k-in', 'Receitas', core.formatMoney(sum.income))}
      ${kpi('data-go="list" data-filter-go="expense"', '↓', 'k-out', 'Despesas', core.formatMoney(sum.expense))}
      ${state.cards.length ? kpi('data-go="cards"', '💳', 'k-main', 'Cartões de crédito', core.formatMoney(cardsDue))
    : kpi('data-go="list" data-filter-go="pending"', '⏳', 'k-out', 'A pagar', core.formatMoney(pending.expense))}
    </section>
    <section class="hero">
      <div class="label">Saldo atual</div>
      <div class="big">${core.formatMoney(current)}</div>
      <div class="split">
        <div><small>Receitas do mês</small><strong>${core.formatMoney(sum.income)}</strong></div>
        <div><small>Despesas do mês</small><strong>${core.formatMoney(sum.expense)}</strong></div>
      </div>
    </section>

    <div class="home-cols">
    <div class="home-col">
    ${block(11, `<section class="card"><div class="card-head"><h3>Despesas por categoria</h3>
      <button class="chip" data-go="reports" data-report-go="categories">Relatórios</button></div>
      ${byCat.length ? donut(byCat) : emptyState('🍩', 'Nenhuma despesa neste mês.')}</section>`, 'categories')}

    ${block(11, `<section class="card"><div class="card-head"><h3>Receitas por categoria</h3>
      <button class="chip" data-go="reports" data-report-go="categories" data-report-type-go="income">Relatórios</button></div>
      ${byIncome.length ? donut(byIncome) : emptyState('💰', 'Nenhuma receita neste mês.')}</section>`, 'incomeCats')}

    ${block(12, `<section class="card"><div class="card-head"><h3>Últimos 6 meses</h3>
      <button class="chip" data-go="reports" data-report-go="monthly">Ver mais</button></div>
      ${bars(core.monthlySeries(state.transactions, state.month, 6))}</section>`, 'months')}

    ${block(13, `<section class="card"><div class="card-head"><h3>Últimos lançamentos</h3>
      ${txs.length > 5 ? '<button class="chip" data-go="list">Ver todos</button>' : ''}</div>
      ${recent.length || recentCards ? `${recentCards}<div class="tx-list flat">${recent.map(txRow).join('')}</div>`
        : emptyState('🪙', 'Toque no <strong>+</strong> para registrar seu primeiro lançamento.')}
    </section>`, 'recent')}

    ${block(10, activeGoals.length ? `<section class="card"><div class="card-head"><h3>🏆 Objetivos</h3>
      <button class="chip" data-go="goals">Ver todos</button></div>
      ${activeGoals.slice(0, 2).map(goalMini).join('')}</section>` : '', 'goals')}

    ${block(3, inv.count ? `<button class="card invest-tile" data-go="accounts">
      <span class="ico">📈</span>
      <span class="info"><small class="muted">Investido</small><strong>${core.formatMoney(inv.balance)}</strong></span>
      <span class="yield"><small class="muted">Rendeu no mês</small>
        <strong class="${inv.yieldMonth < 0 ? 'expense' : 'income'}">${inv.yieldMonth < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(inv.yieldMonth))}</strong></span>
    </button>` : '', 'invest')}

    ${block(8, arenaHomeCard(), 'arena')}
    </div>
    <div class="home-col">
    ${block(2, `<section class="card stats">
      <div title="Saldo previsto em ${endLabel}"><small>Fim do mês</small><strong class="${forecast < 0 ? 'expense' : ''}">${core.formatMoney(forecast)}</strong></div>
      <button data-go="list" data-filter-go="pending"><small>A receber</small><strong class="income">${core.formatMoney(pending.income)}</strong></button>
      <button data-go="list" data-filter-go="pending"><small>A pagar</small><strong class="expense">${core.formatMoney(pending.expense)}</strong></button>
    </section>`, 'stats')}

    ${block(4, bills.length ? `<section class="card"><div class="card-head"><h3>🔔 Contas a vencer</h3>
      <button class="chip" data-go="list" data-mode-go="calendar">Calendário</button></div>
      <p class="muted small" style="margin:-4px 0 8px">${lateCount ? `<span class="expense">${lateCount} vencida(s)</span> · ` : ''}pendentes em ${esc(core.monthLabel(state.month).toLowerCase())}</p>
      ${billInv.map((b) => invoiceItem(b.invoice)).join('')}
      ${billTx.length ? `<div class="tx-list flat">${billTx.map((b) => txRow(b.tx)).join('')}</div>` : ''}
      ${bills.length - billInv.length > billTx.length ? `<p class="muted small" style="margin:8px 0 0">e mais ${bills.length - billInv.length - billTx.length} no calendário.</p>` : ''}</section>` : '', 'bills')}

    ${block(7, state.cards.length ? homeCardsSection(today) : '', 'cards')}

    ${block(5, status.length ? `<section class="card"><h3>⚠️ Atenção ao orçamento</h3>
      ${status.slice(0, 3).map(budgetRow).join('')}</section>` : '', 'budget')}

    ${block(6, otherInvoices.length ? `<section class="card"><h3>💳 Faturas a pagar neste mês</h3>
      ${otherInvoices.map(invoiceItem).join('')}</section>` : '', 'invoices')}

    ${block(6, perf && (perf.income || perf.expense) ? `<button class="card perf-mini" data-go="performance">
      <span class="perf-mini-ico" aria-hidden="true">${perf.savedPct === null || perf.savedPct < 0 ? '🥀' : '🌱'}</span>
      <span><small class="muted">Economia do mês</small><strong>${perf.savedPct === null ? 'Sem receitas no mês' : perf.savedPct >= 0 ? `Você guardou <span class="income">${perf.savedPct}%</span> dos ganhos` : `Gastou <span class="expense">${-perf.savedPct}%</span> a mais do que ganhou`}</strong></span>
      <span class="kpi-go" aria-hidden="true">›</span></button>` : '', 'economy')}

    ${block(6, shown('interest') ? interestTile(today) : '', 'interest')}

    </div>
    </div>`;
}
// Texto pesquisável de um lançamento (descrição, categoria, conta, cartão, valor).
export function searchText(t) {
  const parts = [t.description, core.formatMoney(t.amount, true), centsToInput(t.amount), ...(t.tags || []).map((x) => `#${x} ${x}`)];
  if (t.categoryId) parts.push(catById(t.categoryId).name);
  if (t.accountId) parts.push(accById(t.accountId).name);
  if (t.toAccountId) parts.push(accById(t.toAccountId).name);
  if (t.cardId) parts.push(cardById(t.cardId).name);
  if (t.type === 'transfer') parts.push('transferencia');
  if (t.type === 'invoice') parts.push(t.advance ? 'fatura adiantamento' : 'fatura pagamento');
  return core.normalizeText(parts.join(' '));
}

// Cartão escolhido no filtro "Cartões" ('' se for todos ou se foi removido).
const selectedCard = () => (state.cards.some((c) => c.id === state.filterCard) ? state.filterCard : '');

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
  else if (state.filter === 'card') {
    // Compras no cartão e pagamentos de fatura; um cartão só, se escolhido.
    const id = selectedCard();
    txs = txs.filter((t) => t.cardId && (!id || t.cardId === id));
  } else if (state.filter !== 'all') txs = txs.filter((t) => t.type === state.filter);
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

// Blocos de cartão que o usuário abriu: continuam abertos quando a lista é
// redesenhada (busca, edição de um lançamento). "toggle" não borbulha, por
// isso o ouvinte fica na captura.
const openCardGroups = new Set();
document.addEventListener('toggle', (e) => {
  const id = e.target?.dataset?.cardGroup;
  if (id === undefined) return;
  if (e.target.open) openCardGroups.add(id); else openCardGroups.delete(id);
}, true);

export function listResultsHtml() {
  const txs = filteredList();
  const sum = core.summarize(txs);
  const searching = !!core.normalizeText(state.query) || activeFilterCount() || state.filter !== 'all';
  const sig = JSON.stringify([state.query, state.filter, state.filterCard, state.listFilter, state.month]);
  if (sig !== listPage.sig) listPage = { sig, limit: LIST_PAGE };
  const shown = searching && txs.length > listPage.limit ? core.sortByDateDesc(txs).slice(0, listPage.limit) : txs;
  // "Saldo no fim do dia" só faz sentido vendo o mês inteiro, sem filtros.
  const showDayBalance = !searching;
  const dayHtml = (g, balance = showDayBalance) => `
      <div class="day">
        <div class="day-head"><span>${core.formatDate(g.date)}</span>
          <span class="${g.total >= 0 ? 'income' : 'expense'}">${g.total ? core.formatMoney(g.total) : ''}</span></div>
        <div class="tx-list">${g.items.map(txRow).join('')}</div>
        ${balance ? `<div class="day-balance">Saldo no fim do dia <strong>${core.formatMoney(core.balanceAtEndOfDay(state.accounts, state.transactions, g.date))}</strong></div>` : ''}
      </div>`;
  // Tipos "Cartões" e "Todos": gastos no cartão vão para um bloco por cartão
  // (na ordem cadastrada), fechado até um toque, para não ocupar a tela. Em
  // "Todos" só as compras no cartão; pagamento de fatura sai da conta e fica
  // na lista por dia, junto com o resto.
  const onCard = state.filter === 'card' ? () => true : state.filter === 'all' ? core.isCardPurchase : () => false;
  const cardTxs = shown.filter(onCard);
  const dayTxs = cardTxs.length ? shown.filter((t) => !onCard(t)) : shown;
  const byCard = new Map(state.cards.map((c) => [c.id, []]));
  for (const t of cardTxs) {
    if (!byCard.has(t.cardId)) byCard.set(t.cardId, []);
    byCard.get(t.cardId).push(t);
  }
  const cardBlocks = [...byCard].filter(([, items]) => items.length).map(([id, items]) => {
    const card = cardById(id);
    const s = core.summarize(items);
    return `
      <details class="card-group" data-card-group="${esc(id)}" style="--card-color:${esc(card.color || 'var(--primary)')}"${openCardGroups.has(id) ? ' open' : ''}>
        <summary class="card-group-head"><span class="tx-c cg-mark" aria-hidden="true">💳</span>
          <span class="tx-c cg-date">${core.formatDate(core.sortByDateDesc(items)[0].date)}</span>
          <strong><span class="chev" aria-hidden="true">▸</span> ${esc(card.icon || '💳')} ${esc(card.name)}</strong>
          <span class="tx-c cg-cat" title="${items.length} lançamento(s)">Agrupado no cartão (${items.length})</span>
          <span class="tx-c cg-acct">${card.payAccountId ? esc(accById(card.payAccountId).name) : ''}</span>
          <span class="cg-total"><small class="muted">${items.length} lanç. · </small><span class="expense">− ${core.formatMoney(s.expense)}</span></span></summary>
        <div class="card-group-body">${core.groupByDay(items).map((g) => dayHtml(g, false)).join('')}</div>
      </details>`;
  }).join('');
  const groups = core.groupByDay(dayTxs);
  const body = shown.length ? cardBlocks + groups.map((g) => dayHtml(g)).join('')
    : emptyState('📭', searching ? 'Nada encontrado.' : 'Nenhum lançamento neste mês.');
  // No computador a lista vira tabela: mês no topo e nomes das colunas.
  const thead = `<div class="tx-tbar">
      <button type="button" class="icon-btn" data-action="month-prev" aria-label="Mês anterior">‹</button>
      <span class="tx-tbar-month">${core.monthLabel(state.month)}</span>
      <button type="button" class="icon-btn" data-action="month-next" aria-label="Próximo mês">›</button></div>
    <div class="tx-thead" aria-hidden="true"><span>Situação</span><span>Data</span><span>Descrição</span><span>Categoria</span><span>Conta</span><span>Valor</span></div>`;
  return `
    ${searching ? `<p class="muted small result-info">${txs.length} lançamento(s)${state.query.trim() ? ' em todos os meses' : ''} ·
      <span class="income">+ ${core.formatMoney(sum.income)}</span> · <span class="expense">− ${core.formatMoney(sum.expense)}</span>${shown.length < txs.length ? ` · mostrando os ${shown.length} mais recentes` : ''}</p>` : ''}
    <div class="tx-table">${state.query.trim() ? '' : thead}${body}</div>
    ${shown.length < txs.length ? `<button class="btn secondary" type="button" data-action="list-more">Mostrar mais (faltam ${txs.length - shown.length})</button>` : ''}`;
}

// Tipos da lista suspensa "Tipo" (Cartões só aparece com cartão cadastrado).
const LIST_TYPES = [['all', 'Todos'], ['expense', 'Despesas'], ['income', 'Receitas'], ['pending', 'Pendentes'], ['transfer', 'Transferências'], ['card', 'Cartões']];

export function viewList() {
  // Lista e calendário: um botão de ícone troca entre os dois (antes era uma
  // barra inteira). Tipo e cartão são listas suspensas: o topo ocupa 2 linhas.
  if (state.listMode === 'calendar') {
    return `<div class="search-row list-head"><h2 class="list-title">📅 Calendário de contas</h2>
      <button type="button" class="icon-btn mode-btn" data-list-mode="list" aria-label="Ver em lista" title="Ver em lista">📋</button></div>
      ${viewCalendar()}`;
  }
  const n = activeFilterCount();
  const opt = (v, label, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${label}</option>`;
  const types = LIST_TYPES.filter(([v]) => v !== 'card' || state.cards.length);
  const filter = types.some(([v]) => v === state.filter) ? state.filter : 'all';
  // Com mais de um cartão, "Cartões" mostra a lista de qual cartão ao lado.
  const cardSelect = filter === 'card' && state.cards.length > 1
    ? `<label class="pick"><span>Cartão</span><select id="list-card" aria-label="Cartão">${opt('', 'Todos', selectedCard())}
        ${state.cards.map((c) => opt(c.id, esc(c.name), selectedCard())).join('')}</select></label>` : '';
  const sum = core.summarize(monthTx());
  const balance = sum.income - sum.expense;
  return `
    <section class="kpis" aria-label="Resumo do mês">
      ${kpi('data-go="accounts"', '🏦', 'k-bal', 'Saldo atual', core.formatMoney(core.currentBalance(state.accounts, state.transactions)))}
      ${kpi('data-go="list" data-filter-go="income"', '↑', 'k-in', 'Receitas', core.formatMoney(sum.income))}
      ${kpi('data-go="list" data-filter-go="expense"', '↓', 'k-out', 'Despesas', core.formatMoney(sum.expense))}
      ${kpi('data-go="reports" data-report-go="monthly"', '⚖', 'k-main', 'Balanço mensal', `<span class="${balance < 0 ? 'expense' : balance > 0 ? 'income' : ''}">${core.formatMoney(balance)}</span>`)}
    </section>
    <div class="search-row">
      <input type="search" id="list-search" placeholder="Buscar em todos os meses…" value="${esc(state.query)}" aria-label="Buscar lançamentos" autocomplete="off">
      <button type="button" class="icon-btn mode-btn" data-list-mode="calendar" aria-label="Ver calendário" title="Ver calendário">📅</button>
    </div>
    <div class="list-picks${cardSelect ? ' two' : ''}">
      <label class="pick"><span>Tipo</span><select id="list-type" aria-label="Tipo">${types.map(([v, label]) => opt(v, label, filter)).join('')}</select></label>
      ${cardSelect}
      <button type="button" class="chip ${n ? 'active' : ''}" data-action="list-filters">Filtros${n ? ` (${n})` : ''}</button>
    </div>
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
  } else if (state.reportTab === 'interest') {
    body = interestReportHtml();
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

  return `<div class="segmented five" style="margin-bottom:14px">${tab('categories', 'Categorias')}${tab('daily', 'Por dia')}${tab('monthly', 'Mensal')}${tab('tags', 'Tags')}${tab('interest', 'Juros')}</div>${body}`;
}

// ---- Juros e multas ------------------------------------------------------
// Quanto o dinheiro custou no mês: multas e juros por atraso (dava para
// evitar) e os juros embutidos nas parcelas (contratados).
function interestDetail(g, i) {
  const t = i.tx;
  if (g === 'late') return `pagou ${core.formatMoney(t.amount)} · a conta era ${core.formatMoney(t.amount - t.fee)}`;
  if (g === 'card') return `${esc(cardById(t.cardId).icon)} ${esc(cardById(t.cardId).name)}`;
  const label = core.seriesLabel(t);
  return `parcela${label && label !== 'fixo mensal' ? ` ${esc(label)}` : ''} de ${core.formatMoney(t.amount)}`;
}

function interestReportHtml() {
  const key = state.month;
  const r = core.interestReport(state.transactions, state.debts, key);
  const prev = core.interestReport(state.transactions, state.debts, core.shiftMonth(key, -1));
  const hist = core.interestHistory(state.transactions, state.debts, key, 12);
  const year = hist.reduce((s, h) => s + h.total, 0);
  const month = core.monthLabel(key).split(' ')[0].toLowerCase();
  const money = core.formatMoney;
  let compare = '';
  if (r.total && prev.total) {
    const pct = Math.round(((r.total - prev.total) / prev.total) * 100);
    compare = pct === 0 ? 'O mesmo que no mês anterior.'
      : `<b class="${pct > 0 ? 'expense' : 'income'}">${Math.abs(pct)}% ${pct > 0 ? 'a mais' : 'a menos'}</b> que no mês anterior (${money(prev.total)}).`;
  } else if (!r.total && prev.total) compare = `No mês anterior foram ${money(prev.total)}. 👏`;
  else if (r.total) compare = 'No mês anterior não houve juros nem multas.';

  const groups = Object.entries(core.INTEREST_GROUPS).filter(([g]) => r.groups[g].items.length).map(([g, info]) => `
    <section class="card"><div class="card-head"><h3>${info.icon} ${esc(info.label)}</h3>
      <strong class="expense">${money(r.groups[g].total)}</strong></div>
      ${info.avoidable ? '<p class="muted small" style="margin:-4px 0 6px">Dava para evitar pagando em dia.</p>' : ''}
      ${r.groups[g].items.map((i) => `<button class="report-row interest-row" data-edit="${esc(i.tx.id)}">
        <span class="ico">${esc(catById(i.tx.categoryId).icon)}</span>
        <span class="info"><strong>${esc(i.tx.description || catById(i.tx.categoryId).name)}</strong>
          <small class="muted">${core.formatDate(i.tx.date)} · ${interestDetail(g, i)}</small></span>
        <span class="right"><strong class="expense">${money(i.value)}</strong></span></button>`).join('')}
    </section>`).join('');

  const last6 = hist.slice(-6);
  const max = Math.max(...last6.map((h) => h.total), 1);
  const history = year ? `<section class="card"><h3>Últimos 6 meses</h3>
    ${last6.slice().reverse().map((h) => `<button class="report-row" data-go="reports" data-report-go="interest" data-month-go="${h.key}">
      <span class="info"><strong>${esc(core.monthLabel(h.key))}${h.key === key ? ' <em class="tag">este</em>' : ''}</strong>
        <span class="bar"><span style="width:${Math.round((h.total / max) * 100)}%;background:var(--expense)"></span></span></span>
      <span class="right"><strong class="${h.total ? 'expense' : ''}">${money(h.total)}</strong>
        ${h.avoidable ? `<small>${money(h.avoidable)} por atraso</small>` : ''}</span></button>`).join('')}
    <p class="muted small" style="margin:8px 0 0">Nos últimos 12 meses: <b>${money(year)}</b> em juros e multas.</p></section>` : '';

  const missing = r.missingBorrowed.length ? `<section class="card"><p class="small" style="margin:0 0 8px">⚔️ ${r.missingBorrowed.length === 1
    ? `A dívida <b>${esc(r.missingBorrowed[0].name)}</b> não tem`
    : `${r.missingBorrowed.length} dívidas (${r.missingBorrowed.map((d) => esc(d.name)).join(', ')}) não têm`} a taxa de juros ao mês nem o valor que você pegou emprestado.
    Sem um dos dois, não dá para saber quanto das parcelas é juros. Informe em Arena → dívida → Editar.</p>
    <button class="chip" data-go="bosses">Abrir a Arena</button></section>` : '';

  return `<section class="card interest-head">
      <small class="muted">Juros e multas pagos em ${esc(month)}</small>
      <strong class="interest-total ${r.total ? 'expense' : 'income'}">${money(r.total)}</strong>
      ${compare ? `<p class="small" style="margin:4px 0 0">${compare}</p>` : ''}
      <div class="stats" style="padding:10px 0 0;box-shadow:none">
        <div><small>Por atraso</small><strong class="${r.avoidable ? 'expense' : ''}">${money(r.avoidable)}</strong></div>
        <div><small>Juros de parcelas</small><strong>${money(r.contracted)}</strong></div>
        <div><small>Últimos 12 meses</small><strong>${money(year)}</strong></div>
      </div>
      ${r.avoidable ? `<p class="small interest-tip">💡 ${money(r.avoidable)} foram por atraso: pagando em dia, esse dinheiro fica com você.</p>` : ''}
      ${r.upcoming ? `<p class="muted small" style="margin:8px 0 0">Ainda vencem em ${esc(month)} parcelas com ${money(r.upcoming)} de juros.</p>` : ''}
    </section>
    ${r.total ? groups : `<section class="card">${emptyState('🎉', `Nenhum juro ou multa pago em ${esc(month)}.`)}</section>`}
    ${missing}
    ${history}
    <details class="card interest-help"><summary><strong>Como os juros entram aqui</strong></summary>
      <ul class="small">
        <li><b>Conta paga atrasada:</b> ao marcar como paga uma conta vencida, o app pergunta quanto você pagou de fato. A diferença é a multa e os juros.</li>
        <li><b>Juros do cartão:</b> na fatura do cartão, toque em "Lançar juros e encargos" (rotativo, multa, IOF).</li>
        <li><b>Qualquer despesa:</b> no lançamento, abra "Teve juros, multa ou encargos?" e diga quanto do valor foi juros.</li>
        <li><b>Dívidas e parcelamentos:</b> parcelamento de fatura e fatura paga com outro cartão já separam os juros. Em empréstimos e financiamentos, informe a taxa de juros ao mês (ou quanto pegou emprestado, que é mais exato). Pela taxa, cada parcela paga os juros do que ainda faltava: as primeiras têm mais juros.</li>
      </ul>
      <p class="muted small">Só conta o que já foi pago, pela data do lançamento.</p></details>`;
}

// Início → "O Ralo": nos 10 primeiros dias do mês, o fechamento do mês
// anterior; depois, o mês escolhido. Aparece se algo escorreu nos últimos 12 meses.
function interestTile(today) {
  const current = core.monthKey(today);
  let key = state.month;
  let closing = false;
  if (state.month === current && Number(today.slice(8)) <= 10) {
    key = core.shiftMonth(current, -1);
    closing = true;
  }
  let r = core.interestReport(state.transactions, state.debts, key);
  if (closing && !r.total) {
    key = state.month;
    closing = false;
    r = core.interestReport(state.transactions, state.debts, key);
  }
  const year = core.interestHistory(state.transactions, state.debts, key, 12).reduce((s, h) => s + h.total, 0);
  if (!year) return '';
  const name = core.monthLabel(key).split(' ')[0].toLowerCase();
  return `<button class="card perf-mini interest-mini" data-go="drain" data-month-go="${key}">
    <span class="perf-mini-ico interest-ico" aria-hidden="true">🕳️</span>
    <span><small class="muted">O Ralo${closing ? ` · fechamento de ${esc(name)}` : ''}</small>
      <strong>${r.total ? `<span class="expense">${core.formatMoney(r.total)}</span> escorreram pelo ralo em ${esc(name)}` : `Em ${esc(name)}, nada escorreu pelo ralo`}</strong>
      <small class="muted drain-quote">${esc(core.drainPhrase(key, r.total))}</small></span>
    <span class="kpi-go" aria-hidden="true">›</span></button>`;
}

// ---- O Ralo ---------------------------------------------------------------
// Juros, multas e encargos mês a mês (12 meses até o mês escolhido). Tocar
// num mês abre o relatório de juros daquele mês.
export function viewDrain() {
  const key = state.month;
  const hist = core.interestHistory(state.transactions, state.debts, key, 12);
  const total = hist.reduce((s, h) => s + h.total, 0);
  const avoidable = hist.reduce((s, h) => s + h.avoidable, 0);
  const worst = hist.reduce((a, h) => (h.total > (a?.total || 0) ? h : a), null);
  const incomes = core.monthlySeries(state.transactions, key, 12).map((m) => m.income).filter((v) => v > 0);
  const avgIncome = incomes.length ? Math.round(incomes.reduce((s, v) => s + v, 0) / incomes.length) : 0;
  const days = core.incomeDays(total, avgIncome);
  const max = Math.max(...hist.map((h) => h.total), 1);
  const money = core.formatMoney;
  const first = hist[0].key;
  return `<section class="card drain-hero">
      <div class="drain-hole" aria-hidden="true">🕳️</div>
      <small class="muted">De ${esc(core.monthShort(first))}/${first.slice(2, 4)} a ${esc(core.monthShort(key))}/${key.slice(2, 4)} escorreram pelo ralo</small>
      <strong class="drain-total ${total ? 'expense' : 'income'}">${money(total)}</strong>
      <p class="drain-quote-big">“${esc(core.drainPhrase(key, total))}”</p>
      ${days ? `<p class="small">Pela sua renda média, é como trabalhar <b class="expense">${days < 1 ? `${Math.max(1, Math.round(days * 24))} ${Math.round(days * 24) > 1 ? 'horas' : 'hora'}` : `${String(days).replace('.', ',')} ${days === 1 ? 'dia' : 'dias'}`}</b> só para pagar juros e multas.</p>` : ''}
      ${total ? `<div class="stats" style="padding:10px 0 0;box-shadow:none">
        <div><small>Por atraso</small><strong class="${avoidable ? 'expense' : ''}">${money(avoidable)}</strong></div>
        <div><small>Juros de parcelas</small><strong>${money(total - avoidable)}</strong></div>
        <div><small>Pior mês</small><strong>${worst ? `${esc(core.monthShort(worst.key))}/${worst.key.slice(2, 4)}` : '—'}</strong></div>
      </div>` : ''}
    </section>
    <section class="card"><h3>Mês a mês</h3>
      ${hist.slice().reverse().map((h) => `<button class="report-row drain-row" data-go="reports" data-report-go="interest" data-month-go="${h.key}">
        <span class="info"><strong>${esc(core.monthLabel(h.key))}</strong>
          <span class="bar"><span style="width:${Math.round((h.total / max) * 100)}%;background:var(--expense)"></span></span></span>
        <span class="right"><strong class="${h.total ? 'expense' : 'muted'}">${money(h.total)}</strong>
          ${h.avoidable ? `<small>${money(h.avoidable)} por atraso</small>` : ''}</span></button>`).join('')}
      <p class="muted small" style="margin:8px 0 0">Toque num mês para ver de onde veio cada real. Juros, multas e encargos entram aqui quando você paga uma conta atrasada, lança os encargos do cartão ou paga parcelas com juros.</p>
    </section>`;
}

export function viewAccounts() {
  const current = core.accountBalances(state.accounts, state.transactions, { paidOnly: true });
  const forecast = core.forecastByAccount(state.accounts, state.transactions, state.month, state.cards);
  const endLabel = core.formatDate(core.monthEnd(state.month)).slice(0, 5);
  const cash = core.cashAccounts(state.accounts);
  const invest = core.investmentAccounts(state.accounts);
  const sumOf = (map, list) => list.reduce((s, a) => s + (map.get(a.id) || 0), 0);
  const inv = core.investmentsTotal(state.accounts, state.transactions, state.month);
  const signed = (v) => `${v < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(v))}`;
  const money = (v) => `<strong class="${v < 0 ? 'expense' : 'income'}">${core.formatMoney(v)}</strong>`;
  // Um quadro por conta (mesmo desenho da aba Cartões).
  const box = (a, lines, foot) => `<div class="card cbox" style="--card-color:${esc(a.color || 'var(--primary)')}">
    <div class="cbox-head">
      <span class="ico" style="background:${a.color || '#5b6cf0'}22">${esc(a.icon)}</span>
      <strong>${esc(a.name)}</strong>
      <button type="button" class="icon-btn" data-account="${esc(a.id)}" aria-label="Editar ${esc(a.name)}" title="Editar">${icon('edit')}</button>
    </div>
    <button type="button" class="cbox-body" data-account="${esc(a.id)}">${lines}</button>
    <div class="cbox-foot">${foot}</div>
  </div>`;
  const line = (label, value) => `<span class="cbox-line"><span>${label}</span>${value}</span>`;
  const newBox = (action, label) => `<button type="button" class="card cbox cbox-new" data-action="${action}">
      <span class="cbox-plus" aria-hidden="true">+</span><span>${label}</span></button>`;
  const side = (label, value, ico, hint = '', cls = 'k-bal') => `<div class="card cside"><span class="cside-txt"><small>${label}</small><strong>${value}</strong>${hint}</span>
    <span class="kpi-ico ${cls}" aria-hidden="true">${icon(ico)}</span></div>`;
  return `
    <div class="cards-layout">
      <aside class="cards-side">
        ${side('Saldo atual', core.formatMoney(sumOf(current, cash)), 'money')}
        ${side('Saldo previsto', `<span class="${sumOf(forecast, cash) < 0 ? 'expense' : ''}">${core.formatMoney(sumOf(forecast, cash))}</span>`, 'calendar', `<small class="muted">no fim do mês (${endLabel})</small>`)}
        ${invest.length ? side('Investido', core.formatMoney(inv.balance), 'chart', `<small class="${inv.yieldMonth < 0 ? 'expense' : 'income'}">${signed(inv.yieldMonth)} no mês</small>`, 'k-main') : ''}
        ${state.accounts.length > 1 ? '<button class="btn secondary side-btn" data-action="new-transfer">🔁 Transferir entre contas</button>' : ''}
      </aside>
      <div>
        <div class="cards-grid">
          ${newBox('new-account', 'Nova conta')}
          ${cash.map((a) => box(a,
    line('Saldo atual', money(current.get(a.id) || 0))
    + line(`Saldo previsto <small class="muted">(${endLabel})</small>`, money(forecast.get(a.id) || 0)),
    `<button type="button" class="link-btn" data-add-account="${esc(a.id)}">Adicionar despesa</button>`)).join('')}
          ${invest.map((a) => {
    // Investimento (cadastrado em "Nova conta" → "É um investimento").
    const sm = core.investmentSummary(a, state.transactions, state.month);
    return box(a,
      line('Saldo investido', `<strong>${core.formatMoney(sm.balance)}</strong>`)
      + line('Rendeu no mês', `<strong class="${sm.yieldMonth < 0 ? 'expense' : 'income'}">${signed(sm.yieldMonth)}</strong>`),
      `<button type="button" class="link-btn" data-account="${esc(a.id)}">Ver investimento</button>`);
  }).join('')}
        </div>
      </div>
    </div>`;
}

// ---- Meu desempenho ------------------------------------------------------
// Um resumo do mês escolhido em frases: economia, balanço e categorias.
export function viewPerformance() {
  const p = core.monthPerformance(state.transactions, state.categories, state.month);
  const ir = core.interestReport(state.transactions, state.debts, state.month);
  const month = core.monthLabel(state.month).split(' ')[0].toLowerCase();
  const money = (v) => `<b>${core.formatMoney(v)}</b>`;
  const link = (attrs, label) => `<button type="button" class="perf-link" ${attrs}>${label} →</button>`;
  const art = (emoji, color = 'var(--primary)') => `<span class="perf-art" style="--art:${color}" aria-hidden="true"><span>${emoji}</span></span>`;
  const step = (title, body) => `<section class="perf-step"><h3 class="perf-title"><span class="perf-dot"></span>${title}</h3>${body}</section>`;
  if (!p.income && !p.expense) {
    return `<p class="perf-intro muted">Baseado nos seus gastos e receitas, este é o seu desempenho em ${month}.</p>
      <section class="card">${emptyState('🏅', `Nenhum lançamento em ${esc(core.monthLabel(state.month).toLowerCase())}.`)}</section>`;
  }

  const saved = p.savedPct === null
    ? `Você não teve receitas em ${month}, então não dá para medir quanto guardou.`
    : p.savedPct >= 0
      ? `Você economizou <b class="income">${p.savedPct}%</b> dos seus ganhos.`
      : `Você gastou <b class="expense">${-p.savedPct}%</b> a mais do que ganhou.`;
  const savedArt = p.savedPct === null ? art('💤', '#8a8f98') : p.savedPct >= 20 ? art('🌱', 'var(--income)') : p.savedPct >= 0 ? art('🪴', '#3b82f6') : art('🥀', 'var(--expense)');

  const diff = p.balanceChange;
  const compare = diff === null ? ''
    : `, <b class="${diff >= 0 ? 'income' : 'expense'}">${Math.abs(diff)}% a ${diff >= 0 ? 'mais' : 'menos'}</b> que no mês anterior`;

  let catBody = '';
  if (p.top) {
    const avgTxt = p.top.vsAvg === null ? 'É a primeira vez que essa categoria aparece nos últimos 12 meses.'
      : `Seu gasto médio nela é de ${money(p.top.avg)} por mês, e neste mês foi <b class="${p.top.vsAvg > 0 ? 'expense' : 'income'}">${Math.abs(p.top.vsAvg)}% ${p.top.vsAvg > 0 ? 'acima' : 'abaixo'}</b> da média.`;
    catBody = `<div class="card perf-card">
        <div class="perf-txt">
          <p>Sua categoria com mais gastos neste mês é <b>${esc(p.top.icon)} ${esc(p.top.name)}</b>.</p>
          <p>${p.income ? `Você gastou <b>${p.top.pctIncome}%</b> da sua receita nessa categoria (${money(p.top.total)}).` : `Você gastou ${money(p.top.total)} nessa categoria.`}</p>
          <p>${avgTxt}</p>
          <p class="muted small">* A média considera até os últimos 12 meses com gastos na categoria.</p>
          ${link('data-go="reports" data-report-go="categories"', 'Ver despesas por categoria')}
        </div>${art(esc(p.top.icon), core.safeColor(p.top.color))}</div>
      ${p.others.length ? `<div class="card perf-card">
        <div class="perf-txt"><p>Suas outras categorias com mais gastos foram:</p>
          <ul class="perf-list">${p.others.map((o) => `<li><span class="dot" style="background:${core.safeColor(o.color)}"></span>${esc(o.icon)} ${esc(o.name)} <b>${o.pct}%</b></li>`).join('')}</ul>
          <p class="muted small">Porcentagem do total de despesas do mês.</p></div>
        <span class="perf-art perf-art-multi" aria-hidden="true">${p.others.map((o) => `<span style="--art:${core.safeColor(o.color)}">${esc(o.icon)}</span>`).join('')}</span></div>` : ''}`;
  }

  return `<p class="perf-intro muted">Baseado nos seus gastos e receitas, este é o seu desempenho em ${month}.</p>
    <div class="perf">
    ${step('Economia', `<div class="card perf-card"><div class="perf-txt"><p class="perf-big">${saved}</p>
      <p class="muted small">Receitas ${core.formatMoney(p.income)} · despesas ${core.formatMoney(p.expense)}</p>
      ${link('data-go="reports" data-report-go="monthly"', 'Ver relatório mensal')}</div>${savedArt}</div>`)}
    ${step('Balanço mensal', `<div class="card perf-card"><div class="perf-txt">
      <p class="perf-big">Em ${month}, seu balanço mensal foi de <b class="${p.balance >= 0 ? 'income' : 'expense'}">${core.formatMoney(p.balance)}</b>${compare}.</p>
      <p>${p.income ? `Você gastou <b>${p.fixedPct}%</b> das suas receitas em despesas fixas pagas (${money(p.fixed)}).` : `Despesas fixas pagas: ${money(p.fixed)}.`}</p>
      ${link('data-go="reports" data-report-go="monthly"', 'Ver gráfico de balanço mensal')}</div>
      ${art(p.balance >= 0 ? '📈' : '📉', p.balance >= 0 ? 'var(--income)' : 'var(--expense)')}</div>`)}
    ${step('Juros e multas', `<div class="card perf-card"><div class="perf-txt">
      <p class="perf-big">${ir.total ? `Em ${month}, você pagou <b class="expense">${core.formatMoney(ir.total)}</b> em juros e multas.` : `Em ${month}, você não pagou juros nem multas.`}</p>
      ${ir.avoidable ? `<p>${money(ir.avoidable)} foram por atraso: pagando em dia, esse dinheiro fica com você.</p>` : ''}
      ${ir.contracted ? `<p>${money(ir.contracted)} foram juros de parcelas (empréstimos, parcelamentos).</p>` : ''}
      ${link('data-go="drain"', 'Abrir O Ralo')}</div>
      ${art(ir.total ? '💸' : '🛡️', ir.total ? 'var(--expense)' : 'var(--income)')}</div>`)}
    ${p.top ? step('Categorias', catBody) : ''}
    </div>`;
}

// ---- Categorias -----------------------------------------------------------
// Tabela por tipo (despesas ou receitas): nome, ícone, cor e ações.
export function viewCategories() {
  const type = state.catType || 'expense';
  const cats = state.categories.filter((c) => c.type === type)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const tab = (v, label) => `<button type="button" data-cat-type="${v}" class="${type === v ? `on ${v}-on` : ''}" aria-pressed="${type === v}">${label}</button>`;
  const act = (attr, ico, label, cls = '') => `<button type="button" class="icon-btn ${cls}" ${attr} aria-label="${label}" title="${label}">${icon(ico)}</button>`;
  const rows = cats.map((c) => `<div class="cat-row">
      <span class="cat-name">${esc(c.name)}</span>
      <span class="cat-ico" aria-hidden="true">${esc(c.icon)}</span>
      <span class="cat-color"><span class="dot" style="background:${core.safeColor(c.color)}"></span></span>
      <span class="cat-actions">
        ${act(`data-cat-go="${esc(c.id)}"`, 'list', `Ver lançamentos de ${esc(c.name)}`)}
        ${act(`data-edit-cat="${esc(c.id)}"`, 'edit', `Editar ${esc(c.name)}`)}
        ${act(`data-del-cat="${esc(c.id)}"`, 'trash', `Remover ${esc(c.name)}`)}
        ${act(`data-cat-add="${esc(c.id)}"`, 'plus', `Novo lançamento em ${esc(c.name)}`, `cat-add ${type}`)}
      </span></div>`).join('');
  return `
    <div class="cat-top">
      <div class="segmented cat-tabs">${tab('expense', 'Despesas')}${tab('income', 'Receitas')}</div>
      <button type="button" class="btn cat-new" data-action="new-category">${icon('plus')} Nova<span class="cat-new-more"> categoria</span></button>
    </div>
    <section class="card cat-table">
      <div class="cat-row cat-head" aria-hidden="true"><span>Nome</span><span>Ícone</span><span>Cor</span><span>Ações</span></div>
      ${rows || emptyState('🏷️', `Nenhuma categoria de ${type === 'income' ? 'receita' : 'despesa'}.`)}
      ${cats.length ? `<div class="cat-foot">${cats.length} ${cats.length === 1 ? 'categoria' : 'categorias'}</div>` : ''}
    </section>`;
}

// ---- Cartões de crédito -------------------------------------------------
// Aba própria: um quadro por cartão (fatura aberta ou a última fechada),
// o quadro "Novo cartão" e, ao lado, melhor cartão, limite e total.
function cardBox(card, closedTab, today) {
  const openKey = core.invoiceKeyFor(card, today);
  const key = closedTab ? core.shiftMonth(openKey, -1) : openKey;
  const inv = core.invoiceInfo(card, state.transactions, key, today);
  const covered = inv.paid + inv.credit;
  const usage = core.cardUsage(card, state.transactions);
  const pct = Math.min(100, Math.round(usage.ratio * 100));
  const level = usage.ratio >= 1 ? 'over' : usage.ratio >= 0.8 ? 'warn' : 'ok';
  const longDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  const paidOff = covered && !inv.remaining && inv.total;
  const rows = closedTab ? `
      <div class="cbox-line"><span>Valor da fatura</span><strong class="${paidOff ? 'income' : 'expense'}">${core.formatMoney(inv.total)}</strong></div>
      ${inv.advanced ? `<div class="cbox-line"><span>Adiantado</span><strong class="income">${core.formatMoney(inv.advanced)}</strong></div>` : ''}
      ${covered ? `<div class="cbox-line"><span>${inv.remaining ? 'Falta pagar' : 'Pago'}</span><strong>${core.formatMoney(inv.remaining || covered)}</strong></div>` : ''}
      <div class="cbox-line"><span>Vence em</span><strong>${longDate(inv.due)}</strong></div>`
    : `
      <div class="cbox-line"><span>Valor parcial</span><strong class="expense">${core.formatMoney(covered ? inv.remaining : inv.total)}</strong></div>
      ${inv.advanced ? `<div class="cbox-line"><span>Adiantado</span><strong class="income">${core.formatMoney(inv.advanced)}</strong></div>` : ''}
      <div class="cbox-line"><span>Fecha em</span><strong>${longDate(inv.closing)}</strong></div>`;
  return `<div class="card cbox" style="--card-color:${esc(card.color || 'var(--primary)')}">
    <div class="cbox-head">
      <span class="ico" style="background:${card.color || '#5b6cf0'}22">${esc(card.icon || '💳')}</span>
      <strong>${esc(card.name)}</strong>
      <button type="button" class="icon-btn" data-edit-card="${esc(card.id)}" aria-label="Editar ${esc(card.name)}" title="Editar cartão">${icon('edit')}</button>
    </div>
    <button type="button" class="cbox-body" data-card="${esc(card.id)}" data-invoice="${esc(key)}">
      <span class="cbox-title">${closedTab ? `Fatura de ${esc(core.monthLabel(key).toLowerCase())}` : 'Fatura aberta'}
        ${closedTab && inv.total ? `<span class="badge ${INV_BADGE[inv.status] || ''}">${core.INVOICE_STATUS[inv.status]}</span>` : ''}</span>
      ${rows}
      ${usage.limit ? `<span class="cbox-limit">
        <small>${core.formatMoney(usage.used)} de ${core.formatMoney(usage.limit)}</small>
        <span class="bar ${level}"><span style="width:${pct}%"></span></span>
        <span class="cbox-limit-foot"><small>Limite disponível ${core.formatMoney(usage.available)}</small><small>${pct}%</small></span>
      </span>` : ''}
    </button>
    <div class="cbox-foot">
      ${closedTab && inv.remaining
    ? `<button type="button" class="link-btn" data-card="${esc(card.id)}" data-invoice="${esc(key)}">Pagar fatura</button>`
    : `<button type="button" class="link-btn" data-add-card="${esc(card.id)}">Adicionar despesa</button>`}
    </div>
  </div>`;
}

export function viewCards() {
  const today = core.todayISO();
  const closedTab = state.cardsTab === 'closed';
  const tab = (v, label) => `<button type="button" data-cards-tab="${v}" class="${(state.cardsTab || 'open') === v ? 'on transfer-on' : ''}" aria-pressed="${(state.cardsTab || 'open') === v}">${label}</button>`;
  let total = 0;
  let available = 0;
  let withLimit = 0;
  for (const card of state.cards) {
    const openKey = core.invoiceKeyFor(card, today);
    const inv = core.invoiceInfo(card, state.transactions, closedTab ? core.shiftMonth(openKey, -1) : openKey, today);
    total += inv.paid + inv.credit ? inv.remaining : inv.total;
    const usage = core.cardUsage(card, state.transactions);
    if (usage.limit) { available += usage.available; withLimit += 1; }
  }
  const best = core.bestCardToday(state.cards);
  const side = (label, value, ico, hint = '', cls = 'k-bal') => `<div class="card cside"><span class="cside-txt"><small>${label}</small><strong>${value}</strong>${hint}</span>
    <span class="kpi-ico ${cls}" aria-hidden="true">${icon(ico)}</span></div>`;
  return `
    <div class="cards-top">
      <div class="segmented cards-tabs">${tab('open', 'Faturas abertas')}${tab('closed', 'Faturas fechadas')}</div>
    </div>
    <div class="cards-layout">
      <aside class="cards-side">
        ${best ? side('O melhor cartão para comprar hoje é', esc(best.card.name), 'card', `<small class="muted">${best.days} dias até pagar · vence ${core.formatDate(best.due).slice(0, 5)}</small>`, 'k-main') : ''}
        ${withLimit ? side('Limite disponível', core.formatMoney(available), 'money') : ''}
        ${state.cards.length ? side(closedTab ? 'Total a pagar' : 'Valor total', core.formatMoney(total), 'receipt', '', 'k-out') : ''}
      </aside>
      <div class="cards-grid">
        <button type="button" class="card cbox cbox-new" data-action="new-card">
          <span class="cbox-plus" aria-hidden="true">+</span><span>Novo cartão de crédito</span>
        </button>
        ${state.cards.map((c) => cardBox(c, closedTab, today)).join('')}
      </div>
    </div>`;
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
      ${item('categories', '🏷️', 'Categorias', 'Criar, editar ou remover categorias')}
      ${item('plan-edit', '🎯', 'Planejamento do mês', 'Renda, meta de economia e limites por categoria')}
      ${item('reports', '📊', 'Relatórios', 'Por categoria, por dia, mensal, por tag e juros pagos')}
      ${item('performance', '🏅', 'Meu desempenho', 'Economia, balanço e categorias de cada mês')}
      ${item('drain', '🕳️', 'O Ralo', 'Juros, multas e encargos: o dinheiro que escorreu, mês a mês')}
      ${item('goals', '🏆', 'Objetivos', 'Metas de economia com valor e prazo')}
      ${item('bosses', '⚔️', 'Chefões (dívidas)', 'Derrote empréstimos, consignados e faturas atrasadas')}
      ${item('home-settings', '🧩', 'Quadros do Início', 'Escolha o que aparece na tela inicial')}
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
      ${item('check-update', '🔄', 'Procurar atualização', `Versão instalada: v${APP_VERSION}`)}
    </section>
    <section class="card">
      ${item('reset', '🗑️', 'Apagar todos os dados', 'Não dá para desfazer')}
    </section>
    <p class="muted small" style="text-align:center">${state.transactions.length} lançamento(s) em ${state.accounts.length} conta(s) neste aparelho.<br>Os dados não saem do seu celular.</p>`;
}

// ---- Painel inferior (sheet) --------------------------------------------
