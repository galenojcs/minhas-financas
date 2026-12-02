// Regras do herói. Funções puras: tudo vem do dinheiro de verdade.
//   ❤️ Vida = dinheiro livre do mês (renda − gastos − contas do mês)
//   🛡️ Escudo = reserva de emergência (em meses de gastos cobertos)
//   ⭐ Experiência = hábitos (chefões derrotados, parcelas, objetivos, orçamento)
// Itens não mexem no dinheiro: são equipamentos visuais e o pergaminho
// (simulação de pagamento extra).
import {
  byMonth, summarize, monthKey, shiftMonth, todayISO, isCardPurchase, lateEstimate, isLate, spentValue, nextBusinessDay,
  goalProgress, debtStatus, cardBosses, cardInvoices, planExpenses, planTotals, addMonthsISO,
} from './core.js?v=68';

const phaseOf = (ratio) => (ratio <= 0 ? 'dead' : ratio > 0.66 ? 'full' : ratio > 0.33 ? 'hurt' : 'weak');

// ❤️ Vida do mês.
export function heroLife(transactions, plans, key, today = todayISO()) {
  const txs = byMonth(transactions, key);
  const sum = summarize(txs);
  const planned = plans.get?.(key)?.income || 0;
  const max = Math.max(sum.income, planned);
  const overdue = txs.filter((t) => t.type === 'expense' && !t.paid && !isCardPurchase(t) && isLate(t.date, today));
  const bleed = lateEstimate(overdue, 1, today);
  const free = max - sum.expense - bleed;
  const hp = Math.max(0, Math.min(max, free));
  const ratio = max ? hp / max : 0;
  return {
    max, hp, spent: sum.expense, bleed, ratio,
    deficit: free < 0 ? -free : 0,
    noIncome: max === 0,
    phase: max ? phaseOf(ratio) : 'full',
  };
}

// Gasto médio por mês (últimos 3 meses fechados) — base do escudo.
export function averageExpense(transactions, key) {
  const values = [1, 2, 3].map((i) => summarize(byMonth(transactions, shiftMonth(key, -i))).expense).filter((v) => v > 0);
  if (values.length) return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
  return summarize(byMonth(transactions, key)).expense;
}

export const SHIELD_TIERS = [
  { key: 'ouro', months: 6, label: 'Escudo de ouro' },
  { key: 'ferro', months: 3, label: 'Escudo de ferro' },
  { key: 'madeira', months: 1, label: 'Escudo de madeira' },
];

// 🛡️ Escudo: o objetivo marcado como reserva de emergência.
export function heroShield(goals, transactions, key, today = todayISO()) {
  const goal = goals.find((g) => g.emergency);
  if (!goal) return { goal: null, months: 0, tier: null, saved: 0, avg: 0 };
  const saved = Math.max(0, goalProgress(goal, today).saved);
  const avg = averageExpense(transactions, key);
  const months = avg ? saved / avg : 0;
  const tier = SHIELD_TIERS.find((t) => months >= t.months) || null;
  return { goal, saved, avg, months, tier: tier?.key || null, tierLabel: tier?.label || '' };
}

// Meses (já fechados) em que o gasto ficou dentro do planejamento.
// As despesas são separadas por mês uma vez só (antes, cada planejamento
// percorria todos os lançamentos). Pela data da fatura, uma compra vence no
// máximo 2 meses depois: bastam o mês do plano e os 2 anteriores.
export function monthsWithinBudget(transactions, plans, cards, key) {
  const byMonthIndex = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const m = monthKey(t.date);
    if (!byMonthIndex.has(m)) byMonthIndex.set(m, []);
    byMonthIndex.get(m).push(t);
  }
  let count = 0;
  for (const plan of plans.values?.() || []) {
    if (plan.month >= key) continue;
    const totals = planTotals(plan);
    if (!totals.limitsTotal) continue;
    const near = [-2, -1, 0].flatMap((d) => byMonthIndex.get(shiftMonth(plan.month, d)) || []);
    const spent = planExpenses(near, cards, plan.month, plan.cardMode).reduce((s, t) => s + spentValue(t), 0);
    if (spent <= totals.limitsTotal) count += 1;
  }
  return count;
}

// Hora do início e do fim de um dia, guardadas por data (eram calculadas de
// novo para cada lançamento).
const dayMsCache = new Map();
function dayMs(iso) {
  let v = dayMsCache.get(iso);
  if (!v) {
    v = { start: new Date(`${iso}T00:00:00`).getTime(), end: new Date(`${iso}T23:59:59`).getTime() };
    if (dayMsCache.size > 20000) dayMsCache.clear();
    dayMsCache.set(iso, v);
  }
  return v;
}
const endOfDayMs = (iso) => dayMs(iso).end;

// Meses (já fechados) em que todas as contas agendadas foram pagas em dia.
// Conta agendada = lançada antes do vencimento (createdAt < data).
// Faturas de cartão também contam: em dia = quitada até o próximo dia útil
// depois do vencimento, sem parcelamento. Parcelas de consignado (desconto
// em folha) não contam: são pagas sozinhas, sem depender da pessoa.
export function monthsAllOnTime(transactions, key, { cards = [], debts = [], today = todayISO() } = {}) {
  const payroll = new Set(debts.filter((d) => d.payroll).map((d) => d.id));
  const months = new Map();
  const mark = (m, onTime) => months.set(m, (months.get(m) ?? true) && onTime);
  for (const t of transactions) {
    if (t.type !== 'expense' || isCardPurchase(t) || payroll.has(t.debtId)) continue;
    const m = monthKey(t.date);
    if (m >= key || !(t.createdAt < dayMs(t.date).start)) continue;
    // Em dia = pago até o vencimento ou o próximo dia útil (venceu no sábado, pagou na segunda).
    mark(m, t.paid && (!(t.updatedAt > 1) || t.updatedAt <= endOfDayMs(nextBusinessDay(t.date))));
  }
  for (const card of cards) {
    for (const inv of cardInvoices(card, transactions, today).values()) {
      const m = monthKey(inv.due);
      if (!inv.total || m >= key) continue;
      const lastPay = inv.payments.map((p) => p.date).sort().at(-1);
      const settled = inv.remaining === 0 && !inv.financed && inv.payments.every((p) => p.paid);
      mark(m, settled && (!lastPay || lastPay <= inv.payBy));
    }
  }
  return [...months.values()].filter(Boolean).length;
}

const BOSS_XP = { lacaio: 100, elite: 250, chefao: 500, final: 1000 };
const LATE_INVOICE_XP = 25;
export const LEVEL_TITLES = ['Aprendiz', 'Aventureiro', 'Guardião do orçamento', 'Caçador de juros', 'Cavaleiro', 'Mestre das finanças', 'Lenda'];

export const xpForLevel = (level) => 50 * (level - 1) * level;
export function levelFromXp(xp) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level += 1;
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, title: LEVEL_TITLES[Math.min(level, LEVEL_TITLES.length) - 1], xp, base, next, ratio: (xp - base) / (next - base) };
}

// ⭐ Experiência e equipamentos.
export function heroProgress({ transactions, plans, cards, debts, goals }, key = monthKey(todayISO()), today = todayISO()) {
  const statuses = debts.map((d) => debtStatus(d, transactions, today));
  const defeatedDebts = statuses.filter((s) => s.defeated);
  const defeatedCards = cardBosses(cards, transactions, today).defeated;
  // Parcela de consignado é paga sozinha: não vale experiência.
  const payroll = new Set(debts.filter((d) => d.payroll).map((d) => d.id));
  const installmentsPaid = transactions.filter((t) => t.debtId && t.type === 'expense' && !t.debtExtra && t.paid && !payroll.has(t.debtId)).length;
  const goalsDone = goals.filter((g) => goalProgress(g, today).status === 'done').length;
  const budgetMonths = monthsWithinBudget(transactions, plans, cards, key);
  const onTimeMonths = monthsAllOnTime(transactions, key, { cards, debts, today });

  const sources = [
    { label: 'Chefões derrotados', count: defeatedDebts.length, xp: defeatedDebts.reduce((s, x) => s + (BOSS_XP[x.tier.key] || 100), 0) },
    // Pagar a fatura em dia vale mais (conta em "Meses com contas em dia"):
    // quitar a atrasada rende pouco, para o jogo não premiar o atraso.
    { label: 'Faturas atrasadas quitadas', count: defeatedCards.length, xp: defeatedCards.length * LATE_INVOICE_XP },
    { label: 'Parcelas pagas', count: installmentsPaid, xp: installmentsPaid * 10 },
    { label: 'Objetivos alcançados', count: goalsDone, xp: goalsDone * 200 },
    { label: 'Meses dentro do orçamento', count: budgetMonths, xp: budgetMonths * 150 },
    { label: 'Meses com contas em dia', count: onTimeMonths, xp: onTimeMonths * 100 },
  ];
  const xp = sources.reduce((s, x) => s + x.xp, 0);
  const lvl = levelFromXp(xp);
  const bossesDown = defeatedDebts.length + defeatedCards.length;
  const shield = heroShield(goals, transactions, key, today);

  const equipment = [
    { key: 'sword', icon: '⚔️', name: 'Espada', got: bossesDown >= 1, how: 'Derrote seu primeiro chefão.', progress: `${Math.min(bossesDown, 1)}/1` },
    { key: 'shield', icon: '🛡️', name: shield.tierLabel || 'Escudo', got: !!shield.tier,
      how: shield.goal ? 'Junte na reserva o equivalente a 1 mês de gastos (3 = ferro, 6 = ouro).' : 'Marque um objetivo como reserva de emergência.',
      progress: shield.goal ? `${(Math.floor(shield.months * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mês(es)` : '—' },
    { key: 'helmet', icon: '🪖', name: 'Elmo', got: budgetMonths >= 3, how: 'Feche 3 meses dentro do planejamento.', progress: `${Math.min(budgetMonths, 3)}/3` },
    { key: 'boots', icon: '👢', name: 'Botas', got: onTimeMonths >= 1, how: 'Feche um mês com todas as contas agendadas e faturas pagas em dia.', progress: `${Math.min(onTimeMonths, 1)}/1` },
    { key: 'cape', icon: '🧥', name: 'Capa', got: lvl.level >= 5, how: 'Chegue ao nível 5.', progress: `nível ${lvl.level}/5` },
  ];
  const gear = {
    sword: equipment[0].got, shield: shield.tier, helmet: equipment[2].got, boots: equipment[3].got, cape: equipment[4].got,
  };
  return { ...lvl, sources, equipment, gear, shield, bossesDown };
}

// Parcelas de chefões que venceram entre `since` (exclusive) e hoje: são os
// "ataques" dos chefões ao herói.
export function bossAttacks(debts, transactions, since, today = todayISO()) {
  const ids = new Set(debts.map((d) => d.id));
  return transactions
    .filter((t) => ids.has(t.debtId) && t.type === 'expense' && !t.debtExtra && t.date > since && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// 📜 Pergaminho: pagando `extra` a mais por mês (amortizando as últimas
// parcelas), em quantos meses o chefão cai? Conta conservadora: não inclui
// o desconto de juros que o banco dá na amortização.
export function simulateExtra(remainingCount, installmentValue, extra, firstDue) {
  if (!remainingCount || !installmentValue) return null;
  let months = 0;
  let left = remainingCount;
  let carry = 0;
  while (left > 0 && months < 1000) {
    months += 1;
    left -= 1;
    carry += extra;
    const cut = Math.floor(carry / installmentValue);
    if (cut > 0) { left -= cut; carry -= cut * installmentValue; }
  }
  return {
    months,
    saved: remainingCount - months,
    payoff: firstDue ? addMonthsISO(firstDue, months - 1) : null,
  };
}
