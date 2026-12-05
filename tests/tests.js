// Testes das regras de dinheiro (core.js, hero.js, statement.js e a junção
// da sincronização). Rodam no navegador: abra tests/index.html pelo servidor.
import * as core from '../js/core.js';
import * as hero from '../js/hero.js';
import * as statement from '../js/statement.js';
import { mergeSnapshots, copyPlan, COPY_KEEP } from '../js/sync.js';
import * as db from '../js/db.js';

// Testes síncronos rodam na hora; os assíncronos (banco) rodam um depois do
// outro, no fim, e o resultado só aparece quando todos terminam.
const results = [];
const queue = [];
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') { queue.push({ name, run: () => r }); return; }
    results.push({ name, ok: true });
  } catch (err) { results.push({ name, ok: false, err }); }
}
// Teste que usa o banco (IndexedDB): só roda no navegador, num banco à parte.
const dbTest = (name, fn) => { if (globalThis.indexedDB) queue.push({ name, run: fn }); };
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

test('olho fechado esconde os valores (menos com reveal)', () => {
  core.setValuesHidden(true);
  try {
    eq(core.formatMoney(123456), 'R$ •••••');
    eq(core.formatMoney(-500), 'R$ •••••');
    eq(core.formatMoney(123456, true).replace(/\s/g, ' '), 'R$ 1.234,56');
  } finally { core.setValuesHidden(false); }
  eq(core.formatMoney(500).replace(/\s/g, ' '), 'R$ 5,00');
});

test('formatMoney usa real com vírgula', () => {
  eq(core.formatMoney(123456).replace(/\s/g, ' '), 'R$ 1.234,56');
  eq(core.formatMoney(-500).replace(/\s/g, ' '), '− R$ 5,00');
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

test('compra no dia do fechamento entra na fatura que fecha nesse dia', () => {
  eq(core.invoiceKeyFor(card, '2026-03-04'), '2026-03');
  eq(core.invoiceKeyFor(card, '2026-03-05'), '2026-03');
  eq(core.invoiceKeyFor(card, '2026-03-06'), '2026-04');
  eq(core.invoiceDates(card, '2026-03').due, '2026-03-12');
  eq(core.invoiceDates({ closingDay: 25, dueDay: 5 }, '2026-03').due, '2026-04-05', 'vence no mês seguinte');
  eq(core.invoiceDates({ closingDay: 31, dueDay: 10 }, '2026-02').closing, '2026-02-28', 'dia 31 em fevereiro');
});

test('compra no cartão com fatura escolhida no lançamento', () => {
  const buy = tx({ amount: 1000, date: '2026-03-20', accountId: null, cardId: 'c', invoiceKey: '2026-03' });
  eq(core.purchaseInvoiceKey(card, buy), '2026-03', 'vale a fatura escolhida, não a data');
  eq(core.purchaseInvoiceKey(card, { ...buy, invoiceKey: undefined }), '2026-04', 'sem escolha, vale a data');
  eq(core.invoiceInfo(card, [buy], '2026-03', '2026-03-20').total, 1000, 'entra na fatura escolhida');
  eq(core.invoiceInfo(card, [buy], '2026-04', '2026-03-20').total, 0);
  const parts = core.buildSeries(buy, 'installments', 3);
  eq(parts.map((t) => t.invoiceKey), ['2026-03', '2026-04', '2026-05'], 'cada parcela na fatura seguinte');
  eq(core.buildSeries({ ...buy, invoiceKey: undefined }, 'installments', 2).map((t) => t.invoiceKey), [undefined, undefined], 'sem escolha, nada é guardado');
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

test('sugestões pela descrição: uma por descrição, a mais recente', () => {
  const txs = [
    tx({ id: 'a', description: 'Padaria', date: '2026-02-01', categoryId: 'cat-velha', tags: ['casa'] }),
    tx({ id: 'b', description: 'padária ', date: '2026-02-20', categoryId: 'cat-pao', tags: ['casa', 'café'] }),
    tx({ id: 'c', description: 'Pão na padaria', date: '2026-02-25', categoryId: 'cat-pao' }),
    tx({ id: 'd', description: 'Uber', date: '2026-02-25', categoryId: 'cat-uber' }),
    tx({ id: 'e', type: 'income', description: 'Padaria (venda)', categoryId: 'cat-x' }),
  ];
  const m = core.descriptionMatches(txs, 'PADA', 'expense');
  eq(m.map((x) => x.description), ['padária ', 'Pão na padaria'], 'quem começa com o texto vem primeiro');
  eq(m[0].categoryId, 'cat-pao', 'copia a categoria da última vez');
  eq(m[0].tags, ['casa', 'café']);
  eq(core.descriptionMatches(txs, 'p', 'expense'), [], 'pelo menos 2 letras');
  eq(core.descriptionMatches(txs, 'uber', 'expense', { excludeId: 'd' }), [], 'não sugere o próprio lançamento');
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

test('junção: conta e dívida cadastradas nos dois aparelhos viram uma só', () => {
  const debt = (id, acc, at) => ({ id, name: 'Empréstimo Banco', kind: 'emprestimo', installmentValue: 50000, installments: 10, accountId: acc, createdAt: at, updatedAt: at });
  const inst = (id, debtId, acc, date, paid) => ({ id, type: 'expense', amount: 50000, date, debtId, accountId: acc, paid, updatedAt: 5 });
  const phone = { stores: {
    accounts: [{ id: 'acc-carteira', name: 'Carteira' }, { id: 'a1', name: 'Nubank', createdAt: 10, updatedAt: 10, initialBalance: 100 }],
    cards: [{ id: 'c1', name: 'Roxo', payAccountId: 'a1', updatedAt: 3 }],
    debts: [debt('d1', 'a1', 10)],
    transactions: [inst('t1', 'd1', 'a1', '2026-12-05', false), inst('t2', 'd1', 'a1', '2027-01-05', false), { id: 'x1', type: 'expense', amount: 900, date: '2026-11-02', accountId: 'a1', updatedAt: 5 }],
  }, deleted: [] };
  const pc = { stores: {
    accounts: [{ id: 'acc-carteira', name: 'Carteira' }, { id: 'a2', name: ' nubank ', createdAt: 20, updatedAt: 30, initialBalance: 250 }],
    debts: [debt('d2', 'a2', 20)],
    transactions: [inst('t3', 'd2', 'a2', '2026-12-05', false), inst('t4', 'd2', 'a2', '2027-02-05', false), { id: 'x2', type: 'transfer', amount: 100, date: '2026-11-03', accountId: 'acc-carteira', toAccountId: 'a2', updatedAt: 5 }],
  }, deleted: [] };
  const { merged, remoteChanged } = mergeSnapshots(phone, pc, 1000);
  const s = merged.stores;
  eq(s.accounts.map((a) => [a.id, a.initialBalance]), [['acc-carteira', undefined], ['a1', 250]], 'fica o id mais antigo com o saldo alterado por último');
  eq(s.debts.map((d) => d.id), ['d1'], 'uma dívida só');
  eq(s.transactions.map((t) => t.id).sort(), ['t1', 't2', 't4', 'x1', 'x2'], 'parcela repetida (mesma data) sai, a que falta fica');
  ok(s.transactions.every((t) => !t.debtId || t.debtId === 'd1'), 'parcelas apontam para a dívida que ficou');
  ok(s.transactions.every((t) => t.accountId !== 'a2' && t.toAccountId !== 'a2'), 'lançamentos apontam para a conta que ficou');
  eq(s.cards[0].payAccountId, 'a1', 'cartão aponta para a conta que ficou');
  const gone = merged.deleted.map((t) => t.key).sort();
  eq(gone, ['accounts:a2', 'debts:d2', 'transactions:t3'], 'repetidas somem também nos outros aparelhos');
  ok(remoteChanged, 'envia a correção para o Drive');
  // O outro aparelho (ainda com as repetidas) recebe a correção e não volta a duplicar.
  const again = mergeSnapshots(pc, merged, 2000);
  eq([again.merged.stores.accounts.length, again.merged.stores.debts.length, again.merged.stores.transactions.length], [2, 1, 5], 'o PC fica igual');
  eq(mergeSnapshots(merged, merged, 3000).localChanged, false, 'sem repetidas, nada muda');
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

// ---- Cobertura (análise da frente 5) ------------------------------------

test('"A pagar" e "A receber": dinheiro que ainda vai sair ou entrar', () => {
  const s = core.pendingSummary([
    tx({ type: 'income', amount: 5000, paid: false }),
    tx({ amount: 2000, paid: false }),
    tx({ amount: 300, accountId: null, cardId: 'c' }),
    tx({ type: 'invoice', amount: 1500, cardId: 'c', invoiceKey: '2026-03', paid: false, categoryId: null }),
    tx({ type: 'invoice', amount: 9000, cardId: 'c', invoiceKey: '2026-02', financed: true, accountId: null, categoryId: null }),
    tx({ amount: 13000, principal: 10000, debtId: 'd', paid: false }),
    tx({ type: 'transfer', amount: 700, toAccountId: 'b', paid: false, categoryId: null }),
  ]);
  eq(s, { income: 5000, expense: 2000 + 1500 + 13000, balance: 5000 - 16500 }, 'agendado e parcela inteira contam');
});

test('limite do cartão: pagamento agendado não libera, pago libera', () => {
  const c = { id: 'c', limit: 100000 };
  const buy = tx({ amount: 50000, accountId: null, cardId: 'c' });
  const sched = tx({ type: 'invoice', amount: 50000, cardId: 'c', invoiceKey: '2026-03', paid: false, categoryId: null });
  eq(core.cardUsage(c, [buy, sched]).used, 50000);
  eq(core.cardUsage(c, [buy, { ...sched, amount: 20000, paid: true }]).available, 70000);
});

test('saldo previsto: fatura sai da conta de pagamento do cartão', () => {
  const accounts = [{ id: 'a', initialBalance: 100000 }, { id: 'b', initialBalance: 0 }];
  const buy = tx({ amount: 10000, date: '2026-02-10', accountId: null, cardId: 'c' });
  const byAcc = core.forecastByAccount(accounts, [buy], '2026-03', [{ ...card, payAccountId: 'b' }], '2026-03-01');
  eq([byAcc.get('a'), byAcc.get('b')], [100000, -10000]);
  const orphan = core.forecastByAccount(accounts, [buy], '2026-03', [{ ...card, payAccountId: 'sumiu' }], '2026-03-01');
  eq(orphan.get('a'), 90000, 'conta de pagamento excluída: sai da primeira conta');
});

test('planejamento: orçamento, alerta de 80%, estouro e gastos fora do plano', () => {
  const plan = { month: '2026-03', income: 500000, savingsPct: 20, limits: { cx: 100000, cy: 50000, cz: 0 } };
  eq(core.planTotals(plan), { income: 500000, budget: 400000, savings: 100000, limitsTotal: 150000, uncategorized: 250000, plannedBalance: 350000, plannedSavingsPct: 70 });
  eq(core.planBudgets(plan).map((b) => b.categoryId), ['cx', 'cy'], 'limite zero não conta');
  const cats = ['cx', 'cy', 'cw'].map((id) => ({ id, name: id, type: 'expense' }));
  const spent = [tx({ amount: 85000, categoryId: 'cx' }), tx({ amount: 60000, categoryId: 'cy' }), tx({ amount: 7000, categoryId: 'cw' })];
  const st = core.budgetStatus(spent, cats, core.planBudgets(plan));
  eq(st.map((s) => [s.category.id, s.level, s.remaining]), [['cy', 'over', -10000], ['cx', 'warn', 15000]]);
  eq(core.unplannedSpending(spent, cats, plan).map((r) => [r.categoryId, r.total]), [['cw', 7000]]);
});

test('planejamento pela data da compra ou do vencimento da fatura', () => {
  const buy = tx({ amount: 1000, date: '2026-02-10', accountId: null, cardId: 'c' }); // fatura de março, vence 12/03
  eq(core.planExpenses([buy], [card], '2026-02', 'purchase').length, 1);
  eq(core.planExpenses([buy], [card], '2026-02', 'invoice').length, 0);
  eq(core.planExpenses([buy], [card], '2026-03', 'invoice').length, 1);
});

test('objetivos: quanto guardar por mês, atrasado e concluído', () => {
  const g = core.goalProgress({ target: 120000, deposits: [{ amount: 20000 }], deadline: '2027-04-30' }, '2026-11-29');
  eq([g.saved, g.remaining, g.monthsLeft, g.perMonth, g.status], [20000, 100000, 6, 16667, 'active']);
  const late = core.goalProgress({ target: 120000, deposits: [], deadline: '2026-10-01' }, '2026-11-29');
  eq([late.status, late.monthsLeft, late.perMonth], ['late', 0, 120000]);
  eq(core.goalProgress({ target: 1000, deposits: [{ amount: 1000 }] }).status, 'done');
  eq(core.goalProgress({ target: 1000, deposits: [{ amount: 500 }, { amount: -200 }] }).saved, 300, 'retirada desconta');
});

test('renda média (sugestão do planejamento) ignora meses sem renda', () => {
  const txs = [tx({ type: 'income', amount: 300000, date: '2026-10-05' }), tx({ type: 'income', amount: 100000, date: '2026-08-05' })];
  eq(core.averageIncome(txs, '2026-11'), 200000);
  eq(core.averageIncome([], '2026-11'), 0);
});

test('correções ao abrir o app: conta que falta, situação e o que não tem conta', () => {
  const txs = [
    tx({ id: 'r1', accountId: null }),
    tx({ id: 'r2', accountId: 'sumiu' }),
    tx({ id: 'r3', accountId: null, cardId: 'c' }),
    tx({ id: 'r4', type: 'invoice', financed: true, accountId: null, cardId: 'c', invoiceKey: '2026-03', categoryId: null }),
    tx({ id: 'r5', accountId: 'b', paid: undefined }),
    tx({ id: 'r6', accountId: 'b' }),
  ];
  const fixed = core.repairTransactions(txs, [{ id: 'a' }, { id: 'b' }]);
  eq(fixed.map((t) => t.id), ['r1', 'r2', 'r5']);
  eq(txs.map((t) => t.accountId), ['a', 'a', null, null, 'b', 'b']);
  eq(txs[4].paid, true);
});

test('calendário: faturas que vencem no mês', () => {
  const late = { id: 'k1', closingDay: 25, dueDay: 5 }; // fecha em fevereiro, vence em março
  const txs = [tx({ amount: 1000, date: '2026-02-10', accountId: null, cardId: 'k1' }), tx({ amount: 2000, date: '2026-02-10', accountId: null, cardId: 'c' })];
  eq(core.invoicesDueIn([late, card], txs, '2026-03', '2026-03-01').map((i) => [i.card.id, i.due, i.total]), [['k1', '2026-03-05', 1000], ['c', '2026-03-12', 2000]]);
  eq(core.invoicesDueIn([late, card], txs, '2026-02', '2026-03-01').length, 0);
});

test('calendário: semanas de domingo a sábado', () => {
  const w = core.calendarWeeks('2026-03'); // 01/03/2026 é domingo
  eq([w.length, w[0][0], w[4][2], w[4][3]], [5, '2026-03-01', '2026-03-31', null]);
});

test('herói: experiência pelos hábitos', () => {
  const txs = [
    tx({ amount: 500, date: '2026-01-20', categoryId: 'cx' }),
    tx({ amount: 100, date: '2026-01-10', debtId: 'd', categoryId: 'cat-dividas' }),
    tx({ amount: 100, date: '2026-01-11', debtId: 'd', categoryId: 'cat-dividas' }),
  ];
  const plans = new Map([['2026-01', { month: '2026-01', income: 0, limits: { cx: 1000 }, cardMode: 'purchase' }]]);
  const goals = [{ id: 'g', target: 1000, deposits: [{ amount: 1000 }] }];
  const p = hero.heroProgress({ transactions: txs, plans, cards: [], debts: [], goals }, '2026-03', '2026-03-10');
  eq(p.sources.map((s) => s.xp), [0, 0, 20, 200, 150, 100], 'parcelas, objetivo, orçamento e contas em dia');
  eq([p.xp, p.level], [470, 3]);
});

test('contas em dia: venceu no sábado e foi paga na segunda', () => {
  const bill = (paidAt) => tx({ amount: 1000, date: '2026-03-14', createdAt: new Date('2026-03-01T10:00:00').getTime(), updatedAt: new Date(paidAt).getTime() });
  eq(hero.monthsAllOnTime([bill('2026-03-16T09:00:00')], '2026-05'), 1, 'segunda conta como em dia');
  eq(hero.monthsAllOnTime([bill('2026-03-17T09:00:00')], '2026-05'), 0, 'terça já é atraso');
});

test('chefões atacam no vencimento das parcelas', () => {
  const txs = [
    tx({ date: '2026-03-01', debtId: 'd' }), tx({ date: '2026-03-05', debtId: 'd' }), tx({ date: '2026-03-12', debtId: 'd' }),
    tx({ date: '2026-03-06', debtId: 'd', debtExtra: true }),
    tx({ type: 'invoice', financed: true, date: '2026-03-06', debtId: 'd', accountId: null, cardId: 'c', invoiceKey: '2026-02' }),
  ];
  eq(hero.bossAttacks([{ id: 'd' }], txs, '2026-03-01', '2026-03-10').map((t) => t.date), ['2026-03-05']);
});

test('relatórios: por dia, por mês e saldo ao fim do dia', () => {
  const txs = [tx({ amount: 1000, date: '2026-03-02' }), tx({ amount: 500, date: '2026-03-02' }), tx({ type: 'income', amount: 5000, date: '2026-03-05' })];
  const daily = core.dailySeries(txs, '2026-03');
  eq([daily.length, daily[1].total, daily[4].total], [31, 1500, 0]);
  eq(core.monthlySeries(txs, '2026-03', 3).map((m) => [m.label, m.income, m.expense]), [['jan', 0, 0], ['fev', 0, 0], ['mar', 5000, 1500]]);
  eq(core.balanceAtEndOfDay([{ id: 'a', initialBalance: 10000 }], txs, '2026-03-02'), 8500);
  eq(core.groupByDay(txs).map((g) => [g.date, g.total]), [['2026-03-05', 5000], ['2026-03-02', -1500]]);
});

test('tags: limpar, somar e filtrar', () => {
  eq(core.parseTags(' #Viagem, viagem ;  trabalho  extra ,, #'), ['Viagem', 'trabalho extra']);
  const txs = [tx({ amount: 1000, tags: ['Viagem', 'Praia'] }), tx({ amount: 500, tags: ['viagem'] }), tx({ type: 'income', tags: ['Viagem'] })];
  eq(core.totalsByTag(txs).map((r) => [r.tag, r.total, r.count]), [['Viagem', 1500, 2], ['Praia', 1000, 1]]);
  eq(core.allTags(txs).map((r) => [r.tag, r.count]), [['Viagem', 3], ['Praia', 1]]);
  ok(core.hasTag(txs[1], 'VIAGEM'), 'sem diferenciar maiúsculas');
});

test('extrato: categoria sugerida, acentos e tipo do arquivo', () => {
  const cats = [{ id: 'cat-mercado', type: 'expense' }, { id: 'cat-outros', type: 'expense' }];
  const have = [tx({ categoryId: 'cat-mercado', description: 'Padaria do Zé', date: '2026-11-01' })];
  eq(statement.guessCategory('PADARIA DO ZE 123', 'expense', have, cats), 'cat-mercado', 'mesma primeira palavra');
  eq(statement.guessCategory('XPTO LTDA', 'expense', have, cats), 'cat-outros', 'sem parecido: Outros');
  eq(statement.decodeText(new Uint8Array([0x44, 0x45, 0x53, 0x43, 0x52, 0x49, 0xC7, 0xC3, 0x4F]).buffer), 'DESCRIÇÃO', 'Windows-1252');
  eq(statement.decodeText(new TextEncoder().encode('﻿olá').buffer), 'olá', 'UTF-8 com BOM');
  const ofx = 'OFXHEADER:100\n<OFX><STMTTRN><DTPOSTED>20260305<TRNAMT>-50.00<MEMO>Padaria</STMTTRN></OFX>';
  eq(statement.parseStatement('extrato.txt', ofx).format, 'OFX', 'OFX reconhecido pelo conteúdo');
  eq(statement.parseStatement('extrato.csv', 'Data;Descrição;Valor\n01/03/2026;X;-1,00\n').format, 'CSV');
  let error = '';
  try { statement.parseStatement('vazio.csv', 'Data;Descrição;Valor\n'); } catch (e) { error = e.message; }
  ok(error, 'arquivo sem lançamentos avisa');
});

test('melhor cartão para comprar hoje', () => {
  const best = core.bestCardToday([{ ...card, id: 'k' }, { id: 'k2', closingDay: 28, dueDay: 8 }], '2026-11-29');
  eq([best.card.id, best.days, best.due], ['k2', 40, '2027-01-08']);
});

test('meu desempenho do mês', () => {
  const cats = [{ id: 'c1', name: 'Mercado', type: 'expense' }, { id: 'c2', name: 'Lazer', type: 'expense' }, { id: 'c3', name: 'Casa', type: 'expense' }];
  const txs = [
    tx({ type: 'income', amount: 10000, date: '2026-03-05', categoryId: 'sal' }),
    tx({ amount: 3000, date: '2026-03-06', categoryId: 'c1' }),
    tx({ amount: 1000, date: '2026-03-07', categoryId: 'c2' }),
    tx({ amount: 2000, date: '2026-03-08', categoryId: 'c3', seriesId: 's', seriesMode: 'monthly' }),
    tx({ amount: 2000, date: '2026-01-06', categoryId: 'c1' }),
    tx({ type: 'income', amount: 5000, date: '2026-02-05', categoryId: 'sal' }),
    tx({ amount: 3000, date: '2026-02-06', categoryId: 'c2' }),
  ];
  const p = core.monthPerformance(txs, cats, '2026-03');
  eq([p.income, p.expense, p.balance, p.savedPct], [10000, 6000, 4000, 40]);
  eq([p.prevBalance, p.balanceChange], [2000, 100], 'balanço dobrou em relação a fevereiro');
  eq([p.fixed, p.fixedPct], [2000, 20], 'fixo mensal pago conta como despesa fixa');
  eq([p.top.name, p.top.pctIncome, p.top.avg, p.top.vsAvg], ['Mercado', 30, 2000, 50]);
  eq(p.others.map((o) => [o.name, o.pct]), [['Casa', 33], ['Lazer', 17]]);
  eq(core.monthPerformance([], cats, '2026-03').savedPct, null, 'sem receita não há porcentagem');
});

// ---- Desempenho (análise da frente 6) -----------------------------------

test('junção: fotos iguais não contam como mudança', () => {
  const snap = { stores: { transactions: [tx({ id: 'a', updatedAt: 500 }), tx({ id: 'b', updatedAt: 600 })], goals: [{ id: 'g', deposits: [{ id: 'd', amount: 1, date: '2026-01-01' }], updatedAt: 700 }] }, deleted: [{ key: 'transactions:z', deletedAt: 900 }] };
  const copy = JSON.parse(JSON.stringify(snap));
  const r = mergeSnapshots(snap, copy, 1000);
  eq([r.localChanged, r.remoteChanged], [false, false]);
  const legacy = (amount) => ({ stores: { categories: [{ id: 'c', name: 'X', amount, updatedAt: 1 }] }, deleted: [] });
  eq(mergeSnapshots(legacy(1), legacy(2), 1000).localChanged, true, 'dado antigo sem hora: compara o conteúdo');
});

test('faturas guardadas durante a tela dão o mesmo resultado', () => {
  const c2 = { id: 'k2', closingDay: 25, dueDay: 5 };
  const txs = [tx({ amount: 1000, date: '2026-02-10', accountId: null, cardId: 'c' }), tx({ amount: 700, date: '2026-02-26', accountId: null, cardId: 'k2' })];
  const plain = [core.unpaidInvoices([card, c2], txs, '2026-12-31', '2026-03-01'), core.invoiceInfo(card, txs, '2026-07', '2026-03-01')];
  const cached = core.withCache(() => [core.unpaidInvoices([card, c2], txs, '2026-12-31', '2026-03-01'), core.invoiceInfo(card, txs, '2026-07', '2026-03-01')]);
  eq(cached[0].map((i) => [i.card.id, i.key, i.remaining]), plain[0].map((i) => [i.card.id, i.key, i.remaining]));
  eq([cached[1].total, cached[1].status], [plain[1].total, plain[1].status], 'mês vazio fora do cálculo guardado');
});

test('meses no orçamento contam compras de 2 meses antes (pela data da fatura)', () => {
  const c2 = { id: 'k2', closingDay: 25, dueDay: 5 };
  const buy = tx({ amount: 1000, date: '2026-01-26', accountId: null, cardId: 'k2', categoryId: 'cx' }); // fatura de fevereiro, vence 05/03
  const plan = (limit) => new Map([['2026-03', { month: '2026-03', income: 0, limits: { cx: limit }, cardMode: 'invoice' }]]);
  eq(hero.monthsWithinBudget([buy], plan(500), [c2], '2026-04'), 0, 'a compra de janeiro estoura março');
  eq(hero.monthsWithinBudget([buy], plan(2000), [c2], '2026-04'), 1);
});

// ---- Organização (análise da frente 8) ----------------------------------

test('XP: fatura paga em dia conta; atrasada vale pouco; consignado não conta', () => {
  const c = { id: 'c', closingDay: 5, dueDay: 12 }; // fatura de março vence 12/03/2026 (quinta)
  const buy = tx({ amount: 1000, date: '2026-02-10', accountId: null, cardId: 'c' });
  const pay = (date) => tx({ type: 'invoice', amount: 1000, date, cardId: 'c', invoiceKey: '2026-03', categoryId: null });
  const opts = { cards: [c], today: '2026-05-01' };
  eq(hero.monthsAllOnTime([buy, pay('2026-03-12')], '2026-05', opts), 1, 'paga no vencimento');
  eq(hero.monthsAllOnTime([buy, pay('2026-03-20')], '2026-05', opts), 0, 'paga depois do vencimento');
  eq(hero.monthsAllOnTime([buy], '2026-05', opts), 0, 'não paga');
  const late = hero.heroProgress({ transactions: [buy, pay('2026-03-20')], plans: new Map(), cards: [c], debts: [], goals: [] }, '2026-05', '2026-05-01');
  eq(late.sources[1].xp, 25, 'quitar a atrasada rende pouco');
  const payroll = { id: 'p', payroll: true };
  const inst = tx({ amount: 500, date: '2026-03-10', debtId: 'p', createdAt: new Date('2026-03-01T10:00:00').getTime(), updatedAt: new Date('2026-03-25T10:00:00').getTime() });
  eq(hero.monthsAllOnTime([inst], '2026-05', { debts: [payroll] }), 0, 'consignado pago sozinho não atrapalha nem ajuda');
  const p = hero.heroProgress({ transactions: [inst], plans: new Map(), cards: [], debts: [payroll], goals: [] }, '2026-05', '2026-05-01');
  eq(p.sources[2].count, 0, 'parcela de consignado não vale XP');
});

test('montar registros: pagamento de fatura e extrato importado', () => {
  const p = core.invoicePayment({ id: 'c', name: 'Roxo' }, '2026-03', { amount: 500, accountId: 'a', date: '2026-03-20', today: '2026-03-10' });
  eq([p.type, p.paid, p.cardId, p.invoiceKey, p.description], ['invoice', false, 'c', '2026-03', 'Fatura Roxo'], 'data futura fica agendado');
  eq(core.validateTransaction(p), []);
  const adv = core.invoicePayment({ id: 'c', name: 'Roxo' }, '2026-03', { amount: 300, accountId: 'a', date: '2026-03-05', advance: true, today: '2026-03-10' });
  eq([adv.paid, adv.advance, adv.description], [true, true, 'Adiantamento fatura Roxo']);
  eq(core.validateTransaction(adv), []);
  const card = { id: 'c', name: 'Roxo', closingDay: 1, dueDay: 10 };
  const buy = { id: 'b', type: 'expense', amount: 1000, cardId: 'c', date: '2026-02-20', invoiceKey: '2026-03', paid: true };
  const inv = core.invoiceInfo(card, [buy, adv], '2026-03', '2026-03-05');
  eq([inv.paid, inv.advanced, inv.remaining, inv.status], [300, 300, 700, 'closed'], 'adiantamento abate da fatura fechada');
  const refund = { ...buy, id: 'r', amount: 4161, refund: true, categoryId: 'cx' };
  eq(core.validateTransaction(refund), []);
  eq(core.validateTransaction({ ...refund, cardId: null, accountId: 'a' }), ['Reembolso só pode ser lançado num cartão.']);
  const withRefund = core.invoiceInfo(card, [buy, refund], '2026-03', '2026-03-05');
  eq([withRefund.total, withRefund.refunded, withRefund.remaining], [0, 4161, 0], 'reembolso maior que a fatura zera');
  const big = { ...buy, amount: 10000 };
  const net = core.invoiceInfo(card, [big, refund], '2026-03', '2026-03-05');
  eq([net.total, net.remaining], [5839, 5839], 'reembolso abate do total');
  eq(core.summarize([{ ...big, categoryId: 'cx' }, refund]).expense, 5839, 'reembolso diminui a despesa');
  eq(core.cardUsage(card, [big, refund]).used, 5839);
  const rows = [{ type: 'expense', value: 1250, description: 'PADARIA', date: '2026-03-01', categoryId: 'cx', amount: -1250, importId: '' }];
  const [acc] = core.statementRecords(rows, 'a');
  eq([acc.accountId, acc.cardId, acc.importId], ['a', null, 'imp:2026-03-01:-1250:padaria']);
  const [onCard] = core.statementRecords(rows, 'card:c');
  eq([onCard.accountId, onCard.cardId], [null, 'c']);
});

test('montar registros: pagar fatura com o limite de outro cartão', () => {
  const a = { id: 'a', name: 'Nubank', closingDay: 25, dueDay: 5, limit: 500000 };
  const b = { id: 'b', name: 'Mercado Pago', closingDay: 1, dueDay: 10, limit: 500000 };
  const buy = { id: 'x', type: 'expense', amount: 100000, cardId: 'a', categoryId: 'cm', date: '2026-11-10', paid: true };
  eq(core.cardPayErrors({ amount: 100000, charged: 90000, installments: 1 }), ['O total cobrado no outro cartão não pode ser menor que o valor pago da fatura.']);
  const { payment, purchases } = core.invoicePaidWithCard(a, '2026-11', b, { amount: 100000, charged: 112000, installments: 3, date: '2026-12-04', today: '2026-12-04' });
  eq([payment.accountId, payment.viaCardId, payment.paid, core.validateTransaction(payment)], [null, 'b', true, []]);
  eq(purchases.map((t) => [t.cardId, t.amount, t.principal, t.cardPayId === payment.cardPayId]),
    [['b', 37334, 33334, true], ['b', 37333, 33333, true], ['b', 37333, 33333, true]]);
  eq(purchases.map((t) => core.invoiceKeyFor(b, t.date)), ['2027-01', '2027-02', '2027-03'], 'uma parcela em cada fatura');
  const all = [buy, payment, ...purchases];
  eq(core.invoiceInfo(a, all, '2026-11', '2026-12-04').remaining, 0, 'fatura do Nubank quitada');
  eq(core.cardUsage(a, all).used, 0);
  eq(core.cardUsage(b, all).used, 112000, 'usa o limite do outro cartão');
  eq(core.summarize(all).expense, 112000, 'só os juros (12.000) são gasto novo');
  eq(core.forecastBalance([{ id: 'c', initialBalance: 0 }], all, '2026-12', [a, b], '2026-12-04'), 0, 'não sai dinheiro da conta agora');
});

test('montar registros: parcelar fatura, refazer parcelas e amortizar', () => {
  const inv = { remaining: 100000, card: { id: 'c', name: 'Roxo' }, key: '2026-03' };
  const base = { id: 'd', name: 'Parcelamento', kind: 'fatura', installments: 10, installmentValue: 13000, paidBefore: 0, firstDue: '2026-04-10', accountId: 'a' };
  const { debt, record } = core.financeInvoice(base, inv, '2026-03-20');
  eq([debt.financed, debt.financedInvoice, record.financed, record.accountId, record.debtId], [100000, { cardId: 'c', key: '2026-03' }, true, null, 'd']);
  const first = core.rebuildDebtInstallments(debt, [], '2026-03-20');
  eq([first.remove.length, first.add.length, first.add[0].date, first.add[0].principal], [0, 10, '2026-04-10', 10000]);
  first.add[0].paid = true;
  const again = core.rebuildDebtInstallments({ ...debt, installmentValue: 12000 }, first.add, '2026-03-20');
  eq([again.remove.length, again.add.length, again.add[0].seriesIndex, again.add[0].date, again.add[0].amount], [9, 9, 2, '2026-05-10', 12000], 'paga fica; pendentes refeitas');
  const pending = first.add.slice(1);
  const hit = core.amortize(debt, pending, { paid: 20000, count: 2, accountId: 'a', date: '2026-04-15' });
  eq([hit.removed.map((t) => t.seriesIndex), hit.damage, hit.extra.principal, hit.debt.amortizedCount], [[9, 10], 26000, 20000, 2]);
});

test('cópias semanais no Drive: quando fazer e quais apagar', () => {
  const day = 86400000;
  const now = Date.parse('2026-12-02T12:00:00Z');
  const copy = (id, daysAgo) => ({ id, createdTime: new Date(now - daysAgo * day).toISOString() });
  eq(copyPlan([], now).due, true, 'sem nenhuma cópia: faz a primeira');
  eq(copyPlan([copy('a', 3)], now).due, false, 'cópia de 3 dias: ainda não');
  eq(copyPlan([copy('a', 7)], now).due, true, 'cópia de 7 dias: faz outra');
  eq(copyPlan([copy('a', 3)], now, { force: true }).due, true, 'guardar agora');
  const five = [copy('e', 30), copy('a', 8), copy('c', 22), copy('b', 15), copy('d', 29)];
  eq(COPY_KEEP, 4);
  eq(copyPlan(five, now).remove.map((c) => c.id), ['d', 'e'], 'com a nova, ficam as 4 mais novas');
  eq(copyPlan(five.slice(1, 4), now).remove, [], 'com 3 e uma nova: não apaga nenhuma');
  const recent = [copy('a', 2), copy('b', 9), copy('c', 16), copy('d', 23), copy('e', 30)];
  eq(copyPlan(recent, now).remove.map((c) => c.id), ['e'], 'sem cópia nova: apaga só o que passou de 4');
  eq(copyPlan(recent, now).newestAt, now - 2 * day);
});

// ---- Comprovantes ---------------------------------------------------------

test('comprovante vai para a pasta do ano e do mês do lançamento', () => {
  eq(core.receiptFolders('2026-12-04'), ['Guardião · Comprovantes', '2026', '12 - Dezembro']);
  eq(core.receiptFolders('2027-03-31'), ['Guardião · Comprovantes', '2027', '03 - Março']);
});

test('nome do comprovante tem data, descrição e valor (sem caracteres proibidos)', () => {
  eq(core.receiptFileName(tx({ date: '2026-12-04', description: 'Padaria/Café: "pão"', amount: 2590 }), 'image/jpeg'),
    '2026-12-04 Padaria Café pão R$ 25,90.jpg');
  eq(core.receiptFileName(tx({ date: '2026-12-04', description: '', amount: 100000 }), 'application/pdf'),
    '2026-12-04 Comprovante R$ 1.000,00.pdf');
});

test('comprovante de lançamento que mudou de mês precisa mudar de pasta', () => {
  const list = [
    tx({ date: '2026-12-04', receipt: { fileId: 'a', month: '2026-12' } }),
    tx({ date: '2027-01-02', receipt: { fileId: 'b', month: '2026-12' } }),
    tx({ date: '2027-01-02', receipt: { pending: true } }),
  ];
  eq(core.receiptsToMove(list).map((x) => x.receipt.fileId), ['b']);
  eq(core.receiptLink({ fileId: 'b' }), 'https://drive.google.com/file/d/b/view');
});

// ---- Juros e multas ------------------------------------------------------

test('withLateFee guarda o total pago e a diferença como juros/multa', () => {
  const t = tx({ amount: 20000, paid: false, date: '2026-11-10' });
  const { record } = core.withLateFee(t, 20600);
  eq([record.amount, record.fee, record.paid], [20600, 600, true]);
  eq(t.amount, 20000, 'não altera o original');
  const again = core.withLateFee(record, 20800).record;
  eq([again.amount, again.fee], [20800, 800], 'refazer conta a partir do valor original');
  const plain = core.withLateFee(record, 20000).record;
  eq([plain.amount, 'fee' in plain], [20000, false], 'sem juros tira o fee');
  ok(core.withLateFee(t, 19000).error, 'pagar menos que a conta é erro');
  ok(core.withLateFee(t, NaN).error, 'valor inválido é erro');
});

test('withoutLateFee volta a conta ao valor original', () => {
  const back = core.withoutLateFee(tx({ amount: 20600, fee: 600 }));
  eq([back.amount, 'fee' in back], [20000, false]);
  const same = tx({ amount: 500 });
  eq(core.withoutLateFee(same), same, 'sem juros, nada muda');
});

test('validateTransaction confere juros/multa', () => {
  eq(core.validateTransaction(tx({ amount: 1000, fee: 200 })), []);
  ok(core.validateTransaction(tx({ amount: 1000, fee: 2000 })).length, 'fee maior que o valor');
  ok(core.validateTransaction(tx({ amount: 1000, fee: 0 })).length, 'fee zero');
  ok(core.validateTransaction(tx({ type: 'income', amount: 1000, fee: 100 })).length, 'receita não tem fee');
  ok(core.validateTransaction(tx({ cardId: 'k', accountId: null, refund: true, amount: 1000, fee: 100 })).length, 'reembolso não tem fee');
});

test('interestParts separa atraso, juros de parcelamento e de empréstimo', () => {
  const debts = new Map([['d1', { id: 'd1', installments: 10, installmentValue: 12000, borrowed: 100000 }]]);
  eq(core.interestParts(tx({ amount: 20600, fee: 600 })), { late: 600, contracted: 0, group: 'late' }, 'conta atrasada');
  eq(core.interestParts(tx({ cardId: 'k', accountId: null, amount: 3500, fee: 3500 })), { late: 3500, contracted: 0, group: 'card' }, 'encargos do cartão');
  eq(core.interestParts(tx({ amount: 37334, principal: 33334, cardPayId: 'p' })), { late: 0, contracted: 4000, group: 'cardPay' }, 'fatura paga com outro cartão');
  eq(core.interestParts(tx({ amount: 12000, debtId: 'd1' }), debts), { late: 0, contracted: 2000, group: 'debt' }, 'empréstimo: 1/6 da parcela é juros');
  eq(core.interestParts(tx({ amount: 12500, fee: 500, debtId: 'd1' }), debts), { late: 500, contracted: 2000, group: 'late' }, 'parcela atrasada: multa + juros');
  eq(core.interestParts(tx({ amount: 12000, debtId: 'd2' }), debts).contracted, 0, 'sem o valor emprestado não dá para saber');
  eq(core.interestParts(tx({ amount: 12000, debtId: 'd1', debtExtra: true }), debts).contracted, 0, 'amortização não é juros');
  // Só a taxa (2% ao mês, 12x de R$ 1.000): tabela Price, mais juros no começo.
  const rated = new Map([['d3', { id: 'd3', installments: 12, installmentValue: 100000, monthlyRate: 2 }]]);
  eq(core.interestParts(tx({ amount: 100000, debtId: 'd3', seriesIndex: 1 }), rated).contracted, 21151, 'parcela 1 pela taxa');
  eq(core.interestParts(tx({ amount: 100000, debtId: 'd3', seriesIndex: 12 }), rated).contracted, 1961, 'última parcela pela taxa');
  eq(core.interestParts(tx({ amount: 100500, debtId: 'd3', seriesIndex: 1, fee: 500 }), rated).contracted, 21151, 'a multa não entra na conta da taxa');
  eq(core.interestParts(tx({ amount: 1000 })).group, null, 'despesa comum');
});

test('interestReport soma só o que foi pago no mês e separa por origem', () => {
  const debts = [
    { id: 'd1', name: 'Empréstimo', installments: 10, installmentValue: 12000, borrowed: 100000 },
    { id: 'd2', name: 'Consignado', installments: 24, installmentValue: 50000 },
    { id: 'd4', name: 'Financiamento', installments: 2, installmentValue: 10000, monthlyRate: 1 },
  ];
  const txs = [
    tx({ id: 'luz', date: '2026-11-10', amount: 20600, fee: 600 }),
    tx({ id: 'enc', date: '2026-11-03', cardId: 'k', accountId: null, amount: 3500, fee: 3500 }),
    tx({ id: 'p1', date: '2026-11-15', amount: 12500, fee: 500, debtId: 'd1' }),
    tx({ id: 'p2', date: '2026-11-28', amount: 12000, debtId: 'd1', paid: false }),
    tx({ id: 'c1', date: '2026-11-05', amount: 50000, debtId: 'd2' }),
    tx({ id: 'cp', date: '2026-11-20', cardId: 'k2', accountId: null, amount: 37334, principal: 33334, cardPayId: 'p' }),
    tx({ id: 'f1', date: '2026-11-08', amount: 10000, debtId: 'd4', seriesIndex: 2, paid: false }),
    tx({ id: 'out', date: '2026-10-10', amount: 10500, fee: 500 }),
    tx({ id: 'normal', date: '2026-11-10', amount: 9999 }),
  ];
  const r = core.interestReport(txs, debts, '2026-11');
  eq([r.avoidable, r.contracted, r.total], [600 + 3500 + 500, 2000 + 4000, 10600]);
  eq(r.groups.late.items.map((i) => i.tx.id), ['p1', 'luz'], 'atrasos (mais recente primeiro)');
  eq(r.groups.card.total, 3500);
  eq(r.groups.cardPay.total, 4000);
  eq(r.groups.debt.items.map((i) => [i.tx.id, i.value]), [['p1', 2000]]);
  eq(r.upcoming, 2000 + 99, 'parcelas pendentes do mês (a do financiamento pela taxa)');
  eq(r.missingBorrowed.map((d) => d.id), ['d2'], 'só a dívida sem valor emprestado nem taxa');
  const hist = core.interestHistory(txs, debts, '2026-11', 2);
  eq(hist.map((h) => [h.key, h.total]), [['2026-10', 500], ['2026-11', 10600]]);
});

test('O Ralo: frase fixa por mês e dias de renda', () => {
  eq(core.drainPhrase('2026-11', 100), core.drainPhrase('2026-11', 5), 'mesmo mês, mesma frase');
  ok(core.drainPhrase('2026-11', 1) !== core.drainPhrase('2026-12', 1), 'muda de um mês para o outro');
  eq(core.drainPhrase('2026-11', 0), core.DRAIN_EMPTY, 'sem juros');
  eq(core.incomeDays(10000, 300000), 1, 'R$ 100 de uma renda de R$ 3.000 = 1 dia');
  eq(core.incomeDays(15000, 300000), 1.5);
  eq(core.incomeDays(10000, 0), null, 'sem renda');
  eq(core.incomeDays(0, 300000), null, 'sem juros');
});

test('debtFormError recusa valor emprestado inválido', () => {
  const v = { name: 'X', installmentValue: 1000, installments: 2, paidBefore: 0, firstDue: '2026-12-01', accountId: 'a' };
  eq(core.debtFormError({ ...v, borrowed: 0 }), null);
  eq(core.debtFormError({ ...v, borrowed: 150000 }), null);
  ok(core.debtFormError({ ...v, borrowed: NaN }), 'NaN');
  ok(core.debtFormError({ ...v, borrowed: -1 }), 'negativo');
});

// ---- Banco de dados (num banco de teste à parte) ------------------------

const backupFixture = async () => {
  await db.putMany('accounts', [{ id: 'a', name: 'Conta', initialBalance: 100 }]);
  await db.putMany('transactions', [tx({ id: 'b1' }), tx({ id: 'b2', type: 'income', amount: 5000 })]);
  await db.put('goals', { id: 'g', name: 'Meta', target: 1000, deposits: [{ id: 'd', amount: 10, date: '2026-01-01' }] });
  await db.setSetting('reminders', { days: 3 });
  await db.setSetting('syncEnabled', true);
};
const ids = async (store) => (await db.getAll(store)).map((r) => r.id).sort();

dbTest('backup: exportar e importar de volta sem perder nada', async () => {
  await db.useDatabase('teste-unidade');
  await db.deleteTestDatabase();
  await backupFixture();
  const data = await db.exportAll();
  ok(!data.settings.some((s) => /^(sync|local)/.test(s.key)), 'configurações do aparelho não vão no backup');
  await db.put('transactions', tx({ id: 'b3' }));
  await db.importAll(JSON.parse(JSON.stringify(data)));
  eq(await ids('transactions'), ['b1', 'b2'], 'o que não estava no backup sai');
  eq((await db.getAll('goals'))[0].deposits.length, 1);
  ok((await db.getAll('deleted')).some((d) => d.key === 'transactions:b3'), 'deixa marca de exclusão para o Drive');
  eq(await db.getSetting('syncEnabled'), true, 'sincronização deste aparelho continua');
});

dbTest('desfazer: volta os dados de antes da importação', async () => {
  await db.saveUndoCopy('importar um backup');
  await db.importAll({ app: 'financas', transactions: [] });
  eq(await ids('transactions'), []);
  await db.restoreUndoCopy();
  eq(await ids('transactions'), ['b1', 'b2']);
  eq(await db.getSetting('localUndoInfo'), null, 'a cópia é usada uma vez só');
});

dbTest('apagar tudo: marcas de exclusão e sincronização mantida', async () => {
  await db.wipeAll();
  eq(await ids('transactions'), []);
  ok((await db.getAll('deleted')).some((d) => d.key === 'transactions:b1'));
  eq(await db.getSetting('syncEnabled'), true);
  await db.deleteTestDatabase();
});

// ---- Resultado ----------------------------------------------------------

for (const { name, run } of queue) {
  try { await run(); results.push({ name, ok: true }); } catch (err) { results.push({ name, ok: false, err }); }
}
const failed = results.filter((r) => !r.ok);
globalThis.testResults = { total: results.length, failed: failed.map((r) => ({ name: r.name, error: String(r.err?.message || r.err) })) };
if (globalThis.document) {
  const summary = document.getElementById('summary');
  summary.textContent = failed.length ? `❌ ${failed.length} de ${results.length} testes falharam` : `✅ Todos os ${results.length} testes passaram`;
  summary.className = failed.length ? 'fail' : 'ok';
  document.getElementById('results').innerHTML = results.map((r) => `<li class="${r.ok ? 'ok' : 'fail'}">${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `<pre>${String(r.err?.message || r.err).replace(/</g, '&lt;')}</pre>`}</li>`).join('');
}
