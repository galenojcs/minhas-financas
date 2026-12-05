// Arquivos: backup, exportar CSV, importar extrato e lembretes.
import * as db from './db.js?v=86';
import * as core from './core.js?v=86';
import * as statement from './statement.js?v=86';
import { load } from './data.js?v=86';
import { $, accById, accountOptions, cardById, catById, closeSheet, esc, monthTx, openSheet, shareFile, render, state, toast } from './ui.js?v=86';

export async function exportBackup() {
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  if (await shareFile(blob, `financas-backup-${core.todayISO()}.json`, 'Backup das finanças')) {
    state.backupAt = Date.now();
    await db.setSetting('backupAt', state.backupAt);
    toast('Backup salvo');
  }
}

// ---- Exportar CSV -------------------------------------------------------

export const TYPE_NAME = { income: 'Receita', expense: 'Despesa', transfer: 'Transferência', invoice: 'Pagamento de fatura', yield: 'Rendimento' };

export function openExportCSV() {
  const n = monthTx().length;
  openSheet('Exportar lançamentos', `
    <p class="muted small" style="margin-top:-8px">Arquivo CSV que abre no Excel ou no Google Planilhas. Despesas e pagamentos aparecem com valor negativo.</p>
    <button class="btn" type="button" id="csv-month" ${n ? '' : 'disabled'}>Só ${esc(core.monthLabel(state.month).toLowerCase())} (${n})</button>
    <button class="btn secondary" type="button" id="csv-all" ${state.transactions.length ? '' : 'disabled'}>Todos os lançamentos (${state.transactions.length})</button>
    <button class="btn secondary" type="button" data-close>Cancelar</button>`);
  $('#csv-month').addEventListener('click', () => exportCSV(monthTx(), state.month));
  $('#csv-all').addEventListener('click', () => exportCSV(state.transactions, 'todos'));
}

export async function exportCSV(txs, label) {
  const rows = [['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Cartão', 'Conta de destino', 'Valor', 'Situação', 'Parcela', 'Tags', 'Comprovante']];
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const signed = t.refund ? t.amount : t.type === 'expense' || t.type === 'invoice' ? -t.amount : t.amount;
    rows.push([
      core.formatDate(t.date), core.csvText(t.description || ''), TYPE_NAME[t.type] || t.type,
      core.csvText(t.categoryId ? catById(t.categoryId).name : ''),
      core.csvText(t.accountId ? accById(t.accountId).name : ''),
      core.csvText(t.cardId ? cardById(t.cardId).name : ''),
      core.csvText(t.toAccountId ? accById(t.toAccountId).name : ''),
      core.centsToDecimal(signed),
      core.isCardPurchase(t) ? 'Cartão' : t.paid ? 'Pago' : 'Pendente',
      core.seriesLabel(t) || '', core.csvText((t.tags || []).join(', ')),
      core.receiptLink(t.receipt) || (t.receipt ? 'aguardando envio' : ''),
    ]);
  }
  // O "BOM" no início faz o Excel reconhecer os acentos.
  const blob = new Blob([`﻿${core.toCSV(rows)}`], { type: 'text/csv' });
  if (await shareFile(blob, `lancamentos-${label}.csv`, 'Lançamentos')) { closeSheet(); toast('Planilha exportada'); }
}

// ---- Importar extrato ---------------------------------------------------

export async function importStatementFile(file) {
  try {
    const text = statement.decodeText(await file.arrayBuffer());
    const { format, items, skipped } = statement.parseStatement(file.name, text);
    openImportPreview(file.name, format, items, skipped);
  } catch (err) {
    alert(err.message || 'Não foi possível ler o arquivo.');
  }
}

export function openImportPreview(fileName, format, items, skipped = 0) {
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
      r.dup = statement.isDuplicate({ ...r, amount: signed }, state.transactions, ctx.dest);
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
      <span class="small"><span class="income">+ ${core.formatMoney(inc)}</span> · <span class="expense">− ${core.formatMoney(exp)}</span></span>`;
    $('#imp-go').disabled = !sel.length;
    $('#imp-go').textContent = sel.length ? `Importar ${sel.length} lançamento(s)` : 'Nada selecionado';
  }

  function refresh() { prepare(); $('#imp-list').innerHTML = listHtml(); summary(); }

  openSheet('Importar extrato', `<div id="imp-sheet">
    <p class="muted small" style="margin-top:-8px">${esc(fileName)} · ${format} · ${items.length} lançamento(s). Revise antes de importar: os repetidos já vêm desmarcados.</p>
    ${skipped ? `<p class="small warn-text">⚠️ ${skipped} linha(s) do arquivo ficaram de fora porque a data ou o valor não estão num formato conhecido. Confira no extrato do banco.</p>` : ''}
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
    const records = core.statementRecords(rows.filter((r) => r.checked), ctx.dest);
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
export let lastQueue = '';
export function syncReminderQueue() {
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

export async function swRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  try { return (await navigator.serviceWorker.getRegistration()) || null; } catch { return null; }
}
// Liga/desliga o aviso em segundo plano (Chrome no Android com o app instalado).
export async function setupBackgroundReminders() {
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

export function reminderText(days) {
  const today = core.todayISO();
  const bills = core.upcomingBills(state.transactions, state.cards, today, days);
  if (!bills.length) return 'Nenhuma conta pendente para os próximos dias.';
  const late = bills.filter((b) => b.overdue).length;
  const first = bills.slice(0, 3).map((b) => (b.kind === 'invoice' ? `Fatura ${b.invoice.card.name}` : b.tx.description || catById(b.tx.categoryId).name)).join(', ');
  return `${late ? `${late} vencida(s). ` : ''}${bills.length} conta(s) pendente(s): ${first}${bills.length > 3 ? '…' : ''}`;
}

// Ajustes → "Quadros do Início": quais quadros aparecem na tela inicial.
// left/right: a coluna do Início no computador (no celular vira uma lista).
export const HOME_BLOCKS = {
  left: [
    ['categories', 'Gráfico de despesas por categoria'],
    ['incomeCats', 'Gráfico de receitas por categoria'],
    ['months', 'Gráfico dos últimos 6 meses'],
    ['recent', 'Últimos lançamentos'],
    ['goals', 'Objetivos'],
    ['invest', 'Investimentos'],
    ['arena', 'Arena'],
  ],
  right: [
    ['stats', 'Fim do mês, a receber e a pagar'],
    ['bills', 'Contas a vencer'],
    ['cards', 'Cartões de crédito'],
    ['budget', 'Atenção ao orçamento'],
    ['invoices', 'Faturas a pagar no mês'],
    ['economy', 'Economia do mês (meu desempenho)'],
    ['interest', 'Juros e multas (fechamento do mês)'],
  ],
};

export function openHomeSettings() {
  const box = ([id, label]) => `<label class="home-opt"><input type="checkbox" value="${id}" ${state.homeHidden.has(id) ? '' : 'checked'}><span>${label}</span></label>`;
  openSheet('Quadros do Início', `
    <form id="home-form">
      <p class="muted small" style="margin-top:-8px">Quais quadros você quer ver na tela inicial? Quadro sem dados no mês (por exemplo, sem objetivos) não aparece mesmo marcado.</p>
      <div class="home-opts">
        <div><h3 class="small muted">Coluna da esquerda</h3>${HOME_BLOCKS.left.map(box).join('')}</div>
        <div><h3 class="small muted">Coluna da direita</h3>${HOME_BLOCKS.right.map(box).join('')}</div>
      </div>
      <button class="btn" type="submit">Salvar</button>
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);
  $('#home-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const hidden = [...e.target.querySelectorAll('input[type=checkbox]')].filter((c) => !c.checked).map((c) => c.value);
    state.homeHidden = new Set(hidden);
    await db.setSetting('homeHidden', hidden);
    closeSheet(); render(); toast('Início atualizado');
  });
}

export function openReminders() {
  const r = state.reminders;
  const supported = 'Notification' in window;
  const opt = (v, label) => `<option value="${v}" ${r.days === v ? 'selected' : ''}>${label}</option>`;
  openSheet('Lembretes', `
    <form id="rem-form" novalidate>
      <p class="muted small" style="margin-top:-8px">A tela inicial mostra o quadro "Contas a vencer" com as contas pendentes vencidas e as que vencem nos próximos dias.</p>
      <div class="field"><label for="r-days">Mostrar contas que vencem</label>
        <select id="r-days">${opt(0, 'Só hoje e vencidas')}${opt(1, 'Até amanhã')}${opt(3, 'Nos próximos 3 dias')}${opt(7, 'Nos próximos 7 dias')}${opt(15, 'Nos próximos 15 dias')}</select></div>
      ${supported ? `<div class="field"><label class="switch"><input type="checkbox" id="r-notify" ${r.notify ? 'checked' : ''}><span>Notificações no celular</span></label></div>
        <div class="field"><label class="switch"><input type="checkbox" id="r-hide" ${r.hideAmounts ? 'checked' : ''}><span>Esconder os valores nas notificações (aparecem na tela bloqueada)</span></label></div>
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
    if (reg) await reg.showNotification('Guardião', { body, icon: 'icons/guardiao-192.png', tag: 'teste' });
    else new Notification('Guardião', { body, icon: 'icons/guardiao-192.png' });
    $('#r-status').textContent = 'Notificação enviada.';
  });

  $('#rem-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    let notify = !!$('#r-notify')?.checked;
    if (notify && !(await askPermission())) { notify = false; $('#r-notify').checked = false; if (!$('#r-errors').textContent) $('#r-errors').textContent = 'Sem permissão para notificar.'; return; }
    state.reminders = { days: Number($('#r-days').value), notify, hideAmounts: !!$('#r-hide')?.checked };
    await db.setSetting('reminders', state.reminders);
    const background = await setupBackgroundReminders();
    closeSheet(); render();
    toast(notify ? (background ? 'Lembretes ligados' : 'Salvo. Avisos com o app fechado só no Android com o app instalado.') : 'Lembretes salvos');
  });
}

export async function importBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data || data.app !== 'financas') throw new Error('Este arquivo não é um backup do app de finanças.');
    const when = data.exportedAt ? ` de ${new Date(data.exportedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : '';
    const count = Array.isArray(data.transactions) ? data.transactions.length : 0;
    if (!confirm(`Importar o backup${when} (${count} lançamento(s))? Ele substitui todos os dados atuais${state.sync.enabled ? ', também no Google Drive e nos outros aparelhos' : ''}. Uma cópia dos dados de agora fica guardada neste aparelho para você poder desfazer.`)) return;
    await db.saveUndoCopy('importar um backup');
    await db.importAll(data);
    await load(); render(); toast('Backup importado · dá para desfazer em Ajustes');
  } catch (err) {
    alert(err.message || 'Não foi possível ler o arquivo.');
  }
}

// ---- Eventos ------------------------------------------------------------
