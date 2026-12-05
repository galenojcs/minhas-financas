// Linha de um lançamento (lista, faturas, chefões, contas a vencer).
// Fica à parte para formulários e Arena usarem sem importar views.js.
import * as core from './core.js?v=86';
import { accById, cardById, catById, esc, state } from './ui.js?v=86';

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
    c = { name: `${t.advance ? 'Adiantamento fatura' : 'Fatura'} ${card.name}`, icon: '💳', color: card.color };
    const from = t.financed ? `⚔️ ${state.debts.find((d) => d.id === t.debtId)?.name || 'Parcelamento'}`
      : t.viaCardId ? `${cardById(t.viaCardId).icon} ${cardById(t.viaCardId).name}` : accById(t.accountId).name;
    where = `${esc(from)} → ${esc(card.icon)} ${esc(card.name)} (${core.monthShort(t.invoiceKey)})`;
  } else {
    c = catById(t.categoryId);
    where = `${t.refund ? '↩️ Reembolso · ' : ''}${esc(c.name)} · ${onCard ? `${esc(cardById(t.cardId).icon)} ${esc(cardById(t.cardId).name)}` : esc(accById(t.accountId).name)}`;
  }
  // Coluna "Conta" da tabela (computador).
  const col = t.type === 'transfer' || t.type === 'invoice' ? where
    : onCard ? `${esc(cardById(t.cardId).icon)} ${esc(cardById(t.cardId).name)}` : esc(accById(t.accountId).name);
  const isYield = t.type === 'yield';
  const sign = t.type === 'income' || t.refund || (isYield && t.amount > 0) ? '+' : t.type === 'expense' || (isYield && t.amount < 0) ? '−' : '';
  const amtClass = isYield ? (t.amount < 0 ? 'expense' : 'income') : t.refund ? 'income' : t.type;
  const series = core.seriesLabel(t);
  // Compras no cartão e faturas parceladas não têm "pago/pendente": quem diz
  // isso é a fatura. Pagamento de fatura pode estar agendado (data futura).
  const togglable = !onCard && !t.financed && !t.viaCardId && !isYield;
  const late = togglable && !t.paid && core.isLate(t.date);
  const payLabel = t.paid ? 'Marcar como pendente' : (t.type === 'income' ? 'Marcar como recebido' : 'Marcar como pago');
  return `<div class="tx ${togglable && !t.paid ? 'pending' : ''}">
    <button class="tx-main" data-edit="${esc(t.id)}">
      <span class="ico" style="background:${c.color}22">${esc(c.icon)}</span>
      <span class="info"><strong>${esc(t.description || c.name)}${series ? ` <em class="tag">${esc(series)}</em>` : ''}${t.receipt ? ' <span class="rc-mark" title="Tem comprovante" aria-label="Tem comprovante">📎</span>' : ''}</strong>
        <span>${where} · ${core.formatDate(t.date)}${late ? ` · <b class="expense">${t.type === 'income' ? 'atrasado' : 'vencido'}</b>` : ''}${t.fee ? ` · <b class="expense">${t.fee === t.amount ? 'juros/encargos' : `${core.formatMoney(t.fee)} de juros/multa`}</b>` : ''}${t.tags?.length ? ` · <span class="tx-tags">${t.tags.map((x) => `#${esc(x)}`).join(' ')}</span>` : ''}</span></span>
      <span class="amt ${amtClass}">${sign} ${core.formatMoney(Math.abs(t.amount))}</span>
      <span class="tx-c tx-date">${core.formatDate(t.date)}${late ? ` <b class="expense">${t.type === 'income' ? 'atrasado' : 'vencido'}</b>` : ''}</span>
      <span class="tx-c tx-cat"><i style="background:${c.color}22">${esc(c.icon)}</i>${esc(c.name)}</span>
      <span class="tx-c tx-acct">${col}</span>
    </button>
    ${togglable
      ? `<button class="pay-btn ${t.paid ? 'on' : ''}" data-toggle="${esc(t.id)}" aria-label="${payLabel}" title="${payLabel}">${t.paid ? '✓' : ''}</button>`
      : `<span class="pay-btn card-mark" title="${isYield ? 'Rendimento' : t.refund ? 'Reembolso no cartão' : onCard ? 'Compra no cartão' : t.advance ? 'Adiantamento de fatura' : 'Pagamento de fatura'}" aria-hidden="true">${isYield ? '📈' : '💳'}</span>`}
  </div>`;
}
