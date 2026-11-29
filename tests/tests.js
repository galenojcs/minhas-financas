// Testes das regras de dinheiro (core.js, hero.js, statement.js e a junção
// da sincronização). Rodam no navegador: abra tests/index.html pelo servidor.
import * as core from '../js/core.js';
import * as hero from '../js/hero.js';
import * as statement from '../js/statement.js';
import { mergeSnapshots } from '../js/sync.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); } catch (err) { results.push({ name, ok: false, err }); }
}
const show = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && Number.isNaN(x) ? 'NaN' : x === Infinity ? 'Infinity' : x));
function eq(actual, expected, what = '') {
  if (show(actual) !== show(expected)) throw new Error(`${what ? `${what}: ` : ''}esperado ${show(expected)}, veio ${show(actual)}`);
}
const ok = (cond, what) => { if (!cond) throw new Error(what || 'condição falsa'); };

let n = 0;
const tx = (fields) => ({
  id: `t${++n}`, createdAt: n, type: 'expense', amount: 1000, description: '', categoryId: 'cat-x',
  accountId: 'a', cardId: null, toAccountId: null, date: '2026-03-01', paid: true, tags: [], ...fields,
});

// ---- Dinheiro e datas ---------------------------------------------------

test('parseAmount entende os formatos brasileiros', () => {
  eq(core.parseAmount('1.234,56'), 123456, '1.234,56');
  eq(core.parseAmount('1234,56'), 123456, '1234,56');
  eq(core.parseAmount('1234.56'), 123456, '1234.56');
  eq(core.parseAmount('R$ 12'), 1200, 'R$ 12');
  eq(core.parseAmount('1.234'), 123400, '1.234 é milhar');
  eq(core.parseAmount('12.5'), 1250, '12.5 é decimal');
  eq(core.parseAmount('0,10'), 10, '0,10');
  ok(Number.isNaN(core.parseAmount('')), 'vazio vira NaN');
});

test('formatMoney usa real com vírgula', () => {
  eq(core.formatMoney(123456).replace(/\s/g, ' '), 'R$ 1.234,56');
  eq(core.formatMoney(-500).replace(/\s/g, ' '), '-R$ 5,00');
});

test('splitInstallments joga os centavos na 1ª parcela', () => {
  eq(core.splitInstallments(10000, 3), [3334, 3333, 3333]);
  eq(core.splitInstallments(9000, 3), [3000, 3000, 3000]);
});

test('addMonthsISO usa o último dia em meses curtos', () => {
  eq(core.addMonthsISO('2026-01-31', 1), '2026-02-28');
  eq(core.addMonthsISO('2028-01-31', 1), '2028-02-29', 'ano bissexto');
  eq(core.addMonthsISO('2026-11-15', 3), '2027-02-15', 'virada de ano');
});

test('buildSeries cria parcelas com datas e situação certas', () => {
  const base = tx({ amount: 10000, date: '2026-01-31' });
  const s = core.buildSeries(base, 'installments', 3, '2026-01-31');
  eq(s.map((x) => x.date), ['2026-01-31', '2026-02-28', '2026-03-31']);
  eq(s.map((x) => x.amount), [3334, 3333, 3333]);
  eq(s.map((x) => x.paid), [true, false, false]);
  eq(s.map((x) => x.seriesIndex), [1, 2, 3]);
  eq(s[0].id, base.id, 'a 1ª mantém o id');
  const fixed = core.buildSeries(base, 'monthly', 2, '2026-01-31');
  eq(fixed.map((x) => x.amount), [10000, 10000], 'fixo repete o valor');
});

test('validateTransaction pede valor, conta e categoria', () => {
  eq(core.validateTransaction(tx({ amount: 0 })).length, 1, 'valor zero');
  eq(core.validateTransaction(tx({ categoryId: '' })), ['Escolha uma categoria.']);
  eq(core.validateTransaction(tx({ type: 'transfer', toAccountId: 'a' })), ['A conta de origem e a de destino precisam ser diferentes.']);
  eq(core.validateTransaction(tx({ accountId: null, cardId: 'c' })), [], 'compra no cartão não precisa de conta');
});

// ---- Saldos -------------------------------------------------------------

test('summarize ignora transferências', () => {
  const s = core.summarize([tx({ type: 'income', amount: 5000 }), tx({ amount: 2000 }), tx({ amount: 1000 }), tx({ type: 'transfer', amount: 700, toAccountId: 'b' })]);
  eq(s, { income: 5000, expense: 3000, balance: 2000 });
});

test('saldo atual conta só o pago e não conta compra no cartão', () => {
  const accounts = [{ id: 'a', initialBalance: 1000 }, { id: 'b', initialBalance: 0 }];
  const txs = [
    tx({ type: 'income', amount: 5000 }),
    tx({ amount: 2000, paid: false }),
    tx({ type: 'transfer', amount: 700, toAccountId: 'b' }),
    tx({ amount: 300, accountId: null, cardId: 'c' }),
  ];
  eq(core.currentBalance(accounts, txs), 6000);
  const byAcc = core.accountBalances(accounts, txs, { paidOnly: true });
  eq([byAcc.get('a'), byAcc.get('b')], [5300, 700]);
});

// ---- Cartões ------------------------------------------------------------

const card = { id: 'c', name: 'Roxo', closingDay: 5, dueDay: 12, payAccountId: 'a' };

test('compra no dia do fechamento vai para a fatura seguinte', () => {
  eq(core.invoiceKeyFor(card, '2026-03-04'), '2026-03');
  eq(core.invoiceKeyFor(card, '2026-03-05'), '2026-04');
  eq(core.invoiceDates(card, '2026-03').due, '2026-03-12');
  eq(core.invoiceDates({ closingDay: 25, dueDay: 5 }, '2026-03').due, '2026-04-05', 'vence no mês seguinte');
  eq(core.invoiceDates({ closingDay: 31, dueDay: 10 }, '2026-02').closing, '2026-02-28', 'dia 31 em fevereiro');
});

test('situação da fatura: aberta, fechada, vencida e paga', () => {
  const buy = tx({ amount: 10000, date: '2026-02-10', accountId: null, cardId: 'c' });
  eq(core.invoiceInfo(card, [buy], '2026-03', '2026-03-01').status, 'open');
  eq(core.invoiceInfo(card, [buy], '2026-03', '2026-03-10').status, 'closed');
  eq(core.invoiceInfo(card, [buy], '2026-03', '2026-03-13').status, 'overdue');
  const pay = tx({ type: 'invoice', amount: 10000, date: '2026-03-12', cardId: 'c', invoiceKey: '2026-03', categoryId: null });
  const paid = core.invoiceInfo(card, [buy, pay], '2026-03', '2026-03-13');
  eq([paid.status, paid.remaining], ['paid', 0]);
});

test('fatura vencida vira chefão e cai quando é quitada', () => {
  const buy = tx({ amount: 10000, date: '2026-02-10', accountId: null, cardId: 'c' });
  const part = tx({ type: 'invoice', amount: 4000, date: '2026-03-15', cardId: 'c', invoiceKey: '2026-03', categoryId: null });
  let b = core.cardBosses([card], [buy, part], '2026-03-16');
  eq([b.active.length, b.active[0].hp, b.active[0].maxHp], [1, 6000, 10000]);
  const rest = tx({ type: 'invoice', amount: 6000, date: '2026-03-20', cardId: 'c', invoiceKey: '2026-03', categoryId: null });
  b = core.cardBosses([card], [buy, part, rest], '2026-03-21');
  eq([b.active.length, b.defeated.length, b.defeated[0].defeatedAt], [0, 1, '2026-03-20']);
  eq(core.cardBosses([card], [buy], '2026-03-10').active.length, 0, 'antes do vencimento não é chefão');
});

// ---- Chefões (dívidas) --------------------------------------------------

test('multa e juros estimados das parcelas atrasadas', () => {
  const late = tx({ amount: 10000, date: '2026-01-10', paid: false });
  eq(core.lateEstimate([late], 1, '2026-03-01'), 400, '2% + 1% × 2 meses');
  eq(core.lateEstimate([late], 3, '2026-03-01'), 800, '2% + 3% × 2 meses');
  eq(core.lateEstimate([{ ...late, paid: true }], 1, '2026-03-01'), 0, 'paga não conta');
});

test('tamanho do chefão pelo valor', () => {
  eq(core.bossTier(100000).key, 'lacaio');
  eq(core.bossTier(100001).key, 'elite');
  eq(core.bossTier(1000001).key, 'chefao');
  eq(core.bossTier(500, 'financiamento').key, 'final');
});

test('vida do chefão: parcelas pendentes + multa das atrasadas', () => {
  const debt = { id: 'd', name: 'Empréstimo', kind: 'emprestimo', installments: 4, installmentValue: 10000, paidBefore: 0, monthlyRate: 2, accountId: 'a' };
  const inst = core.buildDebtInstallments(debt, { fromIndex: 1, count: 4, firstDue: '2026-01-10', today: '2026-01-01' });
  eq(inst.map((t) => t.date), ['2026-01-10', '2026-02-10', '2026-03-10', '2026-04-10']);
  inst[0].paid = true;
  const s = core.debtStatus(debt, inst, '2026-02-15');
  eq([s.maxHp, s.baseHp, s.heal, s.hp], [40000, 30000, 400, 30400]);
  eq([s.paidCount, s.remainingCount, s.overdue.length, s.defeated, s.tier.key], [1, 3, 1, false, 'lacaio']);
  inst.forEach((t) => { t.paid = true; });
  const end = core.debtStatus(debt, inst, '2026-05-01');
  eq([end.defeated, end.hp, end.phase.key], [true, 0, 'dead']);
});

test('ordem de ataque: avalanche (juro maior) e bola de neve (menor vida)', () => {
  const s = (id, rate, hp) => ({ debt: { id, monthlyRate: rate }, hp, defeated: false });
  const list = [s('a', 1, 500), s('b', 5, 9000), s('c', 2, 100)];
  eq(core.attackOrder([...list]).map((x) => x.debt.id), ['b', 'c', 'a']);
  eq(core.attackOrder([...list], 'snowball').map((x) => x.debt.id), ['c', 'a', 'b']);
});

// ---- Lançamento rápido --------------------------------------------------

test('atalhos: os lançamentos mais repetidos dos últimos 90 dias', () => {
  const txs = [
    tx({ description: 'Padaria', amount: 900, date: '2026-02-01', categoryId: 'cat-pao' }),
    tx({ description: 'PADARIA ', amount: 1000, date: '2026-02-10', categoryId: 'cat-pao' }),
    tx({ description: 'padaria', amount: 1200, date: '2026-02-20', categoryId: 'cat-pao', cardId: 'c', accountId: null }),
    tx({ description: 'Uber', amount: 2500, date: '2026-02-25', categoryId: 'cat-uber' }),
    tx({ description: 'Antigo', date: '2025-10-01' }),
    tx({ description: 'Parcela', debtId: 'd' }),
    tx({ type: 'income', description: 'Salário', categoryId: 'cat-sal' }),
  ];
  const picks = core.quickPicks(txs, 'expense', '2026-03-01');
  eq(picks.map((p) => [p.description, p.count, p.amount]), [['padaria', 3, 1200], ['Uber', 1, 2500]]);
  eq(picks[0].cardId, 'c', 'usa o cartão da última vez');
  eq(core.quickPicks(txs, 'income', '2026-03-01').map((p) => p.description), ['Salário']);
  eq(core.lastLike(txs, 'Padária', 'expense').amount, 1200, 'ignora acento e maiúsculas');
  eq(core.lastLike(txs, 'Mercado', 'expense'), null);
});

test('dias desde a última sincronização', () => {
  eq(core.daysSince(new Date(2026, 2, 1, 15).getTime(), '2026-03-08'), 7);
  eq(core.daysSince(0, '2026-03-08'), Infinity);
});

// ---- Herói --------------------------------------------------------------

test('vida do herói = renda − gastos − multas das contas atrasadas', () => {
  const txs = [
    tx({ type: 'income', amount: 600000, date: '2026-03-05', categoryId: 'cat-sal' }),
    tx({ amount: 300000, date: '2026-03-06' }),
    tx({ amount: 3000, date: '2026-03-02', paid: false }),
    tx({ amount: 9999, date: '2026-04-02' }),
  ];
  const life = hero.heroLife(txs, new Map(), '2026-03', '2026-03-10');
  eq([life.max, life.spent, life.bleed, life.hp, life.deficit, life.phase], [600000, 303000, 90, 296910, 0, 'hurt']);
  const red = hero.heroLife([...txs, tx({ amount: 400000, date: '2026-03-07' })], new Map(), '2026-03', '2026-03-10');
  eq([red.hp, red.deficit, red.phase], [0, 103090, 'dead']);
  const planned = hero.heroLife([], new Map([['2026-03', { income: 500000 }]]), '2026-03', '2026-03-10');
  eq([planned.max, planned.hp, planned.noIncome], [500000, 500000, false], 'usa a renda do planejamento');
});

test('nível pela experiência', () => {
  eq([0, 99, 100, 299, 300, 600].map((xp) => hero.levelFromXp(xp).level), [1, 1, 2, 2, 3, 4]);
});

test('escudo: meses de gastos guardados na reserva', () => {
  const goals = [{ id: 'g', emergency: true, target: 1000000, saved: 0, deposits: [{ amount: 300000, date: '2026-01-01' }] }];
  const txs = ['2026-01', '2026-02', '2025-12'].map((m) => tx({ amount: 100000, date: `${m}-10` }));
  const sh = hero.heroShield(goals, txs, '2026-03', '2026-03-10');
  ok(sh.goal, 'achou a reserva');
  eq([sh.avg, sh.months, sh.tier], [100000, 3, 'ferro'], '3 meses guardados = ferro');
  const poor = hero.heroShield([{ ...goals[0], deposits: [{ amount: 90000, date: '2026-01-01' }] }], txs, '2026-03', '2026-03-10');
  eq([poor.tier, poor.months], [null, 0.9], 'menos de 1 mês = sem escudo');
  eq(hero.heroShield([], txs, '2026-03').goal, null, 'sem reserva marcada');
});

test('pergaminho: pagando a mais, o chefão cai antes', () => {
  eq(hero.simulateExtra(6, 10000, 0, '2026-01-10').months, 6);
  const r = hero.simulateExtra(6, 10000, 5000, '2026-01-10');
  eq([r.months, r.saved, r.payoff], [4, 2, '2026-04-10']);
  eq(hero.simulateExtra(6, 50000, 50000).months, 3);
});

// ---- Extratos -----------------------------------------------------------

test('lê extrato CSV com ; e valores brasileiros', () => {
  const items = statement.parseCSV('Data;Descrição;Valor\n01/03/2026;SUPERMERCADO X;-123,45\n02/03/2026;PIX RECEBIDO;1.000,00\n');
  eq(items.map((i) => [i.date, i.description, i.amount]), [['2026-03-01', 'SUPERMERCADO X', -12345], ['2026-03-02', 'PIX RECEBIDO', 100000]]);
});

test('lê extrato OFX', () => {
  const ofx = 'OFXHEADER:100\n<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305120000<TRNAMT>-50.00<FITID>abc<MEMO>Padaria</STMTTRN></OFX>';
  const items = statement.parseOFX(ofx);
  eq(items.map((i) => [i.date, i.amount, i.description]), [['2026-03-05', -5000, 'Padaria']]);
});

test('não importa de novo o que já existe', () => {
  const have = [tx({ date: '2026-03-01', amount: 12345, description: 'Supermercado X' })];
  ok(statement.isDuplicate({ date: '2026-03-01', amount: -12345, description: 'SUPERMERCADO X' }, have), 'duplicado');
  ok(!statement.isDuplicate({ date: '2026-03-02', amount: -12345, description: 'SUPERMERCADO X' }, have), 'outro dia');
});

// ---- Sincronização ------------------------------------------------------

test('junção: vence a alteração mais nova; empate fica a do Drive', () => {
  const local = { stores: { transactions: [{ id: 'x', amount: 1, updatedAt: 10 }, { id: 'y', amount: 1, updatedAt: 5 }, { id: 'k', amount: 1, updatedAt: 7 }] }, deleted: [] };
  const remote = { stores: { transactions: [{ id: 'x', amount: 2, updatedAt: 20 }, { id: 'k', amount: 2, updatedAt: 7 }] }, deleted: [] };
  const { merged, localChanged, remoteChanged } = mergeSnapshots(local, remote, 1000);
  const byId = Object.fromEntries(merged.stores.transactions.map((r) => [r.id, r.amount]).sort());
  eq(byId, { k: 2, x: 2, y: 1 });
  eq([localChanged, remoteChanged], [true, true]);
});

test('junção: exclusão vence se for mais nova', () => {
  const day = 86400000;
  const now = 400 * day;
  const local = { stores: { transactions: [{ id: 'w', updatedAt: now - 5 }] }, deleted: [
    { key: 'transactions:z', store: 'transactions', id: 'z', deletedAt: now - 10 },
    { key: 'transactions:w', store: 'transactions', id: 'w', deletedAt: now - 20 },
    { key: 'transactions:old', store: 'transactions', id: 'old', deletedAt: 1 },
  ] };
  const remote = { stores: { transactions: [{ id: 'z', updatedAt: now - 15 }] }, deleted: [] };
  const { merged } = mergeSnapshots(local, remote, now);
  eq(merged.stores.transactions.map((r) => r.id), ['w'], 'z apagado, w editado depois da exclusão');
  eq(merged.deleted.map((t) => t.id).sort(), ['w', 'z'], 'exclusões com mais de 1 ano somem');
});

// ---- Investimentos ------------------------------------------------------

const cash = { id: 'a', name: 'Conta', initialBalance: 100000 };
const cdb = { id: 'i', name: 'CDB', kind: 'investment', initialBalance: 50000 };
const investTxs = () => [
  tx({ type: 'income', amount: 300000, categoryId: 'cat-salario', date: '2026-03-05' }),
  tx({ type: 'transfer', amount: 100000, accountId: 'a', toAccountId: 'i', categoryId: null, date: '2026-03-06' }),
  tx({ type: 'yield', amount: 1500, accountId: 'i', categoryId: null, date: '2026-02-28' }),
  tx({ type: 'yield', amount: 2300, accountId: 'i', categoryId: null, date: '2026-03-31' }),
  tx({ type: 'transfer', amount: 20000, accountId: 'i', toAccountId: 'a', categoryId: null, date: '2026-03-20' }),
  tx({ type: 'transfer', amount: 99900, accountId: 'a', toAccountId: 'i', categoryId: null, date: '2026-03-25', paid: false }),
];

test('investimento: aplicar e render não contam como receita nem despesa', () => {
  const s = core.summarize(investTxs());
  eq([s.income, s.expense], [300000, 0]);
});

test('investimento: valor, quanto colocou e quanto rendeu', () => {
  const s = core.investmentSummary(cdb, investTxs(), '2026-03');
  eq(s.applied, 50000 + 100000 - 20000, 'colocou (pendente não conta)');
  eq(s.yieldTotal, 3800, 'rendeu no total');
  eq(s.yieldMonth, 2300, 'rendeu em março');
  eq(s.balance, 133800, 'vale hoje');
});

test('investimento: saldo atual mostra só as contas comuns', () => {
  const txs = investTxs();
  eq(core.currentBalance([cash, cdb], txs), 100000 + 300000 - 100000 + 20000);
  eq(core.investmentsTotal([cash, cdb], txs, '2026-03').balance, 133800);
});

test('investimento: atualizar o valor gera rendimento ou desvalorização', () => {
  const txs = investTxs();
  eq(core.yieldEntry(cdb, txs, 140000, '2026-04-01').amount, 6200, 'subiu');
  eq(core.yieldEntry(cdb, txs, 130000, '2026-04-01').amount, -3800, 'caiu');
  eq(core.yieldEntry(cdb, txs, 133800), null, 'igual');
  eq(core.validateTransaction({ ...core.yieldEntry(cdb, txs, 130000, '2026-04-01') }), [], 'desvalorização é válida');
  ok(core.validateTransaction({ type: 'yield', amount: 0, date: '2026-04-01', accountId: 'i' }).length, 'zero não vale');
});

// ---- Casos-limite (análise da frente 1) ---------------------------------

test('parseAmount arredonda pelos milésimos sem erro de ponto flutuante', () => {
  eq(core.parseAmount('0,285'), 29, '0,285 → 29 centavos');
  eq(core.parseAmount(0.285), 29, 'número 0.285');
  eq(core.parseAmount('1,005'), 101, '1,005');
  eq(core.parseAmount('-50'), -5000, 'negativo');
  eq(core.parseAmount(',5'), 50, ',5');
  ok(Number.isNaN(core.parseAmount('10,5,3')), 'duas vírgulas não vale');
  ok(Number.isNaN(core.parseAmount('-')), 'só o sinal não vale');
});

test('parcelar não cria parcela de R$ 0,00', () => {
  ok(core.seriesError(5, 'installments', 10), 'R$ 0,05 em 10x');
  eq(core.seriesError(10, 'installments', 10), null, 'R$ 0,10 em 10x = 1 centavo cada');
  eq(core.seriesError(5, 'monthly', 10), null, 'fixo mensal repete o valor');
});

test('dias úteis: fim de semana e feriados nacionais (inclusive os da Páscoa)', () => {
  eq(core.nextBusinessDay('2026-03-14'), '2026-03-16', 'sábado → segunda');
  eq(core.nextBusinessDay('2026-04-03'), '2026-04-06', 'Sexta-feira Santa de 2026');
  eq(core.nextBusinessDay('2026-02-16'), '2026-02-18', 'Carnaval de 2026');
  eq(core.nextBusinessDay('2026-06-04'), '2026-06-05', 'Corpus Christi de 2026');
  eq(core.nextBusinessDay('2026-11-20'), '2026-11-23', 'Consciência Negra (sexta) → segunda');
  eq(core.nextBusinessDay('2026-03-12'), '2026-03-12', 'dia útil fica igual');
  ok(!core.isLate('2026-03-14', '2026-03-16'), 'venceu sábado, pagar segunda não é atraso');
  ok(core.isLate('2026-03-14', '2026-03-17'), 'terça já é atraso');
});

test('fatura que vence no domingo: pagar na segunda não é atraso nem chefão', () => {
  const c = { id: 'c', name: 'Roxo', closingDay: 5, dueDay: 15 }; // 15/03/2026 é domingo
  const buy = tx({ amount: 10000, date: '2026-02-10', accountId: null, cardId: 'c' });
  const inv = core.invoiceInfo(c, [buy], '2026-03', '2026-03-16');
  eq([inv.due, inv.payBy, inv.status], ['2026-03-15', '2026-03-16', 'closed']);
  eq(core.invoiceInfo(c, [buy], '2026-03', '2026-03-17').status, 'overdue');
  const pay = tx({ type: 'invoice', amount: 10000, date: '2026-03-16', cardId: 'c', invoiceKey: '2026-03', categoryId: null });
  const b = core.cardBosses([c], [buy, pay], '2026-03-20');
  eq([b.active.length, b.defeated.length], [0, 0], 'pago em dia: não houve chefão');
});

test('mês curto: vencimento nunca cai no dia do fechamento', () => {
  eq(core.invoiceDates({ closingDay: 28, dueDay: 30 }, '2026-02').due, '2026-03-02', 'fecha 28, "vence 30" de fevereiro');
  eq(core.invoiceDates({ closingDay: 28, dueDay: 30 }, '2026-03').due, '2026-03-30', 'março normal');
  eq(core.invoiceDates({ closingDay: 25, dueDay: 31 }, '2026-04').due, '2026-04-30', 'abril: dia 31 vira 30');
});

test('fatura paga a mais: a sobra vira crédito na seguinte', () => {
  const c = { id: 'c', closingDay: 25, dueDay: 5 };
  const txs = [
    tx({ amount: 10000, date: '2026-11-10', accountId: null, cardId: 'c' }),
    tx({ type: 'invoice', amount: 15000, date: '2026-11-26', cardId: 'c', invoiceKey: '2026-11', categoryId: null }),
    tx({ amount: 10000, date: '2026-11-26', accountId: null, cardId: 'c' }),
  ];
  const nov = core.invoiceInfo(c, txs, '2026-11', '2026-12-01');
  eq([nov.remaining, nov.status, nov.creditLeft], [0, 'paid', 5000]);
  const dec = core.invoiceInfo(c, txs, '2026-12', '2026-12-26');
  eq([dec.total, dec.credit, dec.remaining], [10000, 5000, 5000]);
  eq(core.unpaidInvoices([c], txs, '2027-01-31', '2026-12-26').map((i) => i.remaining), [5000]);
});

test('pagamento de fatura agendado: não sai do saldo atual antes de ser pago', () => {
  const accounts = [{ id: 'a', initialBalance: 100000 }];
  const c = { id: 'c', closingDay: 5, dueDay: 12, payAccountId: 'a' };
  const buy = tx({ amount: 50000, date: '2026-02-10', accountId: null, cardId: 'c' });
  const pay = tx({ type: 'invoice', amount: 50000, date: '2026-03-12', cardId: 'c', invoiceKey: '2026-03', categoryId: null, paid: false });
  eq(core.currentBalance(accounts, [buy, pay]), 100000, 'ainda não saiu');
  eq(core.invoiceInfo(c, [buy, pay], '2026-03', '2026-03-08').status, 'scheduled');
  eq(core.forecastBalance(accounts, [buy, pay], '2026-03', [c], '2026-03-08'), 50000, 'previsto conta uma vez só');
  eq(core.upcomingBills([buy, pay], [c], '2026-03-10', 3).map((b) => b.kind), ['tx'], 'aparece em contas a vencer');
});

test('fatura parcelada: quita a fatura e só os juros contam como gasto', () => {
  const c = { id: 'c', name: 'Roxo', closingDay: 5, dueDay: 12, payAccountId: 'a' };
  const buy = tx({ amount: 100000, date: '2026-02-10', accountId: null, cardId: 'c' });
  const debt = { id: 'd', kind: 'fatura', installments: 10, installmentValue: 13000, accountId: 'a', financed: 100000 };
  const financed = tx({ type: 'invoice', financed: true, debtId: 'd', amount: 100000, accountId: null, date: '2026-03-20', cardId: 'c', invoiceKey: '2026-03', categoryId: null });
  ok(!core.validateTransaction(financed).length, 'quitação sem conta é válida');
  const inst = core.buildDebtInstallments(debt, { fromIndex: 1, count: 10, firstDue: '2026-04-10', today: '2026-03-20' });
  eq(inst.map((t) => t.principal), Array(10).fill(10000), 'cada parcela devolve R$ 100 da fatura');
  const all = [buy, financed, ...inst];
  eq(core.invoiceInfo(c, all, '2026-03', '2026-03-25').status, 'financed');
  eq(core.cardBosses([c], all, '2026-03-25'), { active: [], defeated: [] }, 'não é chefão de cartão');
  eq(core.summarize(all).expense, 100000 + 10 * 3000, 'compras + só os juros');
  eq(core.currentBalance([{ id: 'a', initialBalance: 0 }], all), 0, 'quitação não mexe na conta');
  eq(core.debtStatus(debt, all, '2026-03-25').remainingCount, 10, 'a quitação não é parcela');
  ok(core.withoutAccount(financed) && core.withoutAccount(buy), 'ao abrir o app, não ganha conta');
  ok(!core.withoutAccount(inst[0]), 'parcela sai da conta');
});

// ---- Integridade dos dados (análise da frente 2) ------------------------

test('junção: depósitos no mesmo objetivo em dois aparelhos somam', () => {
  const goal = { id: 'g', name: 'Viagem', target: 100000, deposits: [{ id: 'd0', amount: 1000, date: '2026-11-01' }], updatedAt: 100 };
  const phone = { stores: { goals: [{ ...goal, deposits: [...goal.deposits, { id: 'dA', amount: 5000, date: '2026-11-28' }], updatedAt: 200 }] }, deleted: [] };
  const pc = { stores: { goals: [{ ...goal, name: 'Viagem 2027', deposits: [...goal.deposits, { id: 'dB', amount: 7000, date: '2026-11-28' }], updatedAt: 201 }] }, deleted: [] };
  const { merged } = mergeSnapshots(phone, pc, 1000);
  const g = merged.stores.goals[0];
  eq([g.name, g.deposits.map((d) => d.id)], ['Viagem 2027', ['d0', 'dA', 'dB']], 'fica o nome mais novo e os 3 depósitos');
  const again = mergeSnapshots({ stores: { goals: [g] }, deleted: [] }, pc, 1000);
  eq(again.merged.stores.goals[0].deposits.length, 3, 'juntar de novo não duplica');
  const removedOnPc = { stores: { goals: [{ ...g, deposits: g.deposits.filter((d) => d.id !== 'd0'), removedDeposits: ['d0'], updatedAt: 300 }] }, deleted: [] };
  eq(mergeSnapshots(phone, removedOnPc, 1000).merged.stores.goals[0].deposits.map((d) => d.id), ['dA', 'dB'], 'depósito removido não volta');
});

test('extrato CSV com linhas antes do cabeçalho e linhas de saldo', () => {
  const items = statement.parseCSV('Extrato Conta Corrente\nAgência 1234 Conta 56789-0\n\nData;Histórico;Valor\n31/10/2026;Saldo Anterior;1.500,00\n01/11/2026;PADARIA;-12,50\n02/11/2026;PIX RECEBIDO;100,00\n02/11/2026;S A L D O;1.587,50\n');
  eq(items.map((i) => [i.date, i.description, i.amount]), [['2026-11-01', 'PADARIA', -1250], ['2026-11-02', 'PIX RECEBIDO', 10000]]);
  eq(items.skipped, 0);
});

test('extrato CSV com valor sem sinal e coluna D/C', () => {
  const items = statement.parseCSV('Data;Descrição;Valor;D/C\n01/11/2026;PADARIA;12,50;D\n02/11/2026;SALARIO;3.000,00;C\n');
  eq(items.map((i) => i.amount), [-1250, 300000]);
  const tipo = statement.parseCSV('Data;Descrição;Valor;Tipo\n01/11/2026;PADARIA;12,50;Débito\n');
  eq(tipo.map((i) => i.amount), [-1250], 'coluna "Tipo" com Débito');
});

test('extrato CSV com data americana e linhas que não deu para ler', () => {
  const us = statement.parseCSV('Date,Description,Amount\n11/25/2026,COFFEE,-5.00\n11/05/2026,LUNCH,-20.00\n');
  eq(us.map((i) => i.date), ['2026-11-25', '2026-11-05'], 'mês/dia quando algum dia passa de 12');
  const bad = statement.parseCSV('Data;Descrição;Valor\n01/11/2026;PADARIA;-12,50\n31/02/2026;ERRO;-1,00\n05/11/2026;SEM VALOR;abc\n');
  eq([bad.length, bad.skipped], [1, 2], 'conta as linhas descartadas');
});

test('extrato OFX: o ponto é sempre o decimal', () => {
  const amt = (v) => statement.parseOFX(`<OFX><STMTTRN><DTPOSTED>20261101<TRNAMT>${v}<MEMO>x</STMTTRN>`)[0]?.amount;
  eq(['-50.00', '-50.000', '-1234.5', '-1,234.56', '-50,00', '1000', '+12.3'].map(amt), [-5000, -5000, -123450, -123456, -5000, 100000, 1230]);
});

test('repetido só na mesma conta ou cartão', () => {
  const have = [tx({ date: '2026-11-01', amount: 1250, description: 'Padaria', accountId: 'a' })];
  const item = { date: '2026-11-01', amount: -1250, description: 'PADARIA' };
  ok(statement.isDuplicate(item, have, 'a'), 'mesma conta');
  ok(!statement.isDuplicate(item, have, 'b'), 'outra conta');
  ok(!statement.isDuplicate(item, have, 'card:c'), 'cartão');
});

// ---- Segurança (análise da frente 3) ------------------------------------

test('CSV exportado não vira fórmula no Excel', () => {
  eq(['=HYPERLINK("x")', '+1', '-2', '@SOMA', 'Padaria', ''].map(core.csvText), ["'=HYPERLINK(\"x\")", "'+1", "'-2", "'@SOMA", 'Padaria', '']);
  eq(core.toCSV([[core.csvText('=1+1'), core.centsToDecimal(-1250)]]), "'=1+1;-12,50", 'valor negativo continua número');
});

test('só cores válidas vão para o HTML', () => {
  eq(['#c9a227', '#ABC', '#11223344'].map(core.safeColor), ['#c9a227', '#ABC', '#11223344']);
  eq(['red" onmouseover="x', 'url(javascript:x)', '', null].map(core.safeColor), Array(4).fill(core.NEUTRAL_COLOR));
  eq(core.withSafeColor({ id: 'a', color: 'red"x' }).color, core.NEUTRAL_COLOR);
  const ok1 = { id: 'b', color: '#fff' };
  ok(core.withSafeColor(ok1) === ok1, 'cor boa não copia o registro');
});

// ---- Resultado ----------------------------------------------------------

const failed = results.filter((r) => !r.ok);
const summary = document.getElementById('summary');
summary.textContent = failed.length ? `❌ ${failed.length} de ${results.length} testes falharam` : `✅ Todos os ${results.length} testes passaram`;
summary.className = failed.length ? 'fail' : 'ok';
document.getElementById('results').innerHTML = results.map((r) => `<li class="${r.ok ? 'ok' : 'fail'}">${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `<pre>${String(r.err?.message || r.err).replace(/</g, '&lt;')}</pre>`}</li>`).join('');
window.testResults = { total: results.length, failed: failed.map((r) => ({ name: r.name, error: String(r.err?.message || r.err) })) };
