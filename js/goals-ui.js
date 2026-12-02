// Tela e formulários dos objetivos.
import * as db from './db.js?v=78';
import * as core from './core.js?v=78';
import { $, centsToInput, closeSheet, EMOJIS, emojiPicker, emptyState, esc, focusSoon, openSheet, render, state, toast } from './ui.js?v=78';

export function goalSubtitle(g, p) {
  if (p.status === 'done') return '🎉 Objetivo alcançado!';
  if (p.status === 'late') return `O prazo passou · faltam ${core.formatMoney(p.remaining)}`;
  if (g.deadline) return `Faltam ${core.formatMoney(p.remaining)} · guarde ${core.formatMoney(p.perMonth)} por mês (${p.monthsLeft} ${p.monthsLeft === 1 ? 'mês' : 'meses'})`;
  return `Faltam ${core.formatMoney(p.remaining)}`;
}

export function goalMini(g) {
  const p = core.goalProgress(g);
  const pct = Math.min(100, Math.round(p.ratio * 100));
  return `<button class="budget-row goal-mini" data-goal="${esc(g.id)}">
    <div class="top"><span>${esc(g.icon)} ${esc(g.name)}</span><strong>${pct}%</strong></div>
    <div class="bar"><span style="width:${pct}%;background:${g.color}"></span></div>
    <div class="bottom"><span>${core.formatMoney(p.saved)} de ${core.formatMoney(p.target)}</span>
      <span class="${p.status === 'late' ? 'expense' : ''}">${g.deadline ? `até ${core.formatDate(g.deadline)}` : 'sem prazo'}</span></div></button>`;
}

export function goalCard(g) {
  const p = core.goalProgress(g);
  const pct = Math.min(100, Math.round(p.ratio * 100));
  return `<button class="card credit" data-goal="${esc(g.id)}">
    <div class="credit-head">
      <span class="ico" style="background:${g.color}22">${esc(g.icon)}</span>
      <span class="info"><strong>${esc(g.name)}</strong>
        <span>${g.deadline ? `Até ${core.formatDate(g.deadline)}` : 'Sem prazo'}</span></span>
      <span class="amt ${p.status === 'done' ? 'income' : ''}">${pct}%</span>
    </div>
    <div class="bar"><span style="width:${pct}%;background:${g.color}"></span></div>
    <div class="bottom small muted"><span>${core.formatMoney(p.saved)} de ${core.formatMoney(p.target)}</span></div>
    <div class="small ${p.status === 'late' ? 'expense' : p.status === 'done' ? 'income' : 'muted'}" style="margin-top:4px">${goalSubtitle(g, p)}</div>
  </button>`;
}

export function viewGoals() {
  const all = state.goals.map((g) => ({ g, p: core.goalProgress(g) }));
  const saved = all.reduce((s, x) => s + x.p.saved, 0);
  const target = all.reduce((s, x) => s + x.p.target, 0);
  const active = all.filter((x) => x.p.status !== 'done');
  const done = all.filter((x) => x.p.status === 'done');
  return `
    <section class="hero">
      <div class="label">Total guardado nos objetivos</div>
      <div class="big">${core.formatMoney(saved)}</div>
      <div class="split">
        <div><small>Soma das metas</small><strong>${core.formatMoney(target)}</strong></div>
        <div><small>Em andamento</small><strong>${active.length}</strong></div>
      </div>
    </section>
    ${active.map((x) => goalCard(x.g)).join('') || (done.length ? '' : `<section class="card">${emptyState('🏆', 'Crie um objetivo, como "Viagem" ou "Reserva de emergência", e acompanhe quanto já guardou.')}</section>`)}
    <button class="btn" data-action="new-goal">Novo objetivo</button>
    ${done.length ? `<h3 class="section-title" style="margin-top:22px">Alcançados</h3>${done.map((x) => goalCard(x.g)).join('')}` : ''}
    <p class="muted small" style="margin:14px 4px">O que você guarda num objetivo não sai do saldo das contas do app. Se quiser ver esse dinheiro separado, crie uma conta "Reserva" e faça transferências para ela.</p>`;
}

export function openGoalForm(existing) {
  const goal = existing ? structuredClone(existing) : {
    name: '', icon: '🏆', target: 0, deadline: '', deposits: [],
    color: core.ACCOUNT_COLORS[(state.goals.length + 4) % core.ACCOUNT_COLORS.length],
  };
  openSheet(existing ? 'Editar objetivo' : 'Novo objetivo', `
    <form id="goal-form" novalidate>
      <div class="field" style="display:flex;gap:8px">
        <input id="g-icon" type="text" maxlength="4" value="${esc(goal.icon)}" style="width:64px;text-align:center" aria-label="Emoji">
        <input id="g-name" type="text" maxlength="40" placeholder="Ex.: Viagem, Reserva de emergência" value="${esc(goal.name)}" aria-label="Nome do objetivo"></div>
      ${emojiPicker('g-icon', EMOJIS.goal, goal.icon)}
      <div class="row2">
        <div class="field"><label for="g-target">Quanto quer juntar (R$)</label>
          <input id="g-target" inputmode="decimal" placeholder="0,00" value="${goal.target ? centsToInput(goal.target) : ''}"></div>
        <div class="field"><label for="g-deadline">Até quando <span class="muted small">(opcional)</span></label>
          <input id="g-deadline" type="date" value="${esc(goal.deadline)}"></div>
      </div>
      ${existing ? '' : `<div class="field"><label for="g-initial">Já tem guardado (R$) <span class="muted small">(opcional)</span></label>
        <input id="g-initial" inputmode="decimal" placeholder="0,00"></div>`}
      <p class="muted small" id="g-hint"></p>
      <div class="field"><label class="switch"><input type="checkbox" id="g-emergency" ${goal.emergency ? 'checked' : ''}>
        <span>🛡️ É a minha reserva de emergência (vira o escudo do herói)</span></label></div>
      <div class="field"><label>Cor</label><div class="colors">
        ${core.ACCOUNT_COLORS.map((c) => `<button type="button" data-color="${c}" class="${c === goal.color ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}
      </div></div>
      <div class="errors" id="g-errors"></div>
      <button class="btn" type="submit">Salvar</button>
      ${existing ? '<button class="btn danger" type="button" id="g-delete">Excluir objetivo</button>' : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`);
  const formEl = $('#goal-form');
  if (!existing) focusSoon('#g-name');

  // Mostra quanto precisa guardar por mês enquanto a pessoa digita.
  const hint = () => {
    const target = core.parseAmount($('#g-target').value);
    const initial = core.parseAmount($('#g-initial')?.value || '') || 0;
    const preview = { ...goal, target, deadline: $('#g-deadline').value, deposits: existing ? goal.deposits : [{ amount: initial }] };
    const p = core.goalProgress(preview);
    $('#g-hint').textContent = Number.isFinite(target) && target > 0 && preview.deadline && p.status === 'active'
      ? `Para chegar lá, guarde ${core.formatMoney(p.perMonth)} por mês durante ${p.monthsLeft} ${p.monthsLeft === 1 ? 'mês' : 'meses'}.` : '';
  };
  hint();
  formEl.addEventListener('input', hint);

  formEl.addEventListener('click', async (e) => {
    const color = e.target.closest('[data-color]');
    if (color) {
      goal.color = color.dataset.color;
      formEl.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b === color));
      return;
    }
    if (e.target.id === 'g-delete') {
      if (!confirm(`Excluir o objetivo "${existing.name}" e o histórico de valores guardados?`)) return;
      await db.remove('goals', existing.id);
      state.goals = state.goals.filter((g) => g.id !== existing.id);
      closeSheet(); render(); toast('Objetivo excluído');
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#g-name').value.trim();
    const target = core.parseAmount($('#g-target').value);
    if (!name) { $('#g-errors').textContent = 'Dê um nome para o objetivo.'; $('#g-name').focus(); return; }
    if (!Number.isFinite(target) || target <= 0) { $('#g-errors').textContent = 'Informe quanto quer juntar.'; return; }
    const record = {
      ...goal,
      id: existing?.id || `goal-${core.uid()}`,
      createdAt: existing?.createdAt || Date.now(),
      name, target,
      icon: $('#g-icon').value.trim() || '🏆',
      deadline: $('#g-deadline').value,
      emergency: $('#g-emergency').checked,
    };
    // Só um objetivo pode ser a reserva de emergência.
    if (record.emergency) {
      for (const other of state.goals.filter((g) => g.emergency && g.id !== record.id)) await saveGoal({ ...other, emergency: false });
    }
    if (!existing) {
      const initial = core.parseAmount($('#g-initial').value);
      if (Number.isFinite(initial) && initial > 0) record.deposits = [{ id: core.uid(), date: core.todayISO(), amount: initial }];
    }
    await saveGoal(record);
    if (existing) openGoalSheet(record.id); else closeSheet();
    render(); toast(existing ? 'Objetivo atualizado' : 'Objetivo criado');
  });
}

export async function saveGoal(goal) {
  await db.put('goals', goal);
  state.goals = state.goals.filter((g) => g.id !== goal.id).concat(goal)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
// Detalhe do objetivo: guardar ou retirar valores e ver o histórico.
export function openGoalSheet(id) {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) return;
  const p = core.goalProgress(goal);
  const pct = Math.min(100, Math.round(p.ratio * 100));
  const deposits = [...(goal.deposits || [])].sort((a, b) => b.date.localeCompare(a.date));
  let kind = 'in';
  openSheet(`${goal.icon} ${goal.name}`, `<div id="goal-sheet">
    <div class="invoice-total">
      <div><small>Guardado</small><strong class="income">${core.formatMoney(p.saved)}</strong></div>
      <div><small>Meta</small><strong>${core.formatMoney(p.target)}</strong></div>
      <div><small>Prazo</small><strong>${goal.deadline ? core.formatDate(goal.deadline) : '—'}</strong></div>
    </div>
    <div class="bar" style="margin:4px 0 6px"><span style="width:${pct}%;background:${goal.color}"></span></div>
    <p class="small ${p.status === 'late' ? 'expense' : 'muted'}">${pct}% · ${goalSubtitle(goal, p)}</p>
    <form id="dep-form" novalidate style="margin-top:14px">
      <div class="field"><div class="segmented">
        <button type="button" data-kind="in" class="on income-on">Guardar</button>
        <button type="button" data-kind="out">Retirar</button></div></div>
      <div class="row2">
        <div class="field"><label for="d-amount">Valor (R$)</label>
          <input id="d-amount" inputmode="decimal" placeholder="0,00" value="${p.perMonth ? centsToInput(p.perMonth) : ''}"></div>
        <div class="field"><label for="d-date">Data</label>
          <input id="d-date" type="date" value="${core.todayISO()}"></div>
      </div>
      <div class="errors" id="d-errors"></div>
      <button class="btn" type="submit" id="d-submit">Guardar valor</button>
    </form>
    <h3 class="small muted" style="margin-top:18px">Histórico (${deposits.length})</h3>
    ${deposits.length ? deposits.map((d) => `<div class="limit-row"><label>${core.formatDate(d.date)}</label>
      <strong class="${d.amount < 0 ? 'expense' : 'income'}">${d.amount < 0 ? '−' : '+'} ${core.formatMoney(Math.abs(d.amount))}</strong>
      <button class="chip" type="button" data-del-dep="${esc(d.id)}" aria-label="Remover este valor">Remover</button></div>`).join('')
      : '<p class="muted small">Nenhum valor guardado ainda.</p>'}
    <button class="btn secondary" type="button" id="g-edit" style="margin-top:18px">Editar objetivo</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
  </div>`);

  $('#goal-sheet').addEventListener('click', async (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) {
      kind = k.dataset.kind;
      document.querySelectorAll('[data-kind]').forEach((b) => {
        b.className = b.dataset.kind === kind ? `on ${kind === 'in' ? 'income' : 'expense'}-on` : '';
      });
      $('#d-submit').textContent = kind === 'in' ? 'Guardar valor' : 'Retirar valor';
      return;
    }
    const del = e.target.closest('[data-del-dep]');
    if (del) {
      if (!confirm('Remover este valor do histórico?')) return;
      // Guarda a remoção para a sincronização não trazer o depósito de volta.
      const gone = goal.deposits.find((d) => d.id === del.dataset.delDep);
      const removedDeposits = gone ? [...new Set([...(goal.removedDeposits || []), gone.id])] : goal.removedDeposits;
      await saveGoal({ ...goal, deposits: goal.deposits.filter((d) => d.id !== del.dataset.delDep), ...(removedDeposits ? { removedDeposits } : {}) });
      render(); openGoalSheet(id);
      return;
    }
    if (e.target.id === 'g-edit') openGoalForm(goal);
  });

  $('#dep-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = core.parseAmount($('#d-amount').value);
    const date = $('#d-date').value;
    if (!Number.isFinite(amount) || amount <= 0) { $('#d-errors').textContent = 'Informe um valor maior que zero.'; return; }
    if (!date) { $('#d-errors').textContent = 'Informe a data.'; return; }
    if (kind === 'out' && amount > p.saved) { $('#d-errors').textContent = `Só há ${core.formatMoney(p.saved)} guardado neste objetivo.`; return; }
    const deposit = { id: core.uid(), date, amount: kind === 'in' ? amount : -amount };
    const wasDone = p.status === 'done';
    const updated = { ...goal, deposits: [...(goal.deposits || []), deposit] };
    await saveGoal(updated);
    render(); openGoalSheet(id);
    toast(!wasDone && core.goalProgress(updated).status === 'done' ? '🎉 Objetivo alcançado!' : kind === 'in' ? 'Valor guardado' : 'Valor retirado');
  });
}
