// Formulários: lançamento, conta, cartão, fatura, planejamento e categorias.
import * as db from './db.js?v=88';
import * as core from './core.js?v=88';
// forms e arena se importam (um abre o formulário do outro). É seguro: só
// funções chamadas depois do carregamento, nada usado na hora da importação.
import { afterHit, openDebtForm } from './arena.js?v=88';
import { $, accById, accountOptions, cardById, catById, centsToInput, closeSheet, EMOJIS, emojiPicker, esc, focusSoon, openSheet, PAID_LABEL, planFor, render, state, toast } from './ui.js?v=88';
import { txRow } from './rows.js?v=88';
import { applyReceipt, bindReceiptField, forgetReceipts, receiptFieldHtml } from './receipts.js?v=88';

// HTML do formulário de lançamento (novo ou edição).
function transactionFormHtml(form, existing, tagSuggest) {
  const isSeries = !!existing?.seriesId;
  return `
    <form id="tx-form" novalidate>
      <div class="field"><div class="segmented three">
        <button type="button" data-type="expense">Despesa</button>
        <button type="button" data-type="income">Receita</button>
        <button type="button" data-type="transfer">Transferência</button>
      </div></div>
      <div class="field"><label for="f-amount" id="f-amount-label">Valor (R$)</label>
        <input id="f-amount" class="amount-input" inputmode="decimal" placeholder="0,00" autocomplete="off"
          value="${form.amount ? centsToInput(form.amount) : ''}"></div>
      ${existing ? '' : '<div class="quick-picks" id="f-quick" aria-label="Lançamentos frequentes"></div>'}
      <div class="field"><label for="f-desc">Descrição</label>
        <input id="f-desc" type="text" maxlength="80" placeholder="Ex.: Aluguel, padaria, salário" value="${esc(form.description)}"
          autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="f-desc-list" aria-expanded="false">
        <div class="desc-suggest" id="f-desc-list" role="listbox" aria-label="Lançamentos parecidos" hidden></div></div>
      <div class="field" id="f-cat-field"><label>Categoria</label><div class="cat-grid" id="cat-grid"></div>
        <div class="debt-hint" id="f-debt-hint" hidden>⚔️ É uma dívida parcelada (empréstimo, consignado, acordo)?
          <button type="button" class="chip" id="f-to-arena">Cadastrar na Arena</button>
          <small>Na Arena ela vira um chefão: as parcelas são criadas sozinhas e cada pagamento tira vida dele. Aqui você registra só este pagamento.</small></div></div>
      <div class="field"><label for="f-tags">Tags <span class="muted small">(opcional, separe por vírgula)</span></label>
        <input id="f-tags" type="text" maxlength="120" placeholder="Ex.: viagem, trabalho" autocomplete="off" value="${esc((form.tags || []).join(', '))}">
        ${tagSuggest.length ? `<details class="tag-menu"><summary>Escolher entre as tags usadas (${tagSuggest.length})</summary>
          <div class="tag-suggest">${tagSuggest.map((x) => `<button type="button" class="chip" data-add-tag="${esc(x.tag)}" aria-pressed="false">#${esc(x.tag)}</button>`).join('')}</div></details>` : ''}</div>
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
      <details class="field fee-field" id="f-fee-field" ${form.fee || form.feeAll ? 'open' : ''}>
        <summary>Teve juros, multa ou encargos?</summary>
        <label class="switch"><input type="checkbox" id="f-fee-all" ${form.feeAll || (form.fee && form.fee === form.amount) ? 'checked' : ''}>
          <span>Todo o valor é juros, multa ou encargo (ex.: juros do cartão, IOF)</span></label>
        <div id="f-fee-part"><label for="f-fee">Quanto do valor foi juros ou multa (R$)</label>
          <input id="f-fee" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${form.fee && form.fee !== form.amount ? centsToInput(form.fee) : ''}"></div>
        <p class="muted small">O valor acima é o total pago, já com os juros. Essa parte entra no relatório "Juros e multas" do mês.</p>
      </details>
      ${receiptFieldHtml(existing)}
      <div class="errors" id="f-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${existing ? `<button class="btn danger" type="button" id="f-delete">Excluir lançamento</button>
        ${isSeries ? '<button class="btn danger" type="button" id="f-delete-next">Excluir este e os próximos da série</button>' : ''}` : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`;
}

// Lê o formulário de lançamento, valida e salva (com a série, se repetir).
async function saveTransactionForm(form, existing, receipt) {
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
  // Reembolso só existe no cartão.
  delete record.refund;
  if (cardId && form.type === 'expense' && $('#f-refund')?.checked) record.refund = true;
  // Fatura escolhida só é guardada quando difere da que a data indica.
  delete record.invoiceKey;
  const card = cardId && state.cards.find((c) => c.id === cardId);
  const invoice = card && $('#f-invoice')?.value;
  if (invoice && record.date && invoice !== core.invoiceKeyFor(card, record.date)) record.invoiceKey = invoice;
  // Juros/multa: só em despesa; "todo o valor" = o valor inteiro.
  delete record.fee;
  delete record.feeAll;
  if (form.type === 'expense' && !record.refund) {
    const rawFee = $('#f-fee').value.trim();
    if ($('#f-fee-all').checked) record.fee = record.amount;
    else if (rawFee) record.fee = core.parseAmount(rawFee);
    if (record.fee === 0) delete record.fee;
  }
  const errors = core.validateTransaction(record);
  if (errors.length) { $('#f-errors').innerHTML = errors.map(esc).join('<br>'); return; }

  let records = [record];
  if (!existing) {
    const mode = $('#f-repeat').value;
    const count = Math.max(2, Math.min(120, parseInt($('#f-count').value, 10) || 2));
    const seriesErr = core.seriesError(record.amount, mode, count);
    if (seriesErr) { $('#f-errors').textContent = seriesErr; return; }
    records = core.buildSeries(record, mode, count);
    if (cardId) records.forEach((r) => { r.paid = true; });
  }
  // Comprovante e juros: só no primeiro lançamento da série (é o da compra/pagamento).
  records.slice(1).forEach((r) => { delete r.receipt; delete r.fee; });
  await applyReceipt(records[0], receipt.choice, existing);
  await db.putMany('transactions', records);
  const ids = new Set(records.map((r) => r.id));
  state.transactions = state.transactions.filter((x) => !ids.has(x.id)).concat(records);
  state.month = core.monthKey(record.date);
  closeSheet(); render();
  toast(existing ? 'Lançamento atualizado' : record.refund ? 'Reembolso lançado no cartão' : records.length > 1 ? `${records.length} lançamentos criados` : 'Lançamento salvo');
}

// Exclui um lançamento (ou ele e os próximos da mesma série).
async function deleteTransaction(existing, { andNext = false } = {}) {
  const ids = andNext
    ? state.transactions.filter((x) => x.seriesId === existing.seriesId && x.seriesIndex >= existing.seriesIndex).map((x) => x.id)
    : [existing.id];
  const question = andNext ? `Excluir ${ids.length} lançamento(s) desta série (este e os próximos)?` : 'Excluir este lançamento?';
  if (!confirm(question)) return;
  await forgetReceipts(state.transactions.filter((x) => ids.includes(x.id)));
  await db.removeMany('transactions', ids);
  state.transactions = state.transactions.filter((x) => !ids.includes(x.id));
  closeSheet(); render();
  toast(andNext ? `${ids.length} lançamento(s) excluído(s)` : 'Lançamento excluído');
}

export function openTransactionForm(existing, preset = {}) {
  if (existing?.type === 'invoice') return openInvoicePaymentDetail(existing);
  // Parcela de uma fatura paga com este cartão: abre o pagamento (onde dá para excluir tudo junto).
  const payOf = existing?.cardPayId && state.transactions.find((x) => x.cardPayId === existing.cardPayId && x.type === 'invoice');
  if (payOf) return openInvoicePaymentDetail(payOf);
  if (existing?.type === 'yield') return openYieldDetail(existing);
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

  const tagSuggest = core.allTags(state.transactions);
  openSheet(existing ? 'Editar lançamento' : 'Novo lançamento', transactionFormHtml(form, existing, tagSuggest));

  const formEl = $('#tx-form');

  function refreshType() {
    formEl.querySelectorAll('[data-type]').forEach((b) => {
      b.className = b.dataset.type === form.type ? `on ${form.type}-on` : '';
    });
    const transfer = form.type === 'transfer';
    $('#f-cat-field').hidden = transfer;
    $('#f-to-field').hidden = !transfer;
    $('#f-fee-field').hidden = form.type !== 'expense';
    $('#f-account-label').textContent = transfer ? 'Da conta' : form.type === 'expense' && state.cards.length ? 'Conta ou cartão' : 'Conta';
    $('#f-paid-label').textContent = PAID_LABEL[form.type];
    $('#cat-grid').innerHTML = catsHtml();
    refreshQuick();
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

  // Atalhos: os lançamentos que você mais repete. Um toque preenche tudo.
  let picks = [];
  function refreshQuick() {
    const box = $('#f-quick');
    if (!box) return;
    picks = form.type === 'transfer' ? [] : core.quickPicks(state.transactions, form.type)
      .filter((q) => (!q.cardId || state.cards.some((c) => c.id === q.cardId)) && state.categories.some((c) => c.id === q.categoryId));
    box.hidden = !picks.length;
    box.innerHTML = picks.length ? `<span class="muted small">⚡ Repetir</span>${picks.map((q, i) =>
      `<button type="button" class="chip" data-quick="${i}">${esc(catById(q.categoryId).icon)} ${esc(q.description)}</button>`).join('')}` : '';
  }

  // Escolhe categoria e conta (sem trocar o que você já escolheu).
  let accountTouched = !!existing || !!preset.accountId;
  function applyLike(like, { force = false } = {}) {
    if (force || !form.categoryId) {
      form.categoryId = like.categoryId;
      $('#cat-grid').querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === form.categoryId));
      refreshDebtHint();
    }
    if (force || !accountTouched) {
      const sel = $('#f-account');
      const value = like.cardId ? `card:${like.cardId}` : like.accountId;
      if (value && [...sel.options].some((o) => o.value === value)) { sel.value = value; refreshCard(); }
    }
  }

  // Categoria "Dívidas" num lançamento avulso: sugere cadastrar o chefão.
  function refreshDebtHint() {
    $('#f-debt-hint').hidden = !(form.type === 'expense' && form.categoryId === core.DEBT_CATEGORY_ID && !existing?.debtId);
  }

  // Compra no cartão: não tem "pago/pendente" (quem paga é a fatura) e
  // deixa escolher a fatura. Ela começa na que a data indica e acompanha a
  // data até você trocar (útil para lançar a fatura inteira de uma vez).
  let invoiceTouched = !!existing?.invoiceKey;
  function refreshCard() {
    const value = $('#f-account').value;
    const card = value.startsWith('card:') ? state.cards.find((c) => `card:${c.id}` === value) : null;
    $('#f-paid-field').hidden = !!card;
    let field = $('#f-invoice-field');
    if (!field) {
      field = document.createElement('div');
      field.id = 'f-invoice-field';
      field.className = 'field';
      field.innerHTML = `<label for="f-invoice">Fatura</label><select id="f-invoice"></select>
        <label class="switch" style="margin-top:10px"><input type="checkbox" id="f-refund" ${form.refund ? 'checked' : ''}>
          <span>Reembolso / estorno: o valor volta para o cartão e abate da fatura</span></label>`;
      $('#f-date').closest('.row2').after(field);
    }
    const date = $('#f-date').value;
    field.hidden = !(card && date);
    if (field.hidden) return;
    const sel = $('#f-invoice');
    const byDate = core.invoiceKeyFor(card, date);
    const chosen = invoiceTouched ? (sel.value || existing?.invoiceKey || byDate) : byDate;
    const keys = new Set([-2, -1, 0, 1, 2].map((d) => core.shiftMonth(byDate, d)));
    keys.add(chosen);
    sel.innerHTML = [...keys].sort().map((k) => {
      const { closing, due } = core.invoiceDates(card, k);
      return `<option value="${esc(k)}">Vence ${core.formatDate(due)} · fecha ${core.formatDate(closing).slice(0, 5)}${k === byDate ? ' (pela data)' : ''}</option>`;
    }).join('');
    sel.value = chosen;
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

  // Tags do menu ficam marcadas quando já estão no campo.
  function refreshTagChips() {
    const chosen = new Set(core.parseTags($('#f-tags').value).map(core.normalizeText));
    formEl.querySelectorAll('[data-add-tag]').forEach((b) => {
      const on = chosen.has(core.normalizeText(b.dataset.addTag));
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // Ao digitar a descrição: lançamentos parecidos; um toque copia
  // descrição, categoria e tags.
  let matches = [];
  function refreshDescSuggest() {
    const list = $('#f-desc-list');
    const input = $('#f-desc');
    matches = form.type === 'transfer' ? [] : core.descriptionMatches(state.transactions, input.value, form.type, { excludeId: existing?.id })
      .filter((m) => core.normalizeText(m.description) !== core.normalizeText(input.value) || m.categoryId !== form.categoryId);
    list.hidden = !matches.length;
    input.setAttribute('aria-expanded', String(!!matches.length));
    list.innerHTML = matches.map((m, i) => {
      const cat = state.categories.find((c) => c.id === m.categoryId);
      const meta = [cat ? esc(cat.name) : 'Sem categoria', ...m.tags.map((t) => `#${esc(t)}`)].join(' · ');
      return `<button type="button" role="option" data-desc-pick="${i}"><span class="e">${esc(cat?.icon || '📝')}</span>
        <span class="t">${esc(m.description)}<small>${meta}</small></span><span class="muted small">Usar</span></button>`;
    }).join('');
  }
  function closeDescSuggest() {
    matches = [];
    $('#f-desc-list').hidden = true;
    $('#f-desc').setAttribute('aria-expanded', 'false');
  }
  function pickDescription(m) {
    $('#f-desc').value = m.description;
    if (m.categoryId && state.categories.some((c) => c.id === m.categoryId && c.type === form.type)) {
      form.categoryId = m.categoryId;
      $('#cat-grid').querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === form.categoryId));
      refreshDebtHint();
    }
    if (m.tags.length) {
      const input = $('#f-tags');
      input.value = core.parseTags(`${input.value},${m.tags.join(',')}`).join(', ');
      refreshTagChips();
    }
    closeDescSuggest();
  }
  // Tocar na lista não tira o foco do campo (senão ela some antes do clique).
  $('#f-desc-list').addEventListener('pointerdown', (e) => e.preventDefault());
  $('#f-desc').addEventListener('blur', closeDescSuggest);
  $('#f-desc').addEventListener('keydown', (e) => { if (e.key === 'Escape' && matches.length) { e.stopPropagation(); closeDescSuggest(); } });

  refreshType();
  refreshTagChips();
  const refreshFee = () => { $('#f-fee-part').hidden = $('#f-fee-all').checked; };
  refreshFee();
  $('#f-fee-all').addEventListener('change', refreshFee);
  const receipt = bindReceiptField(existing);
  if (!existing) focusSoon('#f-amount');

  formEl.addEventListener('input', (e) => {
    if (e.target.id === 'f-desc') refreshDescSuggest();
    if (e.target.id === 'f-tags') refreshTagChips();
    if (['f-amount', 'f-count', 'f-repeat'].includes(e.target.id)) refreshRepeat();
    if (e.target.id === 'f-paid') paidTouched = true;
    if (e.target.id === 'f-date' && !paidTouched) $('#f-paid').checked = e.target.value <= core.todayISO();
    if (e.target.id === 'f-date') refreshCard();
  });
  formEl.addEventListener('change', (e) => {
    if (e.target.id === 'f-account') { accountTouched = true; refreshCard(); }
    if (e.target.id === 'f-invoice') invoiceTouched = true;
    if (e.target.id === 'f-desc' && !existing) {
      const like = core.lastLike(state.transactions, e.target.value, form.type);
      if (like) applyLike(like);
    }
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
      closeDescSuggest();
      refreshType();
      return;
    }
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      const q = picks[Number(quick.dataset.quick)];
      $('#f-desc').value = q.description;
      applyLike(q, { force: true });
      const amount = $('#f-amount');
      if (!(core.parseAmount(amount.value) > 0)) amount.value = centsToInput(q.amount);
      refreshRepeat();
      amount.focus();
      amount.select();
      return;
    }
    const pick = e.target.closest('[data-desc-pick]');
    if (pick) return pickDescription(matches[Number(pick.dataset.descPick)]);
    const tagBtn = e.target.closest('[data-add-tag]');
    if (tagBtn) {
      // Toque marca ou desmarca a tag.
      const input = $('#f-tags');
      const tag = core.normalizeText(tagBtn.dataset.addTag);
      const current = core.parseTags(input.value);
      input.value = (current.some((x) => core.normalizeText(x) === tag)
        ? current.filter((x) => core.normalizeText(x) !== tag)
        : [...current, tagBtn.dataset.addTag]).join(', ');
      refreshTagChips();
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
    if (e.target.id === 'f-delete') return deleteTransaction(existing);
    if (e.target.id === 'f-delete-next') return deleteTransaction(existing, { andNext: true });
  });

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    saveTransactionForm(form, existing, receipt);
  });
}

// Conta vencida: antes de marcar como paga, pergunta quanto saiu de fato
// (com juros e multa). Compra no cartão não passa por aqui (quem paga é a fatura).
export const needsLateCheck = (t) => t.type === 'expense' && !t.paid && !core.isCardPurchase(t) && core.isLate(t.date);

export async function togglePaid(id) {
  const t = state.transactions.find((x) => x.id === id);
  if (!t) return;
  if (needsLateCheck(t)) return openLateFeeSheet(t);
  const debt = t.debtId && state.debts.find((d) => d.id === t.debtId);
  const before = debt && core.debtStatus(debt, state.transactions);
  const hadFee = t.paid && t.fee;
  // Voltar para pendente tira os juros: a conta volta ao valor original.
  if (hadFee) { t.amount = core.withoutLateFee(t).amount; delete t.fee; }
  t.paid = !t.paid;
  await db.put('transactions', t);
  render();
  if (debt && t.paid) return afterHit(debt, before, t.amount);
  toast(t.paid ? (t.type === 'income' ? 'Marcado como recebido' : 'Marcado como pago')
    : hadFee ? 'Marcado como pendente (os juros e a multa foram tirados)' : 'Marcado como pendente');
}

// "Pagou com atraso?": o valor pago de fato. A diferença para o valor da
// conta vira juros/multa (relatório "Juros e multas" do mês).
export function openLateFeeSheet(t, { reopen = false } = {}) {
  const base = t.amount - (t.fee || 0);
  const days = core.daysBetween(t.date, core.todayISO());
  openSheet('Conta paga com atraso', `
    <form id="late-form" novalidate>
      <p style="margin-top:-6px"><strong>${esc(t.description || catById(t.categoryId).name)}</strong> venceu em
        ${core.formatDate(t.date)} (${days} ${days === 1 ? 'dia' : 'dias'} atrás) e vale <strong>${core.formatMoney(base)}</strong>.</p>
      <div class="field"><label for="l-paid">Quanto você pagou de fato (R$)</label>
        <input id="l-paid" class="amount-input" inputmode="decimal" value="${centsToInput(base)}"></div>
      <p class="small" id="l-hint">Se o boleto veio com juros ou multa, digite o total pago: a diferença entra no relatório de juros e multas do mês.</p>
      <div class="errors" id="l-errors"></div>
      <button class="btn" type="submit">Confirmar pagamento</button>
      <button class="btn secondary" type="button" id="l-plain">Paguei só ${core.formatMoney(base)} (sem juros)</button>
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);
  focusSoon('#l-paid');
  const input = $('#l-paid');
  input.select?.();
  input.addEventListener('input', () => {
    const v = core.parseAmount(input.value);
    $('#l-hint').innerHTML = Number.isFinite(v) && v > base
      ? `Juros e multa: <strong class="expense">${core.formatMoney(v - base)}</strong>. Vão para o relatório de juros e multas do mês.`
      : 'Se o boleto veio com juros ou multa, digite o total pago: a diferença entra no relatório de juros e multas do mês.';
  });
  const finish = async (paidTotal) => {
    const { record, error } = core.withLateFee(t, paidTotal);
    if (error) { $('#l-errors').textContent = error; return; }
    const debt = t.debtId && state.debts.find((d) => d.id === t.debtId);
    const before = debt && core.debtStatus(debt, state.transactions);
    Object.assign(t, record);
    if (!record.fee) delete t.fee;
    await db.put('transactions', t);
    closeSheet();
    render();
    if (debt) return afterHit(debt, before, base, { reopen });
    toast(t.fee ? `Pago · ${core.formatMoney(t.fee)} de juros e multa registrados` : 'Marcado como pago');
  };
  $('#l-plain').addEventListener('click', () => finish(base));
  $('#late-form').addEventListener('submit', (e) => { e.preventDefault(); finish(core.parseAmount(input.value)); });
}

// ---- Contas -------------------------------------------------------------

export function openAccountForm(existing, preset = {}) {
  const acc = existing ? { ...existing } : {
    name: '', icon: '🏦', initialBalance: 0,
    color: core.ACCOUNT_COLORS[state.accounts.length % core.ACCOUNT_COLORS.length], ...preset,
  };
  const invest = core.isInvestment(acc);
  const used = existing ? state.transactions.filter((t) => t.accountId === existing.id || t.toAccountId === existing.id).length : 0;
  openSheet(existing ? (invest ? 'Editar investimento' : 'Editar conta') : (invest ? 'Novo investimento' : 'Nova conta'), `
    <form id="acc-form" novalidate>
      <div class="field" style="display:flex;gap:8px">
        <input id="a-icon" type="text" maxlength="4" value="${esc(acc.icon)}" style="width:64px;text-align:center" aria-label="Emoji">
        <input id="a-name" type="text" maxlength="30" placeholder="${invest ? 'Ex.: Tesouro Selic, CDB Banco X, Corretora' : 'Ex.: Nubank, Itaú, Poupança'}" value="${esc(acc.name)}" aria-label="Nome da conta"></div>
      ${emojiPicker('a-icon', EMOJIS.account, acc.icon)}
      <div class="field"><label class="switch"><input type="checkbox" id="a-invest" ${invest ? 'checked' : ''}>
        <span>📈 É um investimento (Tesouro, CDB, poupança, corretora…)</span></label></div>
      <div class="field"><label for="a-initial" id="a-initial-label">${invest ? 'Quanto já tinha investido aqui (R$)' : 'Saldo inicial (R$)'}</label>
        <input id="a-initial" inputmode="decimal" placeholder="0,00" value="${acc.initialBalance ? centsToInput(acc.initialBalance) : ''}">
        <p class="muted small">${invest
    ? 'O valor investido antes de usar o app. Depois, aplique e resgate pelo painel do investimento e atualize o valor quando render.'
    : 'Quanto havia na conta antes do primeiro lançamento no app. Pode ser negativo (ex.: -150,00).'}</p></div>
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
  if (!existing) focusSoon('#a-name');

  $('#a-invest').addEventListener('change', (e) => {
    $('#a-initial-label').textContent = e.target.checked ? 'Quanto já tinha investido aqui (R$)' : 'Saldo inicial (R$)';
  });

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
      kind: $('#a-invest').checked ? 'investment' : undefined,
    };
    if (!record.kind) delete record.kind;
    if (core.cashAccounts(state.accounts.filter((a) => a.id !== record.id).concat(record)).length === 0) {
      $('#a-errors').textContent = 'É preciso ter pelo menos uma conta comum (que não seja investimento).'; return;
    }
    await db.put('accounts', record);
    state.accounts = state.accounts.filter((a) => a.id !== record.id).concat(record)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    closeSheet(); render(); toast(existing ? 'Conta atualizada' : record.kind ? 'Investimento criado' : 'Conta criada');
  });
}

// ---- Investimentos -------------------------------------------------------

// Painel de um investimento: quanto vale, quanto rendeu e as ações
// (aplicar, resgatar, atualizar o valor).
export function openInvestmentSheet(account) {
  const s = core.investmentSummary(account, state.transactions);
  const signed = (v) => `${v < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(v))}`;
  const firstCash = core.cashAccounts(state.accounts)[0]?.id;
  const history = core.sortByDateDesc(state.transactions.filter((t) => t.accountId === account.id || t.toAccountId === account.id)).slice(0, 12);
  const pct = s.applied > 0 ? Math.round((s.yieldTotal / s.applied) * 1000) / 10 : null;
  openSheet(`${account.icon} ${account.name}`, `<div id="invest-sheet">
    <section class="hero invest-hero">
      <div class="label">Vale hoje</div>
      <div class="big">${core.formatMoney(s.balance)}</div>
      <div class="split">
        <div><small>Você colocou</small><strong>${core.formatMoney(s.applied)}</strong></div>
        <div><small>Rendeu no total</small><strong>${signed(s.yieldTotal)}${pct !== null ? ` <small>(${String(pct).replace('.', ',')}%)</small>` : ''}</strong></div>
      </div>
    </section>
    <form id="inv-update" class="card" novalidate>
      <label for="inv-value"><strong>Atualizar o valor</strong></label>
      <p class="muted small" style="margin:2px 0 8px">Veja no app do banco ou da corretora quanto vale hoje. A diferença vira rendimento (não conta como receita do mês).</p>
      <div class="inv-row"><input id="inv-value" inputmode="decimal" placeholder="${centsToInput(s.balance) || '0,00'}" aria-label="Quanto vale hoje">
        <button class="btn" type="submit">Salvar</button></div>
      <div class="errors" id="inv-errors"></div>
    </form>
    <div class="invest-actions">
      <button class="btn" type="button" data-invest="apply">📈 Aplicar</button>
      <button class="btn secondary" type="button" data-invest="redeem">💰 Resgatar</button>
    </div>
    ${history.length ? `<h3 class="section-title">Movimentos</h3><div class="tx-list flat">${history.map(txRow).join('')}</div>` : ''}
    <button class="btn secondary" type="button" data-invest="edit">Editar investimento</button></div>`);

  $('#inv-update').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = $('#inv-value').value.trim();
    const value = core.parseAmount(raw);
    if (!raw || !Number.isFinite(value) || value < 0) { $('#inv-errors').textContent = 'Informe quanto o investimento vale hoje.'; return; }
    const entry = core.yieldEntry(account, state.transactions, value);
    if (!entry) { $('#inv-errors').textContent = 'O valor é o mesmo de antes: nada mudou.'; return; }
    const record = { ...entry, id: core.uid(), createdAt: Date.now() };
    await db.put('transactions', record);
    state.transactions = state.transactions.concat(record);
    closeSheet(); render();
    toast(record.amount > 0 ? `📈 Rendeu ${core.formatMoney(record.amount)}` : `📉 Caiu ${core.formatMoney(-record.amount)}`);
  });

  $('#invest-sheet').addEventListener('click', (e) => {
    const b = e.target.closest('[data-invest]');
    if (b) {
      if (b.dataset.invest === 'apply') return openTransactionForm(null, { type: 'transfer', accountId: firstCash, toAccountId: account.id, description: 'Aplicação' });
      if (b.dataset.invest === 'redeem') return openTransactionForm(null, { type: 'transfer', accountId: account.id, toAccountId: firstCash, description: 'Resgate' });
      if (b.dataset.invest === 'edit') return openAccountForm(account);
    }
    const edit = e.target.closest('[data-edit]');
    if (edit) return openTransactionForm(state.transactions.find((t) => t.id === edit.dataset.edit));
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) { togglePaid(toggle.dataset.toggle); closeSheet(); }
  });
}

// Detalhe de um rendimento: só dá para ver e excluir (para corrigir,
// exclua e atualize o valor de novo).
function openYieldDetail(t) {
  const acc = state.accounts.find((a) => a.id === t.accountId);
  openSheet(t.amount >= 0 ? '📈 Rendimento' : '📉 Desvalorização', `
    <section class="card yield-detail">
      <div class="row-between"><span class="muted">Investimento</span><strong>${esc(acc ? `${acc.icon} ${acc.name}` : 'Conta removida')}</strong></div>
      <div class="row-between"><span class="muted">Data</span><strong>${core.formatDate(t.date)}</strong></div>
      <div class="row-between"><span class="muted">Valor</span><strong class="${t.amount < 0 ? 'expense' : 'income'}">${t.amount < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(t.amount))}</strong></div>
    </section>
    <p class="muted small">Rendimento não conta como receita do mês: é o investimento mudando de valor. Para corrigir, exclua e atualize o valor de novo.</p>
    <button class="btn danger" type="button" id="y-delete">Excluir</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>`);
  $('#y-delete').addEventListener('click', async () => {
    if (!confirm('Excluir este rendimento?')) return;
    await db.remove('transactions', t.id);
    state.transactions = state.transactions.filter((x) => x.id !== t.id);
    closeSheet(); render(); toast('Rendimento excluído');
  });
}

// ---- Cartões de crédito -------------------------------------------------

export function openCardForm(existing) {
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
      ${emojiPicker('k-icon', EMOJIS.card, card.icon)}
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
  if (!existing) focusSoon('#k-name');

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

export const STATUS_CLASS = { open: '', closed: 'warn', paid: 'income', overdue: 'expense', empty: '', scheduled: 'warn', financed: '' };
// Fatura de um cartão, com navegação entre meses.
export function openCardSheet(cardId, key) {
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
    ${inv.paid || inv.credit ? `<p class="small">${inv.advanced ? `Adiantado: <strong class="income">${core.formatMoney(inv.advanced)}</strong>${inv.paid > inv.advanced ? ' · ' : ''}` : ''}${inv.paid > inv.advanced ? `Pago: <strong class="income">${core.formatMoney(inv.paid - inv.advanced)}</strong>` : ''}${inv.paid && inv.credit ? ' · ' : ''}${inv.credit ? `Crédito de faturas anteriores: <strong class="income">${core.formatMoney(inv.credit)}</strong>` : ''}${inv.remaining ? ` · falta <strong class="expense">${core.formatMoney(inv.remaining)}</strong>` : ''}</p>` : ''}
    ${inv.creditLeft && inv.status !== 'open' ? `<p class="small muted">Pago a mais: ${core.formatMoney(inv.creditLeft)} ficam de crédito para a próxima fatura.</p>` : ''}
    ${inv.payBy !== inv.due && inv.remaining ? `<p class="small muted">Vence em dia sem expediente: dá para pagar até ${core.formatDate(inv.payBy)} sem atraso.</p>` : ''}
    ${inv.remaining ? `<button class="btn" type="button" data-pay-invoice>Pagar fatura (${core.formatMoney(inv.remaining)})</button>` : ''}
    ${inv.remaining || inv.status === 'open' ? '<button class="btn secondary" type="button" data-advance-invoice>Adiantar pagamento da fatura</button>' : ''}
    ${inv.remaining && inv.status !== 'open' ? '<button class="btn secondary" type="button" data-finance-invoice>⚔️ Parcelei esta fatura com o banco</button>' : ''}
    <button class="btn secondary" type="button" data-card-expense>Adicionar despesa neste cartão</button>
    <button class="btn secondary" type="button" data-card-refund>Lançar reembolso neste cartão</button>
    <button class="btn secondary" type="button" data-card-fee>Lançar juros e encargos neste cartão</button>
    ${usage.limit ? `<div style="margin:18px 0 6px" class="small"><div class="bar ${usage.ratio >= 1 ? 'over' : usage.ratio >= 0.8 ? 'warn' : ''}"><span style="width:${pct}%"></span></div>
      <div class="bottom muted" style="display:flex;justify-content:space-between;margin-top:4px"><span>Limite usado ${core.formatMoney(usage.used)} de ${core.formatMoney(usage.limit)}</span><span>Disponível ${core.formatMoney(usage.available)}</span></div></div>` : ''}
    ${inv.refunded ? `<p class="small">Reembolsos nesta fatura: <strong class="income">${core.formatMoney(inv.refunded)}</strong> (já descontados do total)</p>` : ''}
    <h3 class="small muted" style="margin-top:18px">Compras e reembolsos nesta fatura (${inv.purchases.length})</h3>
    ${inv.purchases.length ? `<div class="tx-list" style="box-shadow:none;border:1px solid var(--line)">${inv.purchases.map(txRow).join('')}</div>`
      : '<p class="muted small">Nenhuma compra nesta fatura.</p>'}
    ${inv.payments.length ? `<h3 class="small muted" style="margin-top:18px">Pagamentos e adiantamentos</h3>
      <div class="tx-list" style="box-shadow:none;border:1px solid var(--line)">${inv.payments.map(txRow).join('')}</div>` : ''}
    <button class="btn secondary" type="button" data-edit-card style="margin-top:18px">Editar cartão</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
  </div>`);

  $('#card-sheet').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-inv]');
    if (nav) return openCardSheet(cardId, nav.dataset.inv);
    if (e.target.closest('[data-pay-invoice]')) return openPayInvoice(card, key);
    if (e.target.closest('[data-advance-invoice]')) return openPayInvoice(card, key, { advance: true });
    if (e.target.closest('[data-finance-invoice]')) {
      state.view = 'bosses';
      render();
      return openDebtForm(null, {
        name: `Parcelamento ${card.name}`, kind: 'fatura', invoiceRef: `${card.id}|${key}`,
        accountId: state.accounts.some((a) => a.id === card.payAccountId) ? card.payAccountId : undefined,
      });
    }
    if (e.target.closest('[data-card-refund]')) {
      const { closing } = core.invoiceDates(card, key);
      const date = inv.status === 'open' ? today : closing;
      return openTransactionForm(null, { type: 'expense', cardId: card.id, accountId: null, paid: true, refund: true, date, invoiceKey: key });
    }
    // Juros do rotativo, multa e IOF que o banco cobra na fatura: todo o valor é encargo.
    if (e.target.closest('[data-card-fee]')) {
      const { closing } = core.invoiceDates(card, key);
      return openTransactionForm(null, {
        type: 'expense', cardId: card.id, accountId: null, paid: true, feeAll: true,
        categoryId: core.DEBT_CATEGORY_ID, description: `Juros e encargos ${card.name}`,
        date: inv.status === 'open' ? today : closing, invoiceKey: key,
      });
    }
    if (e.target.closest('[data-card-expense]')) {
      return openTransactionForm(null, { type: 'expense', cardId: card.id, accountId: null, paid: true });
    }
    if (e.target.closest('[data-edit-card]')) return openCardForm(card);
    const edit = e.target.closest('[data-edit]');
    if (edit) return openTransactionForm(state.transactions.find((t) => t.id === edit.dataset.edit));
  });
}

// Pagar ou adiantar (advance) uma fatura. O adiantamento começa sem valor:
// é sempre um valor específico, menor que a fatura.
export function openPayInvoice(card, key, { advance = false } = {}) {
  const today = core.todayISO();
  const inv = core.invoiceInfo(card, state.transactions, key, today);
  const month = esc(core.monthLabel(key).toLowerCase());
  // Outros cartões podem pagar esta fatura com o limite deles.
  const others = state.cards.filter((c) => c.id !== card.id);
  openSheet(`${advance ? 'Adiantar fatura' : 'Pagar fatura'} · ${card.name}`, `
    <form id="pay-form" novalidate>
      <p class="muted small" style="margin-top:-8px">${advance
    ? `Fatura de ${month}, vence ${core.formatDate(inv.due)}${inv.remaining ? `, falta ${core.formatMoney(inv.remaining)}` : ''}. O valor adiantado abate desta fatura.`
    : `Fatura de ${month}, vence ${core.formatDate(inv.due)}. Você pode pagar o total ou só uma parte.`}</p>
      ${!advance && inv.status === 'overdue' ? `<p class="small warn-note">⏰ Fatura paga com atraso: o banco cobra juros, multa e IOF, quase sempre na próxima fatura.
        Quando vierem, use "Lançar juros e encargos" no cartão para eles entrarem no relatório de juros e multas.</p>` : ''}
      <div class="field"><label for="p-amount">${advance ? 'Valor adiantado' : 'Valor pago'} (R$)</label>
        <input id="p-amount" class="amount-input" inputmode="decimal" value="${advance ? '' : centsToInput(inv.remaining)}" ${advance ? 'placeholder="0,00"' : ''}></div>
      <div class="row2">
        <div class="field"><label for="p-account">Pago com</label>
          <select id="p-account">${others.length ? `<optgroup label="Conta">${accountOptions(card.payAccountId)}</optgroup>
            <optgroup label="Limite de outro cartão">${others.map((c) => `<option value="card:${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</optgroup>`
    : accountOptions(card.payAccountId)}</select></div>
        <div class="field"><label for="p-date">Data</label>
          <input id="p-date" type="date" value="${today}"></div>
      </div>
      <div id="p-card-fields" hidden>
        <div class="row2">
          <div class="field"><label for="p-inst">Parcelas no outro cartão</label>
            <select id="p-inst">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}">${i ? `${i + 1}x` : 'À vista (1x)'}</option>`).join('')}</select></div>
          <div class="field"><label for="p-charged">Total cobrado no outro cartão (R$)</label>
            <input id="p-charged" inputmode="decimal" placeholder="igual ao valor pago"></div>
        </div>
        <p class="muted small" id="p-card-hint"></p>
      </div>
      ${receiptFieldHtml()}
      <div class="errors" id="p-errors"></div>
      <button class="btn" type="submit">${advance ? 'Registrar adiantamento' : 'Confirmar pagamento'}</button>
      <button class="btn secondary" type="button" id="p-back">Voltar</button>
    </form>`);
  $('#p-back').addEventListener('click', () => openCardSheet(card.id, key));
  const receipt = bindReceiptField(null);
  const payer = () => {
    const v = $('#p-account').value;
    return v.startsWith('card:') ? state.cards.find((c) => c.id === v.slice(5)) : null;
  };
  // Total cobrado: vazio = igual ao valor pago (sem juros).
  const chargedValue = () => {
    const raw = $('#p-charged').value.trim();
    return raw ? core.parseAmount(raw) : core.parseAmount($('#p-amount').value);
  };
  function refreshPayer() {
    const other = payer();
    $('#p-card-fields').hidden = !other;
    if (!other) return;
    const amount = core.parseAmount($('#p-amount').value);
    const charged = chargedValue();
    const n = Number($('#p-inst').value);
    const hint = $('#p-card-hint');
    if (!Number.isFinite(charged) || charged <= 0) { hint.textContent = ''; return; }
    const parts = core.splitInstallments(charged, n);
    const fee = Number.isFinite(amount) && charged > amount ? charged - amount : 0;
    hint.textContent = `${n > 1 ? `${n}x de ${core.formatMoney(parts[parts.length - 1])}` : `À vista, ${core.formatMoney(charged)}`} na fatura do ${other.name}, a partir de ${core.formatDate(core.invoiceDates(other, core.invoiceKeyFor(other, $('#p-date').value || today)).due)}.`
      + (fee ? ` Juros/taxa de ${core.formatMoney(fee)} contam como despesa (categoria Dívidas).` : ' Não conta como despesa nova: as compras desta fatura já contaram.');
  }
  $('#pay-form').addEventListener('input', refreshPayer);
  $('#pay-form').addEventListener('change', refreshPayer);
  $('#pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = core.parseAmount($('#p-amount').value);
    const date = $('#p-date').value;
    const other = payer();
    let records;
    if (other) {
      const opts = { amount, charged: chargedValue(), installments: Number($('#p-inst').value), date };
      const errors = core.cardPayErrors(opts);
      const { payment, purchases } = errors.length ? {} : core.invoicePaidWithCard(card, key, other, opts);
      if (payment && advance) { payment.advance = true; payment.description = `Adiantamento fatura ${card.name} pago com ${other.name}`; }
      if (payment) errors.push(...core.validateTransaction(payment), ...purchases.flatMap((t) => core.validateTransaction(t)));
      if (errors.length) { $('#p-errors').innerHTML = [...new Set(errors)].map(esc).join('<br>'); return; }
      records = [payment, ...purchases];
    } else {
      const record = core.invoicePayment(card, key, { amount, accountId: $('#p-account').value, date, advance });
      const errors = core.validateTransaction(record);
      if (errors.length) { $('#p-errors').innerHTML = errors.map(esc).join('<br>'); return; }
      records = [record];
    }
    await applyReceipt(records[0], receipt.choice);
    await db.putMany('transactions', records);
    state.transactions.push(...records);
    render();
    openCardSheet(card.id, key);
    const what = advance ? 'Adiantamento' : 'Pagamento';
    toast(other ? `${what} registrado com o ${other.name}${records.length > 2 ? ` em ${records.length - 1}x` : ''}`
      : records[0].paid ? `${what} registrado` : `${what} agendado: marque como pago quando sair da conta`);
  });
}

export function openInvoicePaymentDetail(t) {
  const card = cardById(t.cardId);
  const debt = t.financed && state.debts.find((d) => d.id === t.debtId);
  // Pago com outro cartão: as compras ligadas no cartão que pagou.
  const linkedBuys = t.cardPayId ? state.transactions.filter((x) => x.cardPayId === t.cardPayId && x.id !== t.id)
    .sort((a, b) => (a.seriesIndex || 0) - (b.seriesIndex || 0)) : [];
  openSheet(t.financed ? 'Fatura parcelada' : t.advance ? 'Adiantamento de fatura' : 'Pagamento de fatura', `
    <div class="invoice-total">
      <div><small>Valor</small><strong>${core.formatMoney(t.amount)}</strong></div>
      <div><small>Data</small><strong>${core.formatDate(t.date)}</strong></div>
      <div><small>${t.financed ? 'Parcelamento' : t.viaCardId ? 'Pago com o cartão' : 'Conta'}</small><strong>${esc(t.financed ? debt?.name || 'Dívida removida' : t.viaCardId ? `${cardById(t.viaCardId).icon} ${cardById(t.viaCardId).name}` : accById(t.accountId).name)}</strong></div>
    </div>
    ${linkedBuys.length ? `<p class="small">No ${esc(cardById(t.viaCardId).name)}: ${linkedBuys.length > 1 ? `${linkedBuys.length}x de ${core.formatMoney(linkedBuys[linkedBuys.length - 1].amount)}` : 'à vista'}, total ${core.formatMoney(linkedBuys.reduce((s, x) => s + x.amount, 0))}. Excluir este pagamento exclui também ${linkedBuys.length > 1 ? 'essas parcelas' : 'essa compra'}.</p>` : ''}
    <p class="small">Fatura de ${esc(core.monthLabel(t.invoiceKey).toLowerCase())} do cartão ${esc(card.icon)} ${esc(card.name)}.</p>
    ${t.financed ? '' : receiptFieldHtml(t)}
    ${t.financed ? '<p class="muted small">O banco quitou esta fatura com um parcelamento: agora quem você paga são as parcelas do chefão. Para desfazer, exclua a dívida na Arena.</p>' : ''}
    <button class="btn secondary" type="button" id="ip-open">Ver fatura</button>
    ${t.financed ? '' : `<button class="btn" type="button" id="ip-save" hidden>Salvar comprovante</button>
      <button class="btn danger" type="button" id="ip-delete">Excluir ${t.advance ? 'adiantamento' : 'pagamento'}</button>`}
    <button class="btn secondary" type="button" data-close>Fechar</button>`);
  $('#ip-open').addEventListener('click', () => openCardSheet(t.cardId, t.invoiceKey));
  if (!t.financed) {
    // O botão "Salvar" só aparece depois de anexar, trocar ou remover.
    const receipt = bindReceiptField(t, { onChange: (choice) => { $('#ip-save').hidden = !choice; } });
    $('#ip-save').addEventListener('click', async () => {
      const record = { ...t };
      await applyReceipt(record, receipt.choice, t);
      await db.put('transactions', record);
      state.transactions = state.transactions.map((x) => (x.id === t.id ? record : x));
      closeSheet(); render(); toast('Comprovante salvo');
    });
  }
  $('#ip-delete')?.addEventListener('click', async () => {
    if (!confirm(`Excluir este ${t.advance ? 'adiantamento' : 'pagamento'}? O valor volta a ficar em aberto na fatura.`)) return;
    await forgetReceipts([t]);
    const ids = [t.id, ...linkedBuys.map((x) => x.id)];
    await db.removeMany('transactions', ids);
    state.transactions = state.transactions.filter((x) => !ids.includes(x.id));
    closeSheet(); render(); toast(t.advance ? 'Adiantamento excluído' : 'Pagamento excluído');
  });
}

// ---- Orçamento e categorias ---------------------------------------------

export async function savePlan(plan) {
  await db.put('plans', plan);
  state.plans.set(plan.month, plan);
}
// Assistente do planejamento em 3 passos:
// 1) renda + % de economia → orçamento; 2) limites por categoria; 3) cartão.
export function openPlanWizard(month, draft, step = 1) {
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

export async function copyPreviousPlan() {
  const prev = planFor(core.shiftMonth(state.month, -1));
  if (!prev) return;
  await savePlan({ ...structuredClone(prev), month: state.month });
  render();
  toast('Planejamento copiado do mês anterior');
}

// Categorias: a tela é uma tabela (views.js → viewCategories); aqui ficam o
// formulário (nova ou edição) e a remoção.
export function openCategoryForm(editing = null, type = 'expense') {
  // Com lançamentos, a categoria não troca de tipo (despesa viraria receita).
  const used = editing ? state.transactions.some((x) => x.categoryId === editing.id) : false;
  let ctype = editing?.type || type;
  let color = editing?.color || core.ACCOUNT_COLORS[state.categories.length % core.ACCOUNT_COLORS.length];
  const typeBtn = (v, label) => `<button type="button" data-ctype="${v}" class="${ctype === v ? `on ${v}-on` : ''}" ${used && v !== ctype ? 'disabled' : ''}>${label}</button>`;
  openSheet(editing ? 'Editar categoria' : 'Nova categoria', `<form id="cat-form">
      <div class="field"><div class="segmented" id="cat-type">${typeBtn('expense', 'Despesa')}${typeBtn('income', 'Receita')}</div>
        ${used ? '<p class="muted small">Esta categoria já tem lançamentos, por isso o tipo não muda.</p>' : ''}</div>
      <div class="field" style="display:flex;gap:8px">
        <input id="c-icon" type="text" maxlength="4" placeholder="🙂" style="width:64px;text-align:center" aria-label="Emoji" value="${esc(editing?.icon || '')}">
        <input id="c-name" type="text" maxlength="30" placeholder="Nome da categoria" aria-label="Nome" value="${esc(editing?.name || '')}"></div>
      ${emojiPicker('c-icon', EMOJIS.category, editing?.icon || '')}
      <div class="field"><label>Cor</label><div class="colors">
        ${core.ACCOUNT_COLORS.map((c) => `<button type="button" data-color="${c}" class="${c === color ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}</div></div>
      <div class="errors" id="c-errors"></div>
      <button class="btn" type="submit">${editing ? 'Salvar alterações' : 'Adicionar'}</button>
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);
  focusSoon('#c-name');

  const formEl = $('#cat-form');
  formEl.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ctype]');
    if (t) {
      if (t.disabled) return;
      ctype = t.dataset.ctype;
      formEl.querySelectorAll('[data-ctype]').forEach((b) => { b.className = b.dataset.ctype === ctype ? `on ${ctype}-on` : ''; });
      return;
    }
    const c = e.target.closest('[data-color]');
    if (c) {
      color = c.dataset.color;
      formEl.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b === c));
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#c-name').value.trim();
    if (!name) { $('#c-name').focus(); return; }
    // Nome repetido no mesmo tipo confunde a escolha no lançamento.
    const twin = state.categories.find((c) => c.type === ctype && c.id !== editing?.id
      && core.normalizeText(c.name) === core.normalizeText(name));
    if (twin) { $('#c-errors').textContent = `Já existe a categoria "${twin.name}" em ${ctype === 'income' ? 'receitas' : 'despesas'}.`; return; }
    const icon = $('#c-icon').value.trim() || editing?.icon || '🏷️';
    const cat = editing
      ? { ...editing, name, icon, color, type: used ? editing.type : ctype }
      : { id: `cat-${core.uid()}`, name, type: ctype, icon, color };
    await db.put('categories', cat);
    state.categories = editing ? state.categories.map((c) => (c.id === cat.id ? cat : c)) : [...state.categories, cat];
    state.catType = cat.type;
    closeSheet(); render(); toast(editing ? 'Categoria atualizada' : 'Categoria criada');
  });
}

export async function deleteCategory(id) {
  const cat = state.categories.find((c) => c.id === id);
  if (!cat) return;
  const inUse = state.transactions.some((x) => x.categoryId === id);
  const msg = inUse
    ? `Há lançamentos em "${cat.name}". Eles continuarão salvos, mas aparecerão como "Sem categoria". Remover mesmo assim?`
    : `Remover a categoria "${cat.name}"?`;
  if (!confirm(msg)) return;
  await db.remove('categories', id);
  state.categories = state.categories.filter((c) => c.id !== id);
  render(); toast('Categoria removida');
}

// ---- Objetivos ----------------------------------------------------------
