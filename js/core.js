// Regras do app: cálculos de saldo, orçamento, resumos e formatação.
// Funções puras (sem tela e sem banco), fáceis de reaproveitar no Android.
// Valores em dinheiro são sempre guardados em CENTAVOS (inteiros) para
// evitar erros de arredondamento.

export const DEFAULT_CATEGORIES = [
  { id: 'cat-salario', name: 'Salário', type: 'income', icon: '💼', color: '#2e9d6a' },
  { id: 'cat-extra', name: 'Renda extra', type: 'income', icon: '✨', color: '#3fb7a0' },
  { id: 'cat-moradia', name: 'Moradia', type: 'expense', icon: '🏠', color: '#5b6cf0' },
  { id: 'cat-mercado', name: 'Mercado', type: 'expense', icon: '🛒', color: '#e8833a' },
  { id: 'cat-transporte', name: 'Transporte', type: 'expense', icon: '🚗', color: '#3a9be8' },
  { id: 'cat-saude', name: 'Saúde', type: 'expense', icon: '💊', color: '#e0506b' },
  { id: 'cat-lazer', name: 'Lazer', type: 'expense', icon: '🎉', color: '#a35be0' },
  { id: 'cat-contas', name: 'Contas', type: 'expense', icon: '🧾', color: '#c9a227' },
  { id: 'cat-educacao', name: 'Educação', type: 'expense', icon: '📚', color: '#4f8f3a' },
  { id: 'cat-outros', name: 'Outros', type: 'expense', icon: '📦', color: '#8a8f98' },
  { id: 'cat-dividas', name: 'Dívidas', type: 'expense', icon: '⚔️', color: '#b3423a' },
];

export const DEBT_CATEGORY_ID = 'cat-dividas';

export const DEFAULT_ACCOUNT = { id: 'acc-carteira', name: 'Carteira', icon: '👛', color: '#c9a227', initialBalance: 0 };

export const ACCOUNT_COLORS = ['#c9a227', '#7a3fd1', '#e8833a', '#3a9be8', '#2e9d6a', '#e0506b', '#5b6cf0', '#4f8f3a'];

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ---- Dinheiro -----------------------------------------------------------

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

// Olho da barra do topo fechado: os valores aparecem como "R$ •••••"
// (privacidade). A busca e os campos de digitar continuam com o valor real.
let valuesHidden = false;
export const MASKED_MONEY = 'R$ •••••';
export function setValuesHidden(on) { valuesHidden = !!on; }
export const valuesAreHidden = () => valuesHidden;

// Negativo sai como "− R$ 5,00" (sinal de menos e espaço), igual às linhas.
// reveal = true ignora o olho fechado (texto da busca, por exemplo).
export function formatMoney(cents, reveal = false) {
  if (valuesHidden && !reveal) return MASKED_MONEY;
  const v = (cents || 0) / 100;
  return v < 0 ? `− ${money.format(-v)}` : money.format(v);
}

// Aceita "1.234,56", "1234,56", "1234.56", "R$ 12" e devolve centavos.
export function parseAmount(text) {
  // Arredonda pelos milésimos já inteiros: 0.285 * 100 daria 28,4999… → 28.
  if (typeof text === 'number') return Number.isFinite(text) ? Math.round(Math.round(text * 1000) / 10) : NaN;
  let s = String(text || '').replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    s = s.replace(/,/g, '');
  } else if (lastComma === -1 && lastDot !== -1) {
    // Só pontos: "1.234" é milhar; "12.5" é decimal.
    const parts = s.split('.');
    const decimals = parts[parts.length - 1];
    if (parts.length > 2 || decimals.length === 3) s = s.replace(/\./g, '');
  }
  // Conta em texto (reais e milésimos) para não errar no arredondamento:
  // "0.285" → 285 milésimos → 29 centavos.
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[2] && !m[3])) return NaN;
  const milli = Number(m[2] || 0) * 1000 + Number(`${m[3] || ''}000`.slice(0, 3));
  const cents = Math.round(milli / 10);
  return m[1] ? -cents : cents;
}

// ---- Datas e meses ------------------------------------------------------

export function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthKey(dateISO) {
  return String(dateISO).slice(0, 7); // "2026-11"
}

export function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  const name = MONTHS[m - 1];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`;
}

export function monthShort(key) {
  const [, m] = key.split('-').map(Number);
  return MONTHS_SHORT[m - 1];
}

export function formatDate(dateISO) {
  const [y, m, d] = dateISO.split('-');
  return `${d}/${m}/${y}`;
}

// Último dia do mês "2026-11" → "2026-11-30"
export function monthEnd(key) {
  const [y, m] = key.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${key}-${String(last).padStart(2, '0')}`;
}

// Soma meses a uma data mantendo o dia; se o mês for mais curto, usa o
// último dia (31/01 + 1 mês = 28/02 ou 29/02).
export function addMonthsISO(dateISO, n) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const target = new Date(y, m - 1 + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const pad = (v) => String(v).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}

// ---- Lançamentos --------------------------------------------------------

// Tipos: 'income' (receita), 'expense' (despesa), 'transfer' (transferência
// entre contas), 'invoice' (pagamento de fatura do cartão) e 'yield'
// (rendimento de um investimento: positivo ou negativo). Transferências,
// pagamentos de fatura e rendimentos NÃO contam como receita nem despesa: a
// despesa do cartão já foi contada na compra, e aplicar ou resgatar só muda
// o dinheiro de lugar.
// Compra no cartão = despesa com cardId (sem accountId): não mexe no saldo
// das contas até a fatura ser paga. Reembolso (estorno) no cartão = despesa
// no cartão com refund: true: abate da fatura e do gasto da categoria.
export function validateTransaction(t) {
  const errors = [];
  if (!['income', 'expense', 'transfer', 'invoice', 'yield'].includes(t.type)) errors.push('Escolha o tipo do lançamento.');
  if (t.type === 'yield') {
    if (!Number.isInteger(t.amount) || t.amount === 0) errors.push('O valor mudou? Informe um valor diferente do saldo atual.');
  } else if (!Number.isInteger(t.amount) || t.amount <= 0) errors.push('Informe um valor maior que zero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date || '')) errors.push('Informe uma data válida.');
  const onCard = t.type === 'expense' && t.cardId;
  // Fatura parcelada: quem paga é o parcelamento (as parcelas do chefão), não uma conta.
  // Fatura paga com outro cartão (viaCardId): quem paga é o outro cartão.
  const financed = t.type === 'invoice' && (t.financed || t.viaCardId);
  if (!t.accountId && !onCard && !financed) errors.push('Escolha a conta.');
  if (t.type === 'invoice' && t.viaCardId && t.viaCardId === t.cardId) errors.push('Escolha outro cartão para pagar esta fatura.');
  if (t.refund && !onCard) errors.push('Reembolso só pode ser lançado num cartão.');
  if (t.fee !== undefined) {
    if (t.type !== 'expense' || t.refund) errors.push('Juros e multa só valem para despesas.');
    else if (!Number.isInteger(t.fee) || t.fee <= 0) errors.push('Informe quanto foi de juros ou multa.');
    else if (Number.isInteger(t.amount) && t.fee > t.amount) errors.push('Os juros e a multa não podem ser maiores que o valor pago.');
  }
  if (t.type === 'invoice') {
    if (!t.cardId || !t.invoiceKey) errors.push('Fatura inválida.');
    return errors;
  }
  if (t.type === 'yield') return errors;
  if (t.type === 'transfer') {
    if (!t.toAccountId) errors.push('Escolha a conta de destino.');
    else if (t.toAccountId === t.accountId) errors.push('A conta de origem e a de destino precisam ser diferentes.');
  } else if (!t.categoryId) {
    errors.push('Escolha uma categoria.');
  }
  return errors;
}

// Divide um total em N parcelas inteiras; os centavos que sobram vão
// para a primeira parcela (100,00 em 3x = 33,34 + 33,33 + 33,33).
export function splitInstallments(total, count) {
  const base = Math.floor(total / count);
  const rest = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i === 0 ? rest : 0));
}

// Erro de uma série (ou null): parcelar não pode criar parcela de R$ 0,00.
export function seriesError(amount, mode, count) {
  if (mode === 'installments' && count >= 2 && Number.isInteger(amount) && amount > 0 && amount < count) {
    return `O valor é pequeno demais para ${count} parcelas: cada uma precisa ter pelo menos R$ 0,01.`;
  }
  return null;
}

// Cria os lançamentos de uma série a partir de um lançamento-base.
// mode: 'once' | 'installments' (divide o valor em N meses) | 'monthly' (repete o valor por N meses)
// Os meses seguintes ficam como pendentes, a não ser que a data já tenha passado.
export function buildSeries(base, mode, count, today = todayISO()) {
  if (mode === 'once' || !count || count < 2) return [{ ...base }];
  const seriesId = uid();
  const amounts = mode === 'installments' ? splitInstallments(base.amount, count) : Array(count).fill(base.amount);
  return amounts.map((amount, i) => {
    const date = addMonthsISO(base.date, i);
    return {
      ...base,
      id: i === 0 ? base.id : uid(),
      amount,
      date,
      // Compra no cartão com fatura escolhida: cada parcela vai para a fatura seguinte.
      ...(base.invoiceKey ? { invoiceKey: shiftMonth(base.invoiceKey, i) } : {}),
      paid: i === 0 ? base.paid : date <= today && base.paid,
      seriesId,
      seriesMode: mode,
      seriesIndex: i + 1,
      seriesCount: count,
      createdAt: (base.createdAt || Date.now()) + i,
    };
  });
}

export function seriesLabel(t) {
  if (!t.seriesId) return '';
  return t.seriesMode === 'installments' ? `${t.seriesIndex}/${t.seriesCount}` : 'fixo mensal';
}

export function byMonth(transactions, key) {
  return transactions.filter((t) => monthKey(t.date) === key);
}

export function sortByDateDesc(transactions) {
  return [...transactions].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

// Quanto uma despesa conta como gasto. A parcela de uma fatura parcelada
// traz `principal`: a parte que devolve o valor da fatura, cujas compras já
// contaram como despesa quando foram feitas. Só o resto (os juros) é gasto novo.
// Reembolso no cartão (refund: true) devolve dinheiro: conta como gasto negativo.
export const spentValue = (t) => (t.refund ? -t.amount : t.amount - (t.principal || 0));
// Quanto um lançamento no cartão pesa na fatura (reembolso abate).
export const cardValue = (t) => (t.refund ? -t.amount : t.amount);

export function summarize(transactions) {
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += spentValue(t);
  }
  return { income, expense, balance: income - expense };
}

// Quanto falta pagar e receber (lançamentos pendentes).
// É dinheiro que ainda vai sair ou entrar na conta: conta o valor cheio de
// cada lançamento (inclusive a parte de uma parcela de fatura parcelada que
// não conta como gasto) e os pagamentos de fatura agendados.
export function pendingSummary(transactions) {
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.paid) continue;
    if (t.type === 'income') income += t.amount;
    else if ((t.type === 'expense' && !t.cardId) || (t.type === 'invoice' && !t.financed)) expense += t.amount;
  }
  return { income, expense, balance: income - expense };
}

// ---- Contas e saldos ----------------------------------------------------

// Efeito de um lançamento no saldo de uma conta.
export function effectOn(t, accountId) {
  if (t.type === 'income' || t.type === 'yield') return t.accountId === accountId ? t.amount : 0;
  if (t.type === 'expense' || t.type === 'invoice') return t.accountId === accountId ? -t.amount : 0;
  if (t.type === 'transfer') {
    if (t.accountId === accountId) return -t.amount;
    if (t.toAccountId === accountId) return t.amount;
  }
  return 0;
}

// Saldo de cada conta.
//   paidOnly: true  → saldo atual (só o que já foi pago/recebido)
//   until: 'AAAA-MM-DD' → considera lançamentos até essa data (saldo previsto)
export function accountBalances(accounts, transactions, { paidOnly = false, until = null } = {}) {
  const result = new Map(accounts.map((a) => [a.id, a.initialBalance || 0]));
  for (const t of transactions) {
    if (paidOnly && !t.paid) continue;
    if (until && t.date > until) continue;
    for (const id of [t.accountId, t.toAccountId]) {
      if (id && result.has(id)) result.set(id, result.get(id) + effectOn(t, id));
    }
  }
  return result;
}

// ---- Investimentos -------------------------------------------------------
// Conta de investimento = conta com kind: 'investment' (Tesouro, CDB,
// poupança, corretora...). Aplicar = transferência para ela; resgatar =
// transferência de volta. Quando o valor muda, um lançamento 'yield' guarda
// a diferença (rendimento). O "Saldo atual" do início mostra só o dinheiro
// das contas comuns; o investido aparece à parte.

export const isInvestment = (account) => account?.kind === 'investment';
export const cashAccounts = (accounts) => accounts.filter((a) => !isInvestment(a));
export const investmentAccounts = (accounts) => accounts.filter(isInvestment);

// Resumo de uma conta de investimento.
//   balance: quanto vale hoje · applied: quanto você colocou (saldo inicial
//   + aplicações − resgates) · yieldTotal: quanto rendeu desde o começo ·
//   yieldMonth: quanto rendeu no mês `key`.
export function investmentSummary(account, transactions, key = monthKey(todayISO())) {
  let applied = account.initialBalance || 0;
  let yieldTotal = 0;
  let yieldMonth = 0;
  for (const t of transactions) {
    if (!t.paid) continue;
    if (t.type === 'yield' && t.accountId === account.id) {
      yieldTotal += t.amount;
      if (monthKey(t.date) === key) yieldMonth += t.amount;
    } else if (t.accountId === account.id || t.toAccountId === account.id) {
      applied += effectOn(t, account.id);
    }
  }
  return { balance: applied + yieldTotal, applied, yieldTotal, yieldMonth };
}

// Soma de todas as contas de investimento.
export function investmentsTotal(accounts, transactions, key = monthKey(todayISO())) {
  const out = { balance: 0, applied: 0, yieldTotal: 0, yieldMonth: 0, count: 0 };
  for (const a of investmentAccounts(accounts)) {
    const s = investmentSummary(a, transactions, key);
    for (const k of ['balance', 'applied', 'yieldTotal', 'yieldMonth']) out[k] += s[k];
    out.count += 1;
  }
  return out;
}

// Lançamento de rendimento para a conta passar a valer `newValue`
// (null se o valor não mudou).
export function yieldEntry(account, transactions, newValue, date = todayISO()) {
  const now = investmentSummary(account, transactions).balance;
  const diff = newValue - now;
  if (!diff) return null;
  return {
    type: 'yield', amount: diff, date, paid: true, accountId: account.id,
    description: diff > 0 ? 'Rendimento' : 'Desvalorização', categoryId: null, toAccountId: null, cardId: null,
  };
}

export function totalOf(balances) {
  let sum = 0;
  for (const v of balances.values()) sum += v;
  return sum;
}

// Saldo atual: tudo o que já foi pago/recebido, em todas as contas.
export function currentBalance(accounts, transactions) {
  return totalOf(accountBalances(cashAccounts(accounts), transactions, { paidOnly: true }));
}

// Saldo previsto de cada conta no fim do mês: inclui pendentes até o último
// dia do mês e as faturas de cartão que vencem até lá e ainda não foram pagas
// (saem da conta de pagamento do cartão).
export function forecastByAccount(accounts, transactions, key, cards = [], today = todayISO()) {
  const until = monthEnd(key);
  const result = accountBalances(accounts, transactions, { until });
  for (const inv of unpaidInvoices(cards, transactions, until, today)) {
    const id = result.has(inv.card.payAccountId) ? inv.card.payAccountId : accounts[0]?.id;
    if (id) result.set(id, result.get(id) - inv.remaining);
  }
  return result;
}

export function forecastBalance(accounts, transactions, key, cards = [], today = todayISO()) {
  return totalOf(forecastByAccount(cashAccounts(accounts), transactions, key, cards, today));
}

// ---- Dias úteis ---------------------------------------------------------
// Conta que vence no sábado, domingo ou feriado nacional pode ser paga no
// próximo dia útil sem atraso. Feriados bancários nacionais, incluindo os
// que dependem da Páscoa (Carnaval, Sexta-feira Santa e Corpus Christi).

function easterISO(y) {
  const a = y % 19; const b = Math.floor(y / 100); const c = y % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const holidayCache = new Map();
function holidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const fixed = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  if (year >= 2024) fixed.push('11-20'); // Consciência Negra (nacional desde 2024)
  const easter = easterISO(year);
  const set = new Set([
    ...fixed.map((md) => `${year}-${md}`),
    addDaysISO(easter, -48), addDaysISO(easter, -47), // Carnaval
    addDaysISO(easter, -2), // Sexta-feira Santa
    addDaysISO(easter, 60), // Corpus Christi
  ]);
  holidayCache.set(year, set);
  return set;
}

export function isBusinessDay(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).getDay();
  return weekday !== 0 && weekday !== 6 && !holidays(y).has(dateISO);
}

// Guardado por data: a lista chama isto para cada lançamento a cada desenho.
const businessDayCache = new Map();
export function nextBusinessDay(dateISO) {
  let d = businessDayCache.get(dateISO);
  if (d) return d;
  d = dateISO;
  while (!isBusinessDay(d)) d = addDaysISO(d, 1);
  if (businessDayCache.size > 20000) businessDayCache.clear();
  businessDayCache.set(dateISO, d);
  return d;
}

// Conta atrasada: já passou do vencimento (ou do dia útil seguinte a ele).
export const isLate = (dateISO, today = todayISO()) => nextBusinessDay(dateISO) < today;

// ---- Cartões de crédito -------------------------------------------------
// card: { id, name, icon, color, limit, closingDay, dueDay, payAccountId }
// A fatura é identificada pelo mês em que FECHA ("2026-12" = fecha em dez/2026).
// Compra feita até o dia do fechamento (inclusive) entra nessa fatura;
// a partir do dia seguinte, na próxima.

function dayInMonth(key, day) {
  const last = Number(monthEnd(key).slice(8));
  return `${key}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

export function invoiceKeyFor(card, dateISO) {
  const key = monthKey(dateISO);
  return dateISO > dayInMonth(key, card.closingDay) ? shiftMonth(key, 1) : key;
}

// Fatura de uma compra: a que foi escolhida no lançamento (invoiceKey) ou,
// se nenhuma foi escolhida, a que a data da compra indica.
export const purchaseInvoiceKey = (card, t) => t.invoiceKey || invoiceKeyFor(card, t.date);

// due: vencimento · payBy: último dia para pagar sem atraso (próximo dia útil).
export function invoiceDates(card, key) {
  const closing = dayInMonth(key, card.closingDay);
  const dueKey = card.dueDay > card.closingDay ? key : shiftMonth(key, 1);
  let due = dayInMonth(dueKey, card.dueDay);
  // Mês curto: fecha dia 28 e "vence dia 30" de fevereiro → 2 de março,
  // nunca no mesmo dia do fechamento.
  if (due <= closing) due = addDaysISO(`${dueKey}-01`, card.dueDay - 1);
  return { closing, due, payBy: nextBusinessDay(due), start: dayInMonth(shiftMonth(key, -1), card.closingDay) };
}

export const isCardPurchase = (t) => t.type === 'expense' && !!t.cardId;

// Lançamentos que não passam por conta nenhuma: compra no cartão e a
// quitação de uma fatura parcelada (quem paga são as parcelas do chefão).
export const withoutAccount = (t) => isCardPurchase(t) || (t.type === 'invoice' && !!(t.financed || t.viaCardId));

// Correções ao abrir o app: lançamentos de versões (ou backups) antigas não
// tinham conta nem situação; vão para a primeira conta e contam como pagos.
// Altera os lançamentos no lugar e devolve os que mudaram (para salvar).
export function repairTransactions(transactions, accounts) {
  const validIds = new Set(accounts.map((a) => a.id));
  const fixed = [];
  for (const t of transactions) {
    let changed = false;
    if (!withoutAccount(t) && (!t.accountId || !validIds.has(t.accountId))) { t.accountId = accounts[0].id; changed = true; }
    if (typeof t.paid !== 'boolean') { t.paid = true; changed = true; }
    if (changed) fixed.push(t);
  }
  return fixed;
}

// Todas as faturas de um cartão, numa passada só, em ordem. O que for pago a
// mais numa fatura vira crédito e abate das seguintes, como no banco.
//   paid: pagamentos desta fatura (adiantamentos inclusive) · advanced: só os adiantamentos
//   credit: crédito usado de faturas anteriores
//   remaining: o que falta (total − pago − crédito) · creditLeft: crédito que sobra
// Pagamento agendado (paid: false) já cobre a fatura, mas a situação fica
// "Pagamento agendado" até ser marcado como pago.
// Uma tela chama as faturas de 4 a 5 vezes (saldo previsto, "A pagar",
// contas a vencer, chefões, herói). Dentro de withCache(fn) os dados não
// mudam, então cada cartão é calculado uma vez só.
let invoiceCache = null;
export function withCache(fn) {
  if (invoiceCache) return fn();
  invoiceCache = new Map();
  try { return fn(); } finally { invoiceCache = null; }
}

export function cardInvoices(card, transactions, today = todayISO(), extraKeys = []) {
  if (!invoiceCache) return buildCardInvoices(card, transactions, today, extraKeys);
  const key = `${card.id}|${today}`;
  let entry = invoiceCache.get(key);
  if (!entry || entry.card !== card || entry.transactions !== transactions) {
    entry = { card, transactions, ledger: buildCardInvoices(card, transactions, today) };
    invoiceCache.set(key, entry);
  }
  // Mês sem compras nem pagamentos não está no cálculo guardado: calcula à parte.
  if (extraKeys.some((k) => !entry.ledger.has(k))) return buildCardInvoices(card, transactions, today, extraKeys);
  return entry.ledger;
}

function buildCardInvoices(card, transactions, today, extraKeys = []) {
  const byKey = new Map();
  const slot = (key) => {
    if (!byKey.has(key)) byKey.set(key, { purchases: [], payments: [] });
    return byKey.get(key);
  };
  for (const t of transactions) {
    if (t.cardId !== card.id) continue;
    if (isCardPurchase(t)) slot(purchaseInvoiceKey(card, t)).purchases.push(t);
    else if (t.type === 'invoice' && t.invoiceKey) slot(t.invoiceKey).payments.push(t);
  }
  for (const key of extraKeys) slot(key);
  const result = new Map();
  let carry = 0;
  for (const key of [...byKey.keys()].sort()) {
    const { purchases, payments } = byKey.get(key);
    // Reembolso abate do total; se passar das compras, a sobra vira crédito.
    const net = purchases.reduce((s, t) => s + cardValue(t), 0);
    const refunded = purchases.reduce((s, t) => s + (t.refund ? t.amount : 0), 0);
    const total = Math.max(net, 0);
    const paid = payments.reduce((s, t) => s + t.amount, 0) + Math.max(-net, 0);
    const advanced = payments.reduce((s, t) => s + (t.advance ? t.amount : 0), 0);
    const credit = Math.min(carry, Math.max(total - paid, 0));
    const remaining = Math.max(total - paid - credit, 0);
    carry = Math.max(paid + carry - total, 0);
    const { closing, due, payBy } = invoiceDates(card, key);
    const financed = payments.some((p) => p.financed);
    const scheduled = payments.some((p) => !p.paid);
    let status;
    if (today <= closing) status = 'open';
    else if (remaining === 0) status = !total ? 'empty' : financed ? 'financed' : scheduled ? 'scheduled' : 'paid';
    else status = today > payBy ? 'overdue' : 'closed';
    result.set(key, {
      card, key, purchases: sortByDateDesc(purchases), payments, total, paid, advanced, refunded, credit, remaining,
      creditLeft: carry, closing, due, payBy, status, financed,
    });
  }
  return result;
}

export function invoiceInfo(card, transactions, key, today = todayISO()) {
  return cardInvoices(card, transactions, today, [key]).get(key);
}

export const INVOICE_STATUS = {
  open: 'Fatura aberta', closed: 'Fatura fechada', paid: 'Fatura paga', overdue: 'Fatura vencida', empty: 'Sem compras',
  scheduled: 'Pagamento agendado', financed: 'Fatura parcelada',
};

// Todas as faturas que têm compras (para listas e previsões).
export function invoiceKeys(card, transactions) {
  const keys = new Set();
  for (const t of transactions) {
    if (isCardPurchase(t) && t.cardId === card.id) keys.add(purchaseInvoiceKey(card, t));
    if (t.type === 'invoice' && t.cardId === card.id) keys.add(t.invoiceKey);
  }
  return [...keys].sort();
}

// Faturas com valor em aberto que vencem até `until` (inclui as vencidas).
export function unpaidInvoices(cards, transactions, until, today = todayISO()) {
  const list = [];
  for (const card of cards) {
    for (const info of cardInvoices(card, transactions, today).values()) {
      if (info.remaining > 0 && info.due <= until) list.push(info);
    }
  }
  return list.sort((a, b) => a.due.localeCompare(b.due));
}

// Limite usado = compras (inclusive parcelas futuras) − pagamentos de fatura.
export function cardUsage(card, transactions) {
  let used = 0;
  for (const t of transactions) {
    if (t.cardId !== card.id) continue;
    if (isCardPurchase(t)) used += cardValue(t);
    // Pagamento agendado só libera o limite quando é pago de verdade.
    else if (t.type === 'invoice' && t.paid) used -= t.amount;
  }
  used = Math.max(used, 0);
  const limit = card.limit || 0;
  return { used, limit, available: limit - used, ratio: limit ? used / limit : 0 };
}

// Melhor cartão para comprar hoje: aquele em que a compra de hoje
// vence mais longe (mais dias até pagar).
export function bestCardToday(cards, today = todayISO()) {
  let best = null;
  for (const card of cards) {
    const { due } = invoiceDates(card, invoiceKeyFor(card, today));
    const days = Math.round((new Date(due) - new Date(today)) / 86400000);
    if (!best || days > best.days) best = { card, days, due };
  }
  return best;
}

// Agrupa por dia para a lista: [{ date, items, total }]
export function groupByDay(transactions) {
  const groups = new Map();
  for (const t of sortByDateDesc(transactions)) {
    if (!groups.has(t.date)) groups.set(t.date, []);
    groups.get(t.date).push(t);
  }
  return [...groups].map(([date, items]) => ({ date, items, total: summarize(items).balance }));
}

// ---- Categorias, orçamento e gráficos -----------------------------------

// type: 'expense' (padrão) ou 'income' para receitas por categoria.
export function expensesByCategory(transactions, categories, type = 'expense') {
  const totals = new Map();
  for (const t of transactions) {
    if (t.type !== type) continue;
    totals.set(t.categoryId, (totals.get(t.categoryId) || 0) + spentValue(t));
  }
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const fallback = { name: 'Sem categoria', icon: '❔', color: '#8a8f98' };
  return [...totals]
    .filter(([, total]) => total > 0) // categoria só com reembolso não entra no gráfico
    .map(([categoryId, total]) => ({ categoryId, total, ...(catMap.get(categoryId) || fallback), id: categoryId }))
    .sort((a, b) => b.total - a.total);
}

// "Meu desempenho" de um mês: quanto guardou da renda, o balanço comparado
// ao mês anterior, o peso das despesas fixas (fixo mensal, já pagas) e as
// categorias com mais gasto (a principal comparada à média dos 12 meses antes).
export function monthPerformance(transactions, categories, key) {
  const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
  const txs = byMonth(transactions, key);
  const { income, expense, balance } = summarize(txs);
  const prevBalance = summarize(byMonth(transactions, shiftMonth(key, -1))).balance;
  const fixed = txs.filter((t) => t.type === 'expense' && t.paid && t.seriesMode === 'monthly')
    .reduce((s, t) => s + spentValue(t), 0);
  const cats = expensesByCategory(txs, categories);
  let top = null;
  if (cats.length) {
    const c = cats[0];
    const past = [];
    for (let i = 1; i <= 12; i += 1) {
      const m = shiftMonth(key, -i);
      const v = byMonth(transactions, m).filter((t) => t.type === 'expense' && t.categoryId === c.categoryId)
        .reduce((s, t) => s + spentValue(t), 0);
      if (v > 0) past.push(v);
    }
    const avg = past.length ? Math.round(past.reduce((s, v) => s + v, 0) / past.length) : 0;
    top = { ...c, pctIncome: pct(c.total, income), avg, vsAvg: avg ? Math.round(((c.total - avg) / avg) * 100) : null };
  }
  return {
    income, expense, balance, prevBalance,
    savedPct: income > 0 ? Math.round((balance / income) * 100) : null,
    balanceChange: prevBalance ? Math.round(((balance - prevBalance) / Math.abs(prevBalance)) * 100) : null,
    fixed, fixedPct: pct(fixed, income),
    top,
    others: cats.slice(1, 4).map((c) => ({ ...c, pct: pct(c.total, expense) })),
  };
}

// Para cada categoria de despesa com limite: quanto foi gasto e quanto resta.
export function budgetStatus(monthTransactions, categories, budgets) {
  const spent = new Map(expensesByCategory(monthTransactions, categories).map((r) => [r.categoryId, r.total]));
  return budgets
    .filter((b) => b.limit > 0)
    .map((b) => {
      const category = categories.find((c) => c.id === b.categoryId);
      if (!category) return null;
      const used = spent.get(b.categoryId) || 0;
      const ratio = used / b.limit;
      return {
        category,
        limit: b.limit,
        spent: used,
        remaining: b.limit - used,
        ratio,
        level: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok',
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.ratio - a.ratio);
}

// ---- Planejamento mensal ------------------------------------------------
// plan: { month: 'AAAA-MM', income, savingsPct, limits: { categoryId: centavos },
//         cardMode: 'purchase' | 'invoice' }

export function emptyPlan(month) {
  return { month, income: 0, savingsPct: 10, limits: {}, cardMode: 'purchase' };
}

export function planTotals(plan) {
  const income = plan.income || 0;
  const pct = Math.min(100, Math.max(0, plan.savingsPct || 0));
  const budget = Math.round(income * (100 - pct) / 100);
  const limitsTotal = Object.values(plan.limits || {}).reduce((s, v) => s + (v > 0 ? v : 0), 0);
  return {
    income,
    budget,                                 // quanto pode gastar no mês
    savings: income - budget,               // quanto quer guardar
    limitsTotal,                            // soma dos limites por categoria
    uncategorized: budget - limitsTotal,    // orçamento ainda sem categoria (negativo = passou)
    plannedBalance: income - limitsTotal,   // receita planejada − gastos planejados
    plannedSavingsPct: income ? Math.round(((income - limitsTotal) / income) * 1000) / 10 : 0,
  };
}

export function planBudgets(plan) {
  return Object.entries(plan?.limits || {})
    .filter(([, limit]) => limit > 0)
    .map(([categoryId, limit]) => ({ categoryId, limit }));
}

// Despesas que contam no planejamento do mês. Compras no cartão podem contar
// pela data da compra ou pela data de vencimento da fatura.
export function planExpenses(transactions, cards, key, mode = 'purchase') {
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  return transactions.filter((t) => {
    if (t.type !== 'expense') return false;
    const card = t.cardId && cardMap.get(t.cardId);
    if (card && mode === 'invoice') {
      return monthKey(invoiceDates(card, purchaseInvoiceKey(card, t)).due) === key;
    }
    return monthKey(t.date) === key;
  });
}

// Gastos em categorias que não têm limite no planejamento.
export function unplannedSpending(expenses, categories, plan) {
  const limits = plan?.limits || {};
  return expensesByCategory(expenses, categories).filter((r) => !(limits[r.categoryId] > 0));
}

// Receita média dos últimos meses (para sugerir a renda no planejamento).
export function averageIncome(transactions, endKey, months = 3) {
  const values = [];
  for (let i = 1; i <= months; i++) {
    const v = summarize(byMonth(transactions, shiftMonth(endKey, -i))).income;
    if (v > 0) values.push(v);
  }
  return values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : 0;
}

// ---- Relatórios ---------------------------------------------------------

// Total por dia do mês: [{ day: 1, date: '2026-11-01', total }]
export function dailySeries(transactions, key, type = 'expense') {
  const last = Number(monthEnd(key).slice(8));
  const totals = new Array(last).fill(0);
  for (const t of transactions) {
    if (t.type !== type || monthKey(t.date) !== key) continue;
    totals[Number(t.date.slice(8)) - 1] += spentValue(t);
  }
  return totals.map((total, i) => ({ day: i + 1, date: `${key}-${String(i + 1).padStart(2, '0')}`, total }));
}

// Saldo de todas as contas ao fim de um dia (inclui pendentes até a data).
export function balanceAtEndOfDay(accounts, transactions, dateISO) {
  return totalOf(accountBalances(cashAccounts(accounts), transactions, { until: dateISO }));
}

// Busca simples: sem acentos e sem diferenciar maiúsculas.
export function normalizeText(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Receitas e despesas dos últimos `count` meses até `endKey`.
export function monthlySeries(transactions, endKey, count = 6) {
  const series = [];
  for (let i = count - 1; i >= 0; i--) {
    const key = shiftMonth(endKey, -i);
    series.push({ key, label: monthShort(key), ...summarize(byMonth(transactions, key)) });
  }
  return series;
}

// ---- Datas (dias) -------------------------------------------------------

export function addDaysISO(dateISO, n) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const date = new Date(y, m - 1, d + n);
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isoFromMs(ms) {
  const d = new Date(ms);
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysBetween(fromISO, toISO) {
  const [a, b] = [fromISO, toISO].map((s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); });
  return Math.round((b - a) / 86400000);
}

// ---- Tags ---------------------------------------------------------------

// "viagem, #Trabalho , viagem" → ["viagem", "Trabalho"] (sem repetir, ignora maiúsculas).
export function parseTags(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(/[,;]/)) {
    const tag = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 24);
    const key = normalizeText(tag);
    if (tag && !seen.has(key)) { seen.add(key); out.push(tag); }
  }
  return out;
}

// Tags usadas, da mais usada para a menos usada: [{ tag, count }]
export function allTags(transactions) {
  const map = new Map();
  for (const t of transactions) {
    for (const tag of t.tags || []) {
      const key = normalizeText(tag);
      const row = map.get(key) || { tag, count: 0 };
      row.count += 1;
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export const hasTag = (t, tag) => (t.tags || []).some((x) => normalizeText(x) === normalizeText(tag));

// Total por tag (despesas ou receitas). Um lançamento com 2 tags conta nas 2.
export function totalsByTag(transactions, type = 'expense') {
  const map = new Map();
  for (const t of transactions) {
    if (t.type !== type) continue;
    for (const tag of t.tags || []) {
      const key = normalizeText(tag);
      const row = map.get(key) || { tag, total: 0, count: 0 };
      row.total += spentValue(t);
      row.count += 1;
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

// ---- Objetivos ----------------------------------------------------------

// Quanto já foi guardado, quanto falta e quanto guardar por mês até o prazo.
export function goalProgress(goal, today = todayISO()) {
  const saved = (goal.deposits || []).reduce((s, d) => s + d.amount, 0);
  const target = goal.target || 0;
  const remaining = Math.max(target - saved, 0);
  const ratio = target ? Math.max(saved, 0) / target : 0;
  let monthsLeft = null;
  let perMonth = null;
  if (goal.deadline) {
    const [y1, m1] = monthKey(today).split('-').map(Number);
    const [y2, m2] = monthKey(goal.deadline).split('-').map(Number);
    monthsLeft = goal.deadline >= today ? (y2 - y1) * 12 + (m2 - m1) + 1 : 0;
    perMonth = remaining ? Math.ceil(remaining / Math.max(monthsLeft, 1)) : 0;
  }
  let status = 'active';
  if (target && saved >= target) status = 'done';
  else if (goal.deadline && goal.deadline < today) status = 'late';
  return { saved, target, remaining, ratio, monthsLeft, perMonth, status };
}

// ---- Calendário e lembretes ---------------------------------------------

// Semanas do mês (domingo a sábado); dias fora do mês = null.
export function calendarWeeks(key) {
  const [y, m] = key.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const last = Number(monthEnd(key).slice(8));
  const cells = Array(first).fill(null);
  for (let d = 1; d <= last; d++) cells.push(`${key}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Faturas (com valor) que vencem no mês `key`.
export function invoicesDueIn(cards, transactions, key, today = todayISO()) {
  const list = [];
  for (const card of cards) {
    const keys = [shiftMonth(key, -1), key];
    const all = cardInvoices(card, transactions, today, keys);
    for (const k of keys) {
      const info = all.get(k);
      if (info.total > 0 && monthKey(info.due) === key) list.push(info);
    }
  }
  return list.sort((a, b) => a.due.localeCompare(b.due));
}

// Contas pendentes vencidas ou que vencem nos próximos `days` dias:
// lançamentos não pagos (fora do cartão) e faturas em aberto.
export function upcomingBills(transactions, cards, today = todayISO(), days = 3) {
  const until = addDaysISO(today, days);
  const txs = transactions
    .filter((t) => !t.paid && !isCardPurchase(t) && t.date <= until)
    .map((t) => ({ kind: 'tx', date: t.date, overdue: isLate(t.date, today), tx: t }));
  const invoices = unpaidInvoices(cards, transactions, until, today)
    .map((i) => ({ kind: 'invoice', date: i.due, overdue: i.payBy < today, invoice: i }));
  return [...txs, ...invoices].sort((a, b) => a.date.localeCompare(b.date));
}

// ---- Exportar CSV -------------------------------------------------------

// CSV com ";" e vírgula decimal (abre direto no Excel em português).
export function toCSV(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(';')).join('\r\n');
}

export const centsToDecimal = (cents) => (cents / 100).toFixed(2).replace('.', ',');

// Texto que começa com = + - @ vira fórmula no Excel (ex.: mensagem de um
// PIX "=HYPERLINK(...)"). O apóstrofo faz a planilha mostrar como texto.
export const csvText = (v) => {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

// ---- Cores --------------------------------------------------------------

// Cor que vai para o HTML (style="background:..."): só #rgb ou #rrggbb(aa).
// Qualquer outra coisa (ex.: vinda de um backup adulterado) vira cinza.
export const NEUTRAL_COLOR = '#8a8f98';
export const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : NEUTRAL_COLOR);
export const withSafeColor = (row) => (row && row.color !== undefined && safeColor(row.color) !== row.color ? { ...row, color: safeColor(row.color) } : row);

// ---- Chefões (dívidas) --------------------------------------------------
// Cada dívida é um chefão: a vida dele é o que falta pagar. As parcelas são
// despesas comuns ligadas à dívida (debtId). Pagar uma parcela = golpe;
// amortizar (pagar a mais e o banco tirar as últimas parcelas) = golpe crítico.
// Cartão só vira chefão quando a fatura vence sem ser paga inteira.

export const DEBT_KINDS = {
  consignado: { label: 'Consignado', icon: '💼' },
  emprestimo: { label: 'Empréstimo pessoal', icon: '💸' },
  financiamento: { label: 'Financiamento (casa, carro)', icon: '🏰' },
  fatura: { label: 'Parcelamento de fatura', icon: '💳' },
  outro: { label: 'Outra dívida', icon: '📜' },
};

// Tamanho do chefão pelo valor total (em centavos).
export function bossTier(maxHp, kind) {
  if (kind === 'financiamento') return { key: 'final', label: 'Chefe final', emoji: '🏰' };
  if (maxHp <= 100000) return { key: 'lacaio', label: 'Lacaio', emoji: '👺' };
  if (maxHp <= 1000000) return { key: 'elite', label: 'Elite', emoji: '👹' };
  return { key: 'chefao', label: 'Chefão', emoji: '🐉' };
}

const TAUNTS = {
  full: ['Você nunca vai me vencer!', 'Eu me alimento de juros…', 'Volte quando tiver coragem.'],
  hurt: ['Isso foi só um arranhão!', 'Você está ficando forte…', 'Não vai ser tão fácil!'],
  weak: ['Espere… vamos negociar!', 'Não… não pode ser!', 'Só mais um golpe e eu caio…'],
  dead: ['Derrotado!'],
};

// Fase da luta pela vida que resta.
export function bossPhase(hp, maxHp) {
  const r = maxHp ? hp / maxHp : 0;
  if (hp <= 0) return { key: 'dead', face: '💀', taunts: TAUNTS.dead };
  if (r > 0.66) return { key: 'full', face: '😠', taunts: TAUNTS.full };
  if (r > 0.33) return { key: 'hurt', face: '😰', taunts: TAUNTS.hurt };
  return { key: 'weak', face: '😵', taunts: TAUNTS.weak };
}

// Frase escolhida sempre igual para o mesmo chefão e fase.
export function bossTaunt(id, phase) {
  const list = phase.taunts;
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

// Parcelas que faltam criar: total − já pagas antes − amortizadas − já no app.
// Cria as parcelas (despesas pendentes) a partir de `firstDue`.
// Parcelamento de fatura (debt.financed = valor da fatura parcelada): cada
// parcela traz `principal`, a parte que devolve a fatura. Essa parte não conta
// como gasto de novo (as compras já contaram); só os juros contam.
export function buildDebtInstallments(debt, { fromIndex, count, firstDue, today = todayISO() }) {
  const shares = debt.financed > 0 ? splitInstallments(debt.financed, debt.installments) : null;
  return Array.from({ length: count }, (_, i) => {
    const date = addMonthsISO(firstDue, i);
    const principal = shares ? Math.min(shares[fromIndex + i - 1] || 0, debt.installmentValue) : 0;
    return {
      ...(principal ? { principal } : {}),
      id: uid(),
      createdAt: Date.now() + i,
      type: 'expense',
      amount: debt.installmentValue,
      description: debt.name,
      categoryId: DEBT_CATEGORY_ID,
      accountId: debt.accountId,
      cardId: null,
      toAccountId: null,
      date,
      paid: !!debt.payroll && date <= today,
      tags: [],
      debtId: debt.id,
      seriesId: `debt-${debt.id}`,
      seriesMode: 'installments',
      seriesIndex: fromIndex + i,
      seriesCount: debt.installments,
    };
  });
}

export const debtInstallments = (debt, transactions) => transactions
  .filter((t) => t.debtId === debt.id && t.type === 'expense' && !t.debtExtra)
  .sort((a, b) => a.date.localeCompare(b.date) || (a.seriesIndex || 0) - (b.seriesIndex || 0));

// Estimativa de multa (2%) + juros de mora (1% ao mês, ou a taxa da dívida)
// das parcelas atrasadas: é a "cura" do chefão.
export function lateEstimate(installments, monthlyRate, today = todayISO()) {
  let total = 0;
  for (const t of installments) {
    if (t.paid || !isLate(t.date, today)) continue;
    const months = Math.max(1, Math.ceil(daysBetween(t.date, today) / 30));
    const rate = (Number(monthlyRate) || 1) / 100;
    total += Math.round(t.amount * (0.02 + rate * months));
  }
  return total;
}

export function debtStatus(debt, transactions, today = todayISO()) {
  const inst = debtInstallments(debt, transactions);
  const extras = transactions.filter((t) => t.debtId === debt.id && t.debtExtra && t.paid);
  const pending = inst.filter((t) => !t.paid);
  const paidInApp = inst.filter((t) => t.paid);
  const maxHp = debt.installments * debt.installmentValue;
  const baseHp = pending.reduce((s, t) => s + t.amount, 0);
  const overdue = pending.filter((t) => isLate(t.date, today));
  const heal = lateEstimate(pending, debt.monthlyRate, today);
  const hp = baseHp + heal;
  const paidCount = (debt.paidBefore || 0) + paidInApp.length;
  // Dia do golpe: quando foi marcado como pago (updatedAt), não o vencimento.
  const hitDate = (t) => (t.updatedAt > 1 ? isoFromMs(t.updatedAt) : t.date);
  const lastPaid = [...paidInApp, ...extras].map(hitDate).sort().at(-1) || null;
  const defeated = pending.length === 0;
  const phase = bossPhase(defeated ? 0 : hp, maxHp);
  return {
    debt,
    maxHp,
    hp,
    baseHp,
    heal,
    ratio: maxHp ? Math.min(1, hp / maxHp) : 0,
    paidCount,
    amortized: debt.amortizedCount || 0,
    remainingCount: pending.length,
    nextDue: pending[0] || null,
    overdue,
    extrasTotal: extras.reduce((s, t) => s + t.amount, 0),
    payoffDate: pending.at(-1)?.date || null,
    defeated,
    defeatedAt: defeated ? lastPaid : null,
    tier: bossTier(maxHp, debt.kind),
    phase,
  };
}

// Faturas vencidas que não foram pagas inteiras viram chefões. Quando a
// fatura é quitada depois do vencimento, o chefão aparece como derrotado.
export function cardBosses(cards, transactions, today = todayISO()) {
  const active = [];
  const defeated = [];
  for (const card of cards) {
    for (const inv of cardInvoices(card, transactions, today).values()) {
      const { key } = inv;
      // Ainda dá para pagar sem atraso, ou virou parcelamento (outro chefão).
      if (!inv.total || inv.payBy >= today || inv.financed) continue;
      const lastPay = inv.payments.filter((p) => p.paid).map((p) => p.date).sort().at(-1);
      const boss = {
        id: `card-${card.id}-${key}`, card, key, inv,
        name: `Fatura ${card.name} (${monthShort(key)}/${key.slice(2, 4)})`,
        maxHp: inv.total, hp: inv.remaining,
        ratio: inv.total ? inv.remaining / inv.total : 0,
      };
      boss.phase = bossPhase(boss.hp, boss.maxHp);
      if (inv.remaining > 0) active.push(boss);
      else if (lastPay && lastPay > inv.payBy) defeated.push({ ...boss, defeatedAt: lastPay });
    }
  }
  return { active, defeated };
}

// ---- Juros e multas -----------------------------------------------------
// Quanto o dinheiro custou num mês. Duas origens:
//   por atraso (dava para evitar): `fee` de uma despesa, a parte do valor que
//     foi juros, multa ou encargo. Conta paga atrasada guarda o total pago em
//     `amount` e a diferença em `fee`. Encargos do cartão (juros do rotativo,
//     multa, IOF) são uma compra no cartão com fee = amount.
//   contratados: os juros embutidos nas parcelas. Parcela com `principal`
//     (fatura parcelada ou paga com outro cartão): juros = parcela − principal.
//     Parcela de dívida com `borrowed` (quanto pegou emprestado): juros na
//     proporção (total das parcelas − emprestado) / total das parcelas.
//     Sem ele, com a taxa ao mês (`monthlyRate`): juros da tabela Price.
// Só conta o que já foi pago; parcelas pendentes do mês aparecem à parte.

export const INTEREST_GROUPS = {
  late: { label: 'Contas pagas com atraso', icon: '⏰', avoidable: true },
  card: { label: 'Encargos do cartão (juros, multa, IOF)', icon: '💳', avoidable: true },
  cardPay: { label: 'Juros de fatura paga com outro cartão', icon: '🔁', avoidable: false },
  debt: { label: 'Juros das parcelas de dívidas', icon: '⚔️', avoidable: false },
};

// Marca uma conta como paga com o total que saiu de fato da conta. O que
// passar do valor da conta vira `fee` (juros/multa). Devolve { record } ou { error }.
export function withLateFee(t, paidTotal) {
  const base = t.amount - (t.fee || 0);
  if (!Number.isInteger(paidTotal) || paidTotal <= 0) return { error: 'Informe quanto você pagou.' };
  if (paidTotal < base) return { error: `O valor pago não pode ser menor que o da conta (${formatMoney(base, true)}). Pagou só uma parte? Edite o valor do lançamento.` };
  const record = { ...t, amount: paidTotal, paid: true };
  if (paidTotal > base) record.fee = paidTotal - base;
  else delete record.fee;
  return { record };
}

// Voltar a conta para pendente tira os juros: ela volta a valer o original.
export function withoutLateFee(t) {
  if (!t.fee) return t;
  const { fee, ...rest } = t;
  return { ...rest, amount: t.amount - fee };
}

// Juros de um lançamento: { late, contracted, group } (zeros se não tiver).
export function interestParts(t, debtMap = new Map()) {
  const none = { late: 0, contracted: 0, group: null };
  if (t.type !== 'expense' || t.refund) return none;
  const late = t.fee > 0 ? Math.min(t.fee, t.amount) : 0;
  const base = t.amount - late;
  let contracted = 0;
  if (t.principal > 0) contracted = Math.max(0, base - t.principal);
  else if (t.debtId && !t.debtExtra) {
    const debt = debtMap.get(t.debtId);
    const total = debt ? debt.installments * debt.installmentValue : 0;
    if (debt?.borrowed > 0) {
      if (total > debt.borrowed) contracted = Math.round(base * ((total - debt.borrowed) / total));
    } else if (Number(debt?.monthlyRate) > 0 && t.seriesIndex >= 1) {
      // Tabela Price: a parcela k paga juros sobre o que ainda devia antes
      // dela, que é a parcela × (1 − (1+i)^−(n−k+1)). Mais juros no começo.
      const i = Number(debt.monthlyRate) / 100;
      const left = Math.max(1, debt.installments - t.seriesIndex + 1);
      contracted = Math.round(base * (1 - (1 + i) ** -left));
    }
  }
  if (!late && !contracted) return none;
  const group = late ? (t.cardId ? 'card' : 'late') : t.cardPayId ? 'cardPay' : 'debt';
  return { late, contracted, group };
}

// Relatório de um mês: total pago em juros e multas, separado por origem.
//   total · avoidable (por atraso) · contracted (embutidos nas parcelas)
//   groups: { late|card|cardPay|debt: { total, items: [{ tx, value }] } }
//   upcoming: juros das parcelas ainda pendentes neste mês
//   missingBorrowed: dívidas com parcela no mês sem o valor emprestado nem a
//     taxa de juros (não dá para separar os juros delas)
export function interestReport(transactions, debts, key) {
  const debtMap = new Map((debts || []).map((d) => [d.id, d]));
  const groups = Object.fromEntries(Object.keys(INTEREST_GROUPS).map((g) => [g, { total: 0, items: [] }]));
  let avoidable = 0;
  let contracted = 0;
  let upcoming = 0;
  const missing = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense' || monthKey(t.date) !== key) continue;
    const parts = interestParts(t, debtMap);
    if (t.debtId && !t.debtExtra && !t.principal && !parts.contracted) {
      const debt = debtMap.get(t.debtId);
      if (debt && !(debt.borrowed > 0) && !(Number(debt.monthlyRate) > 0)) missing.set(debt.id, debt);
    }
    if (!parts.group) continue;
    if (!t.paid) { upcoming += parts.contracted; continue; }
    avoidable += parts.late;
    contracted += parts.contracted;
    // A multa vai para o grupo do atraso; os juros da parcela, para o da dívida.
    if (parts.late) {
      const g = groups[t.cardId ? 'card' : 'late'];
      g.total += parts.late;
      g.items.push({ tx: t, value: parts.late });
    }
    if (parts.contracted) {
      const g = groups[t.cardPayId ? 'cardPay' : 'debt'];
      g.total += parts.contracted;
      g.items.push({ tx: t, value: parts.contracted });
    }
  }
  for (const g of Object.values(groups)) g.items.sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.value - a.value);
  return {
    key, total: avoidable + contracted, avoidable, contracted, groups, upcoming,
    missingBorrowed: [...missing.values()],
  };
}

// Total de juros e multas dos últimos `count` meses até `endKey`.
export function interestHistory(transactions, debts, endKey, count = 6) {
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const key = shiftMonth(endKey, -i);
    const r = interestReport(transactions, debts, key);
    out.push({ key, label: monthShort(key), total: r.total, avoidable: r.avoidable, contracted: r.contracted });
  }
  return out;
}

// "O Ralo": juros, multas e encargos dos últimos meses, com uma frase para
// fazer pensar. A frase muda com o mês, mas é sempre a mesma para o mesmo mês.
export const DRAIN_PHRASES = [
  'Esse dinheiro saiu da sua conta e não comprou absolutamente nada.',
  'Não virou comida, nem passeio, nem reserva. Virou lucro do banco.',
  'Cada real que caiu aqui trabalhou para outra pessoa.',
  'É o preço de pagar depois. E quem cobra nunca esquece.',
  'Dinheiro que você ganhou, mas nunca chegou a usar.',
];
export const DRAIN_EMPTY = 'Nada escorreu pelo ralo. Cada centavo ficou com você.';

export function drainPhrase(key, total = 1) {
  if (!total) return DRAIN_EMPTY;
  const [y, m] = String(key).split('-').map(Number);
  return DRAIN_PHRASES[((y || 0) * 12 + (m || 0)) % DRAIN_PHRASES.length];
}

// Quantos dias de renda um valor representa (renda do mês ÷ 30), com uma
// casa decimal. null quando não há renda para comparar.
export function incomeDays(amount, monthlyIncome) {
  if (!(monthlyIncome > 0) || !(amount > 0)) return null;
  return Math.round((amount / (monthlyIncome / 30)) * 10) / 10;
}

// ---- Montar registros (os formulários só salvam o que sai daqui) ---------
// Antes ficavam dentro das telas, sem teste; foi ali que nasceram erros.

// Pagamento de fatura. Com data futura fica agendado (paid: false): só sai
// do saldo atual quando for marcado como pago.
// Adiantamento (advance: true): um valor pago antes do vencimento, por conta
// da fatura. Abate da fatura como qualquer pagamento, mas aparece com nome
// próprio para não ser confundido com o pagamento da fatura.
export function invoicePayment(card, key, { amount, accountId, date, advance = false, today = todayISO() }) {
  const record = {
    id: uid(), createdAt: Date.now(), type: 'invoice', paid: !!date && date <= today,
    amount, accountId, cardId: card.id, invoiceKey: key, date,
    description: `${advance ? 'Adiantamento fatura' : 'Fatura'} ${card.name}`,
  };
  if (advance) record.advance = true;
  return record;
}

// Fatura paga com o limite de outro cartão (payer), à vista ou parcelada.
// Gera o pagamento desta fatura (sem conta: quem paga é o outro cartão) e a
// compra no outro cartão, em `installments` parcelas, uma em cada fatura.
// `charged` é o total cobrado no outro cartão (com juros ou taxa). Cada
// parcela traz `principal`, a parte que só devolve o valor desta fatura:
// essas compras já contaram como despesa, então só os juros são gasto novo.
// Tudo fica ligado por cardPayId (excluir o pagamento exclui as parcelas).
export function invoicePaidWithCard(card, key, payer, {
  amount, charged = amount, installments = 1, date, categoryId = DEBT_CATEGORY_ID, today = todayISO(),
}) {
  const cardPayId = uid();
  const count = Math.max(1, Math.min(48, Math.floor(installments) || 1));
  const payment = {
    id: uid(), createdAt: Date.now(), type: 'invoice', paid: true, amount, accountId: null,
    cardId: card.id, invoiceKey: key, date, viaCardId: payer.id, cardPayId,
    description: `Fatura ${card.name} paga com ${payer.name}`,
  };
  const base = {
    id: uid(), createdAt: Date.now() + 1, type: 'expense', paid: true, amount: charged, accountId: null,
    cardId: payer.id, categoryId, date, toAccountId: null, tags: [], cardPayId,
    description: `Pagamento fatura ${card.name}`,
  };
  const purchases = buildSeries(base, count > 1 ? 'installments' : 'once', count, today);
  // Só a parte que devolve a fatura deixa de ser gasto (nunca mais que a parcela).
  const principals = splitInstallments(Math.min(amount, charged), purchases.length);
  purchases.forEach((t, i) => { t.paid = true; t.principal = principals[i]; });
  return { payment, purchases };
}

// Erros do pagamento com outro cartão (antes de montar os registros).
export function cardPayErrors({ amount, charged, installments }) {
  const errors = [];
  if (!Number.isInteger(amount) || amount <= 0) errors.push('Informe um valor maior que zero.');
  if (!Number.isInteger(charged) || charged <= 0) errors.push('Informe o total cobrado no outro cartão.');
  else if (charged < amount) errors.push('O total cobrado no outro cartão não pode ser menor que o valor pago da fatura.');
  if (installments > 1 && Number.isInteger(charged) && charged < installments) errors.push('O valor é pequeno demais para tantas parcelas.');
  return errors;
}

// Parcelamento de fatura: o banco quita a fatura (registro sem conta) e a
// dívida passa a lembrar o valor parcelado (para separar juros de devolução).
export function financeInvoice(debt, inv, today = todayISO()) {
  const updated = { ...debt, financed: inv.remaining, financedInvoice: { cardId: inv.card.id, key: inv.key } };
  const record = {
    id: uid(), createdAt: Date.now(), type: 'invoice', financed: true, paid: true,
    amount: inv.remaining, accountId: null, cardId: inv.card.id, invoiceKey: inv.key,
    date: today, description: `Fatura ${inv.card.name} parcelada`, debtId: debt.id, tags: [],
  };
  return { debt: updated, record };
}

// Ao salvar uma dívida: as parcelas pagas ficam; as pendentes são refeitas
// com os dados novos (valor, quantidade, conta...).
export function rebuildDebtInstallments(debt, installments, today = todayISO()) {
  const paidInApp = installments.filter((t) => t.paid);
  const remove = installments.filter((t) => !t.paid);
  const left = Math.max(0, debt.installments - (debt.paidBefore || 0) - (debt.amortizedCount || 0) - paidInApp.length);
  const firstDue = remove[0]?.date || (paidInApp.length ? addMonthsISO(paidInApp.at(-1).date, 1) : debt.firstDue);
  const add = buildDebtInstallments(debt, { fromIndex: (debt.paidBefore || 0) + paidInApp.length + 1, count: left, firstDue, today });
  return { remove, add };
}

// Golpe crítico (amortização): paga `paid` e o banco tira as `count` últimas
// parcelas. Numa fatura parcelada, a parte que devolve a fatura não é gasto novo.
export function amortize(debt, pending, { paid, count, accountId, date }) {
  const removed = pending.slice(pending.length - count);
  const damage = removed.reduce((s, t) => s + t.amount, 0);
  const extra = {
    id: uid(), createdAt: Date.now(), type: 'expense', amount: paid,
    description: `Amortização ${debt.name}`, categoryId: DEBT_CATEGORY_ID,
    accountId, cardId: null, toAccountId: null, date, paid: true, tags: [],
    debtId: debt.id, debtExtra: true,
  };
  const principal = Math.min(paid, removed.reduce((s, t) => s + (t.principal || 0), 0));
  if (principal) extra.principal = principal;
  return { removed, damage, extra, debt: { ...debt, amortizedCount: (debt.amortizedCount || 0) + count } };
}

// Linhas escolhidas na importação de extrato → lançamentos. dest: id da
// conta ou "card:<id>". Sem id do banco (CSV), o importId é feito com data,
// valor e descrição, para reconhecer o repetido numa próxima importação.
export function statementRecords(rows, dest) {
  const cardId = dest.startsWith('card:') ? dest.slice(5) : null;
  return rows.map((r) => ({
    id: uid(), createdAt: Date.now(), type: r.type, amount: r.value,
    description: r.description.slice(0, 80), date: r.date, categoryId: r.categoryId,
    accountId: cardId ? null : dest, cardId, toAccountId: null, paid: true, tags: [],
    importId: r.importId || `imp:${r.date}:${r.amount}:${normalizeText(r.description)}`,
  }));
}

// Erro do formulário de dívida (ou null). isNew: cadastro novo (pede o
// vencimento da próxima parcela e não aceita "já paguei todas").
export function debtFormError(v, { isNew = true } = {}) {
  if (!v.name) return 'Dê um nome para a dívida.';
  if (!Number.isFinite(v.installmentValue) || v.installmentValue <= 0) return 'Informe o valor da parcela.';
  if (!(v.installments >= 1)) return 'Informe o total de parcelas.';
  if (isNew && v.paidBefore >= v.installments) return 'Já pagou todas? Então esse chefão já foi derrotado! 🏆';
  if (isNew && !/^\d{4}-\d{2}-\d{2}$/.test(v.firstDue || '')) return 'Informe o vencimento da próxima parcela.';
  if (!v.accountId) return 'Escolha a conta.';
  if (v.borrowed !== undefined && (!Number.isFinite(v.borrowed) || v.borrowed < 0)) return 'Valor emprestado inválido.';
  return null;
}

// Ordem sugerida de ataque: rotativo do cartão primeiro (o mais caro).
// avalanche = maior juro primeiro; bola de neve = menor vida primeiro.
export function attackOrder(debtStatuses, method = 'avalanche') {
  const list = debtStatuses.filter((s) => !s.defeated);
  if (method === 'snowball') return list.sort((a, b) => a.hp - b.hp);
  return list.sort((a, b) => (Number(b.debt.monthlyRate) || 0) - (Number(a.debt.monthlyRate) || 0) || a.hp - b.hp);
}

// ---- Lançamento rápido --------------------------------------------------

// Os lançamentos que você mais repete (últimos 90 dias), do mais frequente
// para o menos. Cada um traz o último usado como modelo: tocar no atalho
// preenche descrição, categoria, conta/cartão e valor.
export function quickPicks(transactions, type, today = todayISO(), limit = 6) {
  const since = addDaysISO(today, -90);
  const groups = new Map();
  for (const t of transactions) {
    if (t.type !== type || !t.description || t.date < since || t.debtId || t.importId) continue;
    const key = normalizeText(t.description);
    const g = groups.get(key) || { count: 0, last: null };
    g.count += 1;
    if (!g.last || t.date > g.last.date || (t.date === g.last.date && (t.createdAt || 0) > (g.last.createdAt || 0))) g.last = t;
    groups.set(key, g);
  }
  return [...groups.values()]
    .filter((g) => g.last.categoryId)
    .sort((a, b) => b.count - a.count || b.last.date.localeCompare(a.last.date))
    .slice(0, limit)
    .map(({ count, last }) => ({
      count,
      description: last.description,
      categoryId: last.categoryId,
      accountId: last.accountId || null,
      cardId: last.cardId || null,
      amount: last.amount,
    }));
}

// O último lançamento com a mesma descrição (para sugerir categoria e conta).
export function lastLike(transactions, description, type) {
  const desc = normalizeText(description);
  if (!desc) return null;
  let best = null;
  for (const t of transactions) {
    if (t.type !== type || !t.categoryId || normalizeText(t.description) !== desc) continue;
    if (!best || t.date > best.date) best = t;
  }
  return best;
}

// Lançamentos já feitos cuja descrição contém o que está sendo digitado
// (sem acento nem maiúsculas). Um por descrição, o mais recente; quem começa
// com o texto vem antes. Serve para copiar descrição, categoria e tags.
export function descriptionMatches(transactions, text, type, { limit = 5, excludeId = null } = {}) {
  const q = normalizeText(text);
  if (q.length < 2) return [];
  const best = new Map();
  for (const t of transactions) {
    if (t.type !== type || !t.description || t.id === excludeId) continue;
    const key = normalizeText(t.description);
    if (!key.includes(q)) continue;
    const cur = best.get(key);
    if (!cur || t.date > cur.date || (t.date === cur.date && (t.createdAt || 0) > (cur.createdAt || 0))) best.set(key, t);
  }
  return [...best.entries()]
    .sort(([ka, a], [kb, b]) => (kb.startsWith(q) - ka.startsWith(q)) || b.date.localeCompare(a.date))
    .slice(0, limit)
    .map(([, t]) => ({ description: t.description, categoryId: t.categoryId || '', tags: t.tags || [] }));
}

// Dias inteiros desde um instante (ms) até hoje.
export function daysSince(ms, today = todayISO()) {
  return ms ? daysBetween(isoFromMs(ms), today) : Infinity;
}

// ---- Registros repetidos entre aparelhos --------------------------------
// A sincronização junta os registros pelo id. Uma conta ou dívida cadastrada
// à mão em dois aparelhos (antes de ligar o Drive) tem ids diferentes e
// apareceria duas vezes. Aqui as repetidas viram uma só: fica o id da mais
// antiga, com os dados da alterada por último; lançamentos, cartões e
// dívidas passam a apontar para ela, e parcelas iguais (mesma data e valor)
// da dívida repetida são descartadas. Função pura: devolve a foto nova e as
// marcas de exclusão dos registros que sumiram.
const sameText = (s) => String(s || '').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const DEDUPE_KEYS = {
  accounts: (a) => `${sameText(a.name)}|${a.kind || ''}`,
  debts: (d) => `${sameText(d.name)}|${d.kind || ''}|${d.installmentValue || 0}|${d.installments || 0}`,
};

function groupRepeated(rows, keyFn) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const replace = new Map(); // id repetido -> id que fica
  const keep = [];
  const merged = new Set(); // ids que ficaram no lugar de outros
  for (const group of groups.values()) {
    if (group.length === 1) { keep.push(group[0]); continue; }
    const byAge = [...group].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
    const newest = [...group].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    const first = byAge[0];
    keep.push({ ...newest, id: first.id, createdAt: first.createdAt });
    merged.add(first.id);
    for (const row of byAge.slice(1)) replace.set(row.id, first.id);
  }
  return { keep, replace, merged };
}

export function dedupeSnapshot(snap, now = Date.now()) {
  const stores = { ...snap.stores };
  const tombs = [];
  const touched = (row) => ({ ...row, updatedAt: now });
  const accounts = groupRepeated(stores.accounts || [], DEDUPE_KEYS.accounts);
  const debts = groupRepeated(stores.debts || [], DEDUPE_KEYS.debts);
  if (!accounts.replace.size && !debts.replace.size) return { snap, changed: false };

  const acc = (id) => accounts.replace.get(id) || id;
  for (const id of accounts.replace.keys()) tombs.push({ key: `accounts:${id}`, store: 'accounts', id, deletedAt: now });
  for (const id of debts.replace.keys()) tombs.push({ key: `debts:${id}`, store: 'debts', id, deletedAt: now });
  // O que ficou no lugar das repetidas é gravado como alteração nova (para
  // valer nos outros aparelhos, que ainda têm a versão antiga).
  stores.accounts = accounts.keep.map((a) => (accounts.merged.has(a.id) ? touched(a) : a));
  stores.debts = debts.keep.map((d) => {
    if (accounts.replace.has(d.accountId)) return touched({ ...d, accountId: acc(d.accountId) });
    return debts.merged.has(d.id) ? touched(d) : d;
  });
  stores.cards = (stores.cards || []).map((c) => (accounts.replace.has(c.payAccountId)
    ? touched({ ...c, payAccountId: acc(c.payAccountId) }) : c));

  // Parcelas que a dívida que fica já tem (mesma data e valor).
  const txs = stores.transactions || [];
  const kept = new Set();
  for (const t of txs) if (t.debtId && !debts.replace.has(t.debtId)) kept.add(`${t.debtId}|${t.type}|${t.date}|${t.amount}`);
  const out = [];
  for (const t of txs) {
    let row = t;
    if (t.debtId && debts.replace.has(t.debtId)) {
      const debtId = debts.replace.get(t.debtId);
      const key = `${debtId}|${t.type}|${t.date}|${t.amount}`;
      if (kept.has(key)) { tombs.push({ key: `transactions:${t.id}`, store: 'transactions', id: t.id, deletedAt: now }); continue; }
      kept.add(key);
      row = { ...row, debtId };
    }
    if (accounts.replace.has(row.accountId) || accounts.replace.has(row.toAccountId)) {
      row = { ...row, accountId: row.accountId && acc(row.accountId), toAccountId: row.toAccountId && acc(row.toAccountId) };
    }
    out.push(row === t ? t : touched(row));
  }
  stores.transactions = out;
  return { snap: { ...snap, stores, deleted: [...(snap.deleted || []), ...tombs] }, changed: true };
}

// ---- Comprovantes ---------------------------------------------------------
// Cada lançamento pode ter um comprovante (foto ou PDF) guardado no Google
// Drive da pessoa, numa pasta visível organizada por ano e mês:
//   Guardião · Comprovantes / 2026 / 12 - Dezembro / 2026-12-04 Padaria R$ 25,90.jpg
// O lançamento guarda só { fileId, name, type, month } (ou pending: true
// enquanto o arquivo espera para subir, guardado só no aparelho).
export const RECEIPT_ROOT = 'Guardião · Comprovantes';
export const RECEIPT_MAX_BYTES = 15 * 1024 * 1024;

// Pastas (da raiz para dentro) do mês do lançamento.
export function receiptFolders(dateISO) {
  const [y, m] = monthKey(dateISO).split('-');
  const name = MONTHS[Number(m) - 1];
  return [RECEIPT_ROOT, y, `${m} - ${name.charAt(0).toUpperCase()}${name.slice(1)}`];
}

// Nome do arquivo no Drive: data, descrição e valor (fácil de achar na pasta).
export function receiptFileName(t, type = '') {
  const ext = /pdf/i.test(type) ? 'pdf' : /png/i.test(type) ? 'png' : /webp/i.test(type) ? 'webp' : 'jpg';
  const desc = String(t.description || 'Comprovante').replace(/[\/:*?"<>|#%\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const value = Number.isFinite(t.amount) ? ` ${formatMoney(Math.abs(t.amount), true)}` : '';
  return `${t.date} ${desc}${value}.${ext}`.replace(/ /g, ' ');
}

// Comprovantes já no Drive cujo lançamento mudou de mês: precisam ir para
// a pasta do mês novo.
export function receiptsToMove(transactions) {
  return transactions.filter((t) => t.receipt?.fileId && t.date && t.receipt.month !== monthKey(t.date));
}

export const receiptLink = (r) => (r?.fileId ? `https://drive.google.com/file/d/${r.fileId}/view` : '');
