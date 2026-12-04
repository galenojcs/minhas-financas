// Carregar os dados do aparelho para a memória (state), com as correções de
// versões antigas. Fica fora do app.js porque o app.js inicia o app ao ser
// importado: assim files.js e sync-ui.js podem recarregar os dados sem
// depender do ponto de entrada (e sem dependência circular).
import * as db from './db.js?v=83';
import * as core from './core.js?v=83';
import { GOOGLE_CLIENT_ID } from './config.js?v=83';
import { state } from './ui.js?v=83';

// touchDefaults: depois de "Apagar todos os dados", os padrões recriados
// precisam valer mais que as exclusões (senão a sincronização os apagaria).
export async function load({ touchDefaults = false } = {}) {
  const auto = { touch: touchDefaults };
  // Cores vão direto para o HTML: só aceita cores válidas (veja core.safeColor).
  const clean = (rows) => rows.map(core.withSafeColor);
  state.categories = clean(await db.getAll('categories'));
  if (!state.categories.length && !(await db.getSetting('seeded'))) {
    await db.putMany('categories', core.DEFAULT_CATEGORIES.map((c) => ({ ...c })), auto);
    await db.setSetting('seeded', true);
    state.categories = clean(await db.getAll('categories'));
  }

  state.accounts = clean(await db.getAll('accounts'));
  if (!state.accounts.length) {
    await db.put('accounts', { ...core.DEFAULT_ACCOUNT, createdAt: Date.now() }, auto);
    state.accounts = clean(await db.getAll('accounts'));
  }
  state.accounts.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  // Lançamentos de versões antigas (ou de backups antigos) não tinham conta
  // nem situação: vão para a primeira conta e contam como pagos.
  state.transactions = await db.getAll('transactions');
  const fixed = core.repairTransactions(state.transactions, state.accounts);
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

  state.cards = clean(await db.getAll('cards')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  state.goals = clean(await db.getAll('goals')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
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
  state.homeHidden = new Set(await db.getSetting('homeHidden', ['incomeCats', 'economy']));
  state.backupAt = await db.getSetting('backupAt', 0);
  state.undo = await db.getSetting('localUndoInfo', null);
  Object.assign(state.sync, {
    enabled: !!GOOGLE_CLIENT_ID && !!(await db.getSetting('syncEnabled')),
    email: await db.getSetting('syncEmail', ''),
    lastAt: await db.getSetting('syncLastAt', 0),
    fileId: await db.getSetting('syncFileId', null),
    copyAt: await db.getSetting('syncCopyAt', 0),
  });
}
