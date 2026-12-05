// Arena: o herói e os chefões (dívidas).
import * as db from './db.js?v=86';
import * as core from './core.js?v=86';
import * as art from './bosses-art.js?v=86';
import * as hero from './hero.js?v=86';
import * as heroArt from './hero-art.js?v=86';
import { needsLateCheck, openLateFeeSheet, openTransactionForm, togglePaid } from './forms.js?v=86';
import { $, accountOptions, centsToInput, closeSheet, esc, focusSoon, openSheet, render, state, toast } from './ui.js?v=86';
import { txRow } from './rows.js?v=86';
import { applyReceipt, bindReceiptField, forgetReceipts, receiptFieldHtml } from './receipts.js?v=86';

// ---- Herói --------------------------------------------------------------

// Meses da reserva sempre arredondados para baixo (2,87 → 2,8: ainda não é ferro).
export const fmtMonths = (m) => (Math.floor(m * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const heroKey = () => state.profile?.hero || 'guerreiro';
export const heroName = () => state.profile?.name || heroArt.HEROES[heroKey()].name;

export function heroData() {
  const key = core.monthKey(core.todayISO());
  const life = hero.heroLife(state.transactions, state.plans, key);
  const prog = hero.heroProgress({
    transactions: state.transactions, plans: state.plans, cards: state.cards, debts: state.debts, goals: state.goals,
  }, key);
  return { life, prog };
}

export const shieldText = (sh) => (sh.goal
  ? `${sh.tierLabel || 'Sem escudo ainda'} · reserva cobre ${fmtMonths(sh.months)} mês(es) de gastos`
  : 'Sem escudo: marque um objetivo como reserva de emergência');

export function heroPicker(cls = '') {
  return `<div class="hero-grid ${cls}">${heroArt.HERO_KEYS.map((k) => `<button type="button" data-hero-pick="${k}" class="${state.profile?.hero === k ? 'on' : ''}">
    ${heroArt.heroSvg(k, 'full')}<strong>${heroArt.HEROES[k].name}</strong><small>${heroArt.HEROES[k].desc}</small></button>`).join('')}</div>`;
}

export function heroPanel() {
  if (!state.profile) {
    return `<section class="card hero-pick"><h3>⚔️ Escolha seu herói</h3>
      <p class="muted small" style="margin-top:-4px">Ele enfrenta os chefões das suas dívidas. A vida dele é o dinheiro livre do mês; o escudo é a sua reserva de emergência.</p>
      ${heroPicker()}</section>`;
  }
  const { life, prog } = heroData();
  return `<button class="hero-panel" data-action="hero" id="hero-panel">
    <span class="hero-fig">${heroArt.heroSvg(heroKey(), life.phase, prog.gear, { label: heroName() })}</span>
    <span class="hero-info">
      <span class="hero-title"><strong>${esc(heroName())}</strong><small class="lvl">Nv ${prog.level}</small></span>
      <small class="muted">${prog.title}</small>
      <span class="xp-bar" role="meter" aria-label="Experiência" aria-valuenow="${Math.round(prog.ratio * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.round(prog.ratio * 100)}%"></span></span>
      <small class="muted">⭐ ${prog.xp - prog.base} / ${prog.next - prog.base} XP para o nível ${prog.level + 1}</small>
      ${life.noIncome ? '<small class="hero-warn">❤️ Lance a renda do mês para ver a vida do herói</small>'
        : `${hpBar(life.ratio, 'hero-hp-bar', 'Vida do herói')}
          <small>❤️ ${core.formatMoney(life.hp)} livres de ${core.formatMoney(life.max)}</small>
          ${life.deficit ? `<small class="expense">😵 Caído · ${core.formatMoney(life.deficit)} no vermelho · toque para ver como levantar</small>` : ''}`}
      <small>🛡️ ${prog.shield.goal ? `${fmtMonths(prog.shield.months)} mês(es) de reserva` : 'sem escudo'}</small>
      <span class="gear-row" aria-label="Equipamentos">${prog.equipment.map((e) => `<i class="${e.got ? 'got' : ''}" title="${e.name}${e.got ? '' : ' (bloqueado)'}">${e.icon}</i>`).join('')}</span>
    </span>
  </button>`;
}

export async function saveProfile(changes) {
  const profile = { id: 'hero', createdAt: Date.now(), name: '', hero: 'guerreiro', ...state.profile, ...changes };
  await db.put('profile', profile);
  state.profile = profile;
}

export function openHeroSheet() {
  const { life, prog } = heroData();
  const p = state.profile;
  openSheet('Seu herói', `<div id="hero-sheet">
    <div class="boss-stage hero-stage" style="--lair-l:#e4ebfb;--lair-d:#1b2340">
      <span class="tier">Nível ${prog.level} · ${prog.title}</span>
      <div class="hero-big">${heroArt.heroSvg(p.hero, life.phase, prog.gear, { label: heroName() })}</div>
    </div>
    <div class="field" style="margin-top:12px"><label for="h-name">Nome do herói</label>
      <input id="h-name" type="text" maxlength="20" value="${esc(p.name)}" placeholder="${esc(heroArt.HEROES[p.hero].name)}"></div>
    <div class="field"><label>Personagem</label>${heroPicker('compact')}</div>

    <h3 class="sheet-h">❤️ Vida do mês</h3>
    ${life.noIncome ? '<p class="small muted">Sem renda lançada neste mês. Lance o salário (mesmo que pendente) ou defina a renda no planejamento.</p>'
      : `${hpBar(life.ratio, 'big-hp', 'Vida do herói')}
      <p class="small">Renda ${core.formatMoney(life.max)} − gastos e contas do mês ${core.formatMoney(life.spent)}${life.bleed ? ` − multas estimadas ${core.formatMoney(life.bleed)}` : ''} = <strong>${core.formatMoney(life.max - life.spent - life.bleed)}</strong> livres.</p>
      ${life.deficit ? `<p class="small hero-tip">😵 O herói caiu, mas não perdeu nada: nível, experiência e equipamentos continuam. O mês está ${core.formatMoney(life.deficit)} no vermelho.
        <br>Para ele levantar: lance as receitas que faltam, adie ou corte um gasto${life.bleed ? ', e pague as contas atrasadas para parar o sangramento' : ''}. No mês que vem ele volta com a vida cheia.</p>` : ''}
      <p class="muted small">Cada gasto tira vida; cada receita devolve. Conta atrasada faz sangrar (multa e juros estimados). No vencimento de cada parcela, o chefão ataca.</p>`}

    <h3 class="sheet-h">🛡️ Escudo</h3>
    <p class="small">${shieldText(prog.shield)}.</p>
    <p class="muted small">Madeira: 1 mês · Ferro: 3 meses · Ouro: 6 meses de gastos guardados.${prog.shield.avg ? ` Seu gasto médio: ${core.formatMoney(prog.shield.avg)}/mês.` : ''}</p>

    <h3 class="sheet-h">⭐ Experiência · ${prog.xp} XP</h3>
    <div class="xp-bar big"><span style="width:${Math.round(prog.ratio * 100)}%"></span></div>
    <p class="muted small">Faltam ${prog.next - prog.xp} XP para o nível ${prog.level + 1}.</p>
    ${prog.sources.map((s) => `<div class="limit-row"><label>${s.label} <small class="muted">(${s.count})</small></label><strong>+${s.xp} XP</strong></div>`).join('')}

    <h3 class="sheet-h">🎒 Equipamentos</h3>
    ${prog.equipment.map((e) => `<div class="gear-item ${e.got ? 'got' : ''}"><span class="gear-ico">${e.icon}</span>
      <span><strong>${e.name}</strong><small>${e.got ? '✓ Conquistado' : `${e.how} · ${e.progress}`}</small></span></div>`).join('')}

    <h3 class="sheet-h">📜 Itens</h3>
    <div class="gear-item got"><span class="gear-ico">📜</span><span><strong>Pergaminho de estratégia</strong>
      <small>Na ficha de qualquer chefão: simula quanto antes ele cai se você pagar um valor a mais por mês.</small></span></div>
    <p class="muted small">Itens e equipamentos são do jogo: nunca mexem no seu dinheiro.</p>

    <button class="btn" type="button" id="h-save">Salvar</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
  </div>`);
  let chosen = p.hero;
  $('#hero-sheet').addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-hero-pick]');
    if (pick) {
      chosen = pick.dataset.heroPick;
      $('#hero-sheet').querySelectorAll('[data-hero-pick]').forEach((b) => b.classList.toggle('on', b === pick));
      $('#hero-sheet .hero-big').innerHTML = heroArt.heroSvg(chosen, life.phase, prog.gear);
      $('#h-name').placeholder = heroArt.HEROES[chosen].name;
      return;
    }
    if (e.target.id === 'h-save') {
      await saveProfile({ hero: chosen, name: $('#h-name').value.trim() });
      closeSheet(); render(); toast('Herói salvo');
    }
  });
}
// No vencimento das parcelas, os chefões atacam o herói (aviso uma vez por dia).
export const ATTACK_KEY = 'financas-last-attack';
export function checkBossAttacks() {
  if (!state.profile || !state.debts.length) return;
  const today = core.todayISO();
  const last = localStorage.getItem(ATTACK_KEY);
  localStorage.setItem(ATTACK_KEY, today);
  if (!last || last >= today) return;
  const attacks = hero.bossAttacks(state.debts, state.transactions, last, today);
  if (!attacks.length) return;
  const total = attacks.reduce((s, t) => s + t.amount, 0);
  const names = [...new Set(attacks.map((t) => state.debts.find((d) => d.id === t.debtId)?.name).filter(Boolean))];
  setTimeout(() => {
    $('#hero-panel')?.classList.add('hurt');
    toast(`💥 ${names.length === 1 ? names[0] : `${names.length} chefões`} atacou: − ${core.formatMoney(total)} da vida do herói`);
  }, 300);
}

// ---- Chefões (dívidas) --------------------------------------------------

export const debtStatuses = () => state.debts.map((d) => core.debtStatus(d, state.transactions));
export const bossModel = (debt, s) => debt.model || art.defaultBossModel(debt.kind, s?.maxHp);
// Último golpe, para a barra mostrar o "dano fantasma" nos segmentos perdidos.
export let lastHit = null;
// Cores do "covil" do chefão (claro / escuro).
export function lairStyle(model) {
  const [l, d] = (art.BOSS_MODELS[model] || art.BOSS_MODELS.goblin).lair;
  return `--lair-l:${l};--lair-d:${d}`;
}
// Porcentagem de vida que ainda resta (nunca mostra 0% se ainda há vida).
export const pctLabel = (ratio) => {
  const p = Math.max(0, Math.min(100, ratio * 100));
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};
export const hpLevel = (ratio) => (ratio > 0.66 ? 'high' : ratio > 0.33 ? 'mid' : 'low');
// Barra de vida: colorida = vida que resta; cinza = vida que o chefão já perdeu.
export function hpBar(ratio, extraClass = '', label = 'Vida do chefão') {
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return `<div class="hp-row ${extraClass}">
    <div class="hp ${hpLevel(ratio)}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${label}: ${pctLabel(ratio)}">
      <span style="width:${pct}%"></span></div>
    <b class="hp-pct">${pctLabel(ratio)}</b></div>`;
}
// Barra de vida em segmentos: um por parcela (vermelhos = atrasadas).
export function segBar(s) {
  const total = s.debt.installments;
  if (total > 60) return hpBar(s.ratio, 'big-hp');
  const filled = s.remainingCount;
  const ghost = lastHit?.debtId === s.debt.id ? lastHit.count : 0;
  const late = s.overdue.length;
  const level = hpLevel(s.ratio);
  let cells = '';
  for (let i = 0; i < total; i++) {
    const cls = i < filled ? (i < late ? 'on late' : 'on') : i < filled + ghost ? 'lost ghost' : 'lost';
    cells += `<i class="${cls}"></i>`;
  }
  return `<div class="seg-hp ${level}" role="meter" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${filled}"
    aria-label="Vida: faltam ${filled} de ${total} parcelas">${cells}</div>`;
}

export function bossCard(s) {
  const d = s.debt;
  const model = bossModel(d, s);
  const next = s.nextDue;
  return `<button class="boss-card" data-boss="${esc(d.id)}">
    <span class="boss-thumb" style="${lairStyle(model)}">${art.bossSvg(model, s.phase.key)}</span>
    <span class="info">
      <span class="boss-name"><strong>${esc(d.name)}</strong><small class="tier tier-${s.tier.key}">${s.tier.label}</small></span>
      ${hpBar(s.ratio)}
      <span class="small muted">❤️ ${core.formatMoney(s.hp)} · faltam ${s.remainingCount}</span>
      ${s.overdue.length ? `<span class="small expense">🩸 ${s.overdue.length} atrasada(s): ele está se curando</span>`
        : next ? `<span class="small muted">Próxima parcela: ${core.formatDate(next.date).slice(0, 5)}</span>` : ''}
    </span>
  </button>`;
}

export function cardBossCard(b) {
  return `<button class="boss-card rotativo" data-card="${esc(b.card.id)}" data-invoice="${esc(b.key)}">
    <span class="boss-thumb" style="${lairStyle('dragao')}">${art.bossSvg('dragao', b.phase.key)}</span>
    <span class="info">
      <span class="boss-name"><strong>${esc(b.name)}</strong><small class="tier tier-rotativo">Rotativo</small></span>
      ${hpBar(b.ratio)}
      <span class="small muted">❤️ ${core.formatMoney(b.hp)} · venceu ${core.formatDate(b.inv.due).slice(0, 5)}</span>
      <span class="small expense">Juros altíssimos: derrote primeiro!</span>
    </span>
  </button>`;
}

// Bloco "Arena" do Início: o herói e os chefões juntos, num quadro só.
export function arenaHomeCard() {
  const active = debtStatuses().filter((s) => !s.defeated);
  const cards = core.cardBosses(state.cards, state.transactions).active;
  const showHero = state.profile && (state.debts.length || state.cards.length);
  const hasBosses = active.length || cards.length;
  if (!showHero && !hasBosses) return '';
  const total = active.reduce((s, x) => s + x.hp, 0) + cards.reduce((s, b) => s + b.hp, 0);
  const count = active.length + cards.length;
  return `<section class="card arena-home"><div class="card-head"><h3>⚔️ Arena</h3>
    <button class="chip" data-action="bosses">Abrir Arena</button></div>
    ${showHero ? heroPanel() : ''}
    ${hasBosses ? `<div class="arena-sub"><span>👹 Chefões (${count})</span><strong class="expense">${core.formatMoney(total)}</strong></div>
      <div class="boss-list">${cards.map(cardBossCard).join('')}${active.slice(0, 2).map(bossCard).join('')}</div>
      ${active.length > 2 ? `<p class="muted small" style="margin:6px 0 0">e mais ${active.length - 2} na Arena.</p>` : ''}`
    : '<p class="muted small" style="margin:0">Nenhum chefão ativo. 🎉</p>'}
  </section>`;
}

export function viewBosses() {
  const all = debtStatuses();
  const active = all.filter((s) => !s.defeated);
  const defeated = all.filter((s) => s.defeated);
  const cards = core.cardBosses(state.cards, state.transactions);
  const total = active.reduce((s, x) => s + x.hp, 0) + cards.active.reduce((s, b) => s + b.hp, 0);
  const maxTotal = active.reduce((s, x) => s + x.maxHp, 0) + cards.active.reduce((s, b) => s + b.maxHp, 0);
  const monthly = active.reduce((s, x) => s + x.debt.installmentValue, 0);
  const avalanche = core.attackOrder(active, 'avalanche');
  const snowball = core.attackOrder(active, 'snowball');
  const hasRates = active.some((s) => Number(s.debt.monthlyRate) > 0);
  const fallen = [
    ...defeated.map((s) => ({ model: bossModel(s.debt, s), name: s.debt.name, date: s.defeatedAt, value: s.maxHp })),
    ...cards.defeated.map((b) => ({ model: 'dragao', name: b.name, date: b.defeatedAt, value: b.maxHp })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const count = active.length + cards.active.length;

  return `${heroPanel()}
    <section class="hero boss-hero">
      <div class="label">Vida total dos chefões</div>
      <div class="big">${core.formatMoney(total)}</div>
      ${maxTotal ? hpBar(total / maxTotal, 'hero-hp') : ''}
      <div class="split">
        <div><small>Chefões na Arena</small><strong>${count}</strong></div>
        <div><small>Derrotados</small><strong>${fallen.length}</strong></div>
        <div><small>Parcelas/mês</small><strong>${core.formatMoney(monthly)}</strong></div>
      </div>
    </section>

    ${count ? `<div class="boss-list">${cards.active.map(cardBossCard).join('')}${active.map(bossCard).join('')}</div>`
      : `<section class="card arena-empty">
          <div class="arena-empty-art">${['slime', 'goblin', 'polvo'].map((m) => `<span class="boss-thumb" style="${lairStyle(m)}">${art.bossSvg(m, 'full')}</span>`).join('')}</div>
          <p><strong>A Arena está vazia.</strong><br><span class="muted small">Cadastre um empréstimo, consignado, financiamento ou acordo. Cada um vira um chefão, e cada parcela paga é um golpe.</span></p>
        </section>`}

    <button class="btn" data-action="new-debt">⚔️ Cadastrar dívida</button>

    ${active.length > 1 ? `<section class="card" style="margin-top:14px"><h3>🧭 Qual chefão atacar primeiro?</h3>
      <p class="small"><strong>Avalanche</strong> (economiza mais juros): ${hasRates ? avalanche.map((s) => esc(s.debt.name)).join(' → ') : '<span class="muted">informe os juros ao mês de cada dívida para ver esta ordem.</span>'}</p>
      <p class="small"><strong>Bola de neve</strong> (vitórias mais rápidas): ${snowball.map((s) => esc(s.debt.name)).join(' → ')}</p>
      <p class="muted small" style="margin:0">Pague as parcelas de todos em dia e use o dinheiro extra para golpes críticos no primeiro da lista.</p></section>` : ''}

    ${fallen.length ? `<h3 class="section-title" style="margin-top:22px">🏆 Salão dos derrotados</h3>
      <div class="trophies">${fallen.map((t) => `<div class="trophy">
        <span class="boss-thumb" style="${lairStyle(t.model)}">${art.bossSvg(t.model, 'dead')}</span>
        <strong>${esc(t.name)}</strong>
        <small>${t.date ? core.formatDate(t.date) : ''}<br>${core.formatMoney(t.value)}</small></div>`).join('')}</div>` : ''}`;
}

// HTML do formulário de dívida (novo chefão ou edição).
function debtFormHtml({ debt, existing, kindOpts, invOpts, linked }) {
  return `
    <form id="debt-form" novalidate>
      <div class="field"><label for="b-name">Nome</label>
        <input id="b-name" type="text" maxlength="40" placeholder="Ex.: Consignado Banco X, Financiamento do carro" value="${esc(debt.name)}"></div>
      <div class="field"><label for="b-kind">Tipo</label><select id="b-kind">${kindOpts}</select></div>
      <div class="field" id="b-invoice-field" ${debt.kind === 'fatura' ? '' : 'hidden'}>
        ${linked ? `<p class="small">💳 Parcela a fatura ${esc(core.monthShort(linked.key))}/${esc(linked.key.slice(2, 4))} de ${esc(state.cards.find((c) => c.id === linked.cardId)?.name || 'um cartão removido')} (${core.formatMoney(debt.financed || 0)}).</p>`
    : `<label for="b-invoice">Qual fatura foi parcelada?</label><select id="b-invoice">${invOpts}</select>
        <p class="muted small">A fatura escolhida fica quitada pelo parcelamento. As compras dela já contaram como gasto, então das parcelas só os juros contam como gasto novo.</p>`}</div>
      <div class="field"><label>Escolha o chefão</label>
        <div class="model-grid" id="b-models">${art.BOSS_MODEL_KEYS.map((k) => `<button type="button" data-model="${k}" aria-pressed="false" title="${esc(art.BOSS_MODELS[k].name)}">
          ${art.bossSvg(k, 'full')}<small>${esc(art.BOSS_MODELS[k].name.split(' ')[0])}</small></button>`).join('')}</div>
        <p class="muted small" id="b-model-name" style="margin:6px 0 0"></p></div>
      <div class="row2">
        <div class="field"><label for="b-value">Valor da parcela (R$)</label>
          <input id="b-value" inputmode="decimal" placeholder="0,00" value="${debt.installmentValue ? centsToInput(debt.installmentValue) : ''}"></div>
        <div class="field"><label for="b-count">Total de parcelas</label>
          <input id="b-count" type="number" min="1" max="600" inputmode="numeric" value="${debt.installments}"></div>
      </div>
      ${existing ? '' : `<div class="row2">
        <div class="field"><label for="b-paid">Já paguei (parcelas)</label>
          <input id="b-paid" type="number" min="0" max="599" inputmode="numeric" value="${debt.paidBefore}"></div>
        <div class="field"><label for="b-first">Vencimento da próxima</label>
          <input id="b-first" type="date" value="${esc(debt.firstDue)}"></div>
      </div>`}
      <div class="row2">
        <div class="field"><label for="b-account">Paga pela conta</label>
          <select id="b-account">${accountOptions(debt.accountId)}</select></div>
        <div class="field"><label for="b-rate">Juros ao mês (%) <span class="muted small">opcional</span></label>
          <input id="b-rate" inputmode="decimal" placeholder="Ex.: 1,8" value="${debt.monthlyRate ? String(debt.monthlyRate).replace('.', ',') : ''}"></div>
      </div>
      <div class="field" id="b-borrowed-field" ${debt.financed ? 'hidden' : ''}><label for="b-borrowed">Quanto você pegou emprestado (R$) <span class="muted small">opcional</span></label>
        <input id="b-borrowed" inputmode="decimal" placeholder="Ex.: 10.000,00" value="${debt.borrowed ? centsToInput(debt.borrowed) : ''}">
        <p class="muted small" id="b-borrowed-hint">O valor que caiu na sua conta. Com ele, o app separa quanto de cada parcela é juros (relatório "Juros e multas"). Sem ele, o cálculo usa os juros ao mês.</p></div>
      <div class="field"><label class="switch"><input type="checkbox" id="b-payroll" ${debt.payroll ? 'checked' : ''}>
        <span>Desconto em folha (a parcela é paga sozinha no vencimento)</span></label></div>
      <div class="plan-result" id="b-preview"></div>
      <div class="errors" id="b-errors"></div>
      <button class="btn" type="submit">${existing ? 'Salvar' : '⚔️ Começar a luta'}</button>
      ${existing ? '<button class="btn danger" type="button" id="b-delete">Excluir dívida</button>' : ''}
      <button class="btn secondary" type="button" data-close>Cancelar</button>
    </form>`;
}

// Salva a dívida (e refaz as parcelas pendentes) a partir do formulário.
async function saveDebtForm({ v, debt, existing, inst, model, inv }) {
  const { invoiceRef, ...fields } = v; // a escolha da fatura não é guardada na dívida
  let record = {
    ...debt, ...fields,
    id: existing?.id || `debt-${core.uid()}`,
    createdAt: existing?.createdAt || Date.now(),
    icon: core.DEBT_KINDS[v.kind].icon,
    model,
    amortizedCount: debt.amortizedCount || 0,
  };
  delete record.invoiceRef;
  // Parcelamento de fatura: o banco quita a fatura e a dívida passa a ser as parcelas.
  let financedTx = null;
  if (inv) ({ debt: record, record: financedTx } = core.financeInvoice(record, inv));
  const { remove: oldPending, add: fresh } = core.rebuildDebtInstallments(record, inst);
  if (oldPending.length) {
    await forgetReceipts(oldPending);
    await db.removeMany('transactions', oldPending.map((t) => t.id));
  }
  await db.put('debts', record);
  if (financedTx) fresh.push(financedTx);
  if (fresh.length) await db.putMany('transactions', fresh);
  state.transactions = state.transactions.filter((t) => !oldPending.includes(t)).concat(fresh);
  state.debts = state.debts.filter((d) => d.id !== record.id).concat(record);
  if (existing) { render(); openBossSheet(record.id); toast('Dívida atualizada'); return; }
  state.view = 'bosses';
  closeSheet(); render(); window.scrollTo(0, 0);
  const s = core.debtStatus(record, state.transactions);
  toast(`${s.tier.emoji} ${s.tier.label} apareceu: ${record.name}!`);
}

// Exclui a dívida, as parcelas pendentes e a quitação da fatura parcelada.
async function deleteDebt(existing, inst) {
  const pending = inst.filter((t) => !t.paid);
  // A quitação da fatura pelo parcelamento sai junto: a fatura volta a ficar em aberto.
  const financedTx = state.transactions.filter((t) => t.debtId === existing.id && t.financed);
  if (!confirm(`Excluir "${existing.name}"? As ${pending.length} parcela(s) pendente(s) também serão excluídas. As já pagas continuam nos lançamentos.${financedTx.length ? ' A fatura parcelada volta a ficar em aberto.' : ''}`)) return;
  const gone = [...pending, ...financedTx];
  await forgetReceipts(gone);
  await db.removeMany('transactions', gone.map((t) => t.id));
  await db.remove('debts', existing.id);
  state.transactions = state.transactions.filter((t) => !gone.includes(t));
  state.debts = state.debts.filter((d) => d.id !== existing.id);
  closeSheet(); render(); toast('Dívida excluída');
}

export function openDebtForm(existing, preset = {}) {
  const today = core.todayISO();
  const debt = existing ? { ...existing } : {
    name: '', kind: 'emprestimo', installmentValue: 0, installments: 12, paidBefore: 0,
    firstDue: today, accountId: state.accounts[0].id, monthlyRate: '', payroll: false,
    ...Object.fromEntries(Object.entries(preset).filter(([, v]) => v !== undefined && v !== '')),
  };
  const inst = existing ? core.debtInstallments(existing, state.transactions) : [];
  // Faturas fechadas com valor em aberto que podem ter virado parcelamento.
  const financeable = existing?.financedInvoice ? [] : state.cards.flatMap((c) => [...core.cardInvoices(c, state.transactions, today).values()]
    .filter((i) => i.remaining > 0 && ['closed', 'overdue'].includes(i.status)));
  const invOpts = ['<option value="">Nenhuma: não veio de uma fatura deste app</option>', ...financeable.map((i) => {
    const v = `${i.card.id}|${i.key}`;
    return `<option value="${esc(v)}" ${debt.invoiceRef === v ? 'selected' : ''}>${esc(i.card.name)} · ${core.monthShort(i.key)}/${i.key.slice(2, 4)} · falta ${core.formatMoney(i.remaining)}</option>`;
  })].join('');
  const linked = existing?.financedInvoice;
  const kindOpts = Object.entries(core.DEBT_KINDS).map(([k, v]) =>
    `<option value="${k}" ${debt.kind === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('');
  openSheet(existing ? 'Editar dívida' : 'Novo chefão', debtFormHtml({ debt, existing, kindOpts, invOpts, linked }));
  const form = $('#debt-form');
  if (!existing) focusSoon('#b-name');

  // Modelo do chefão: sugerido pelo tipo até a pessoa escolher um.
  let model = debt.model || null;
  const showModel = () => {
    const v = read();
    const max = (v.installments || 0) * (Number.isFinite(v.installmentValue) ? v.installmentValue : 0);
    const chosen = model || art.defaultBossModel(v.kind, max);
    form.querySelectorAll('[data-model]').forEach((b) => {
      b.classList.toggle('on', b.dataset.model === chosen);
      b.setAttribute('aria-pressed', String(b.dataset.model === chosen));
    });
    const m = art.BOSS_MODELS[chosen];
    $('#b-model-name').textContent = `${m.name}: ${m.desc.toLowerCase()}${model ? '' : ' (sugerido)'}`;
    return chosen;
  };
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-model]');
    if (!b) return;
    model = b.dataset.model;
    showModel();
  });

  const read = () => ({
    name: $('#b-name').value.trim(),
    kind: $('#b-kind').value,
    installmentValue: core.parseAmount($('#b-value').value),
    installments: parseInt($('#b-count').value, 10) || 0,
    paidBefore: existing ? debt.paidBefore || 0 : Math.max(0, parseInt($('#b-paid').value, 10) || 0),
    firstDue: existing ? debt.firstDue : $('#b-first').value,
    accountId: $('#b-account').value,
    monthlyRate: parseFloat(String($('#b-rate').value).replace(',', '.')) || '',
    payroll: $('#b-payroll').checked,
    borrowed: debt.financed || !$('#b-borrowed').value.trim() ? 0 : core.parseAmount($('#b-borrowed').value),
    invoiceRef: $('#b-kind').value === 'fatura' ? $('#b-invoice')?.value || '' : '',
  });
  const chosenInvoice = (ref) => {
    if (!ref) return null;
    const [cardId, key] = ref.split('|');
    return financeable.find((i) => i.card.id === cardId && i.key === key) || null;
  };

  const preview = () => {
    const v = read();
    const box = $('#b-preview');
    if (!Number.isFinite(v.installmentValue) || v.installmentValue <= 0 || v.installments <= 0) { box.innerHTML = ''; return; }
    const paidInApp = inst.filter((t) => t.paid).length;
    const left = Math.max(0, v.installments - v.paidBefore - (debt.amortizedCount || 0) - paidInApp);
    const max = v.installments * v.installmentValue;
    const tier = core.bossTier(max, v.kind);
    const first = existing ? (inst.find((t) => !t.paid)?.date || today) : v.firstDue;
    const end = left && first ? core.addMonthsISO(first, left - 1) : null;
    const inv = chosenInvoice(v.invoiceRef);
    const interest = inv ? max - inv.remaining : 0;
    box.innerHTML = `<small>${tier.emoji} ${tier.label} · vida</small><strong>${core.formatMoney(left * v.installmentValue)}</strong>
      <small>de ${core.formatMoney(max)} · faltam ${left} parcela(s)${end ? ` · derrota prevista em ${esc(core.monthLabel(core.monthKey(end)).toLowerCase())}` : ''}</small>
      ${inv ? `<small>${interest > 0 ? `Juros do parcelamento: ${core.formatMoney(interest)} (só isso conta como gasto novo)` : 'As parcelas somam menos que a fatura: confira o valor e o número de parcelas.'}</small>` : ''}
      ${!inv && v.borrowed > 0 ? `<small>${max > v.borrowed ? `Juros no total: ${core.formatMoney(max - v.borrowed)} (${Math.round(((max - v.borrowed) / v.borrowed) * 100)}% a mais do que pegou)` : 'As parcelas somam o mesmo ou menos do que pegou: sem juros.'}</small>` : ''}`;
  };
  preview();
  showModel();
  form.addEventListener('input', () => { preview(); showModel(); });
  form.addEventListener('change', (e) => {
    if (e.target.id === 'b-kind' && !existing && e.target.value === 'consignado') $('#b-payroll').checked = true;
    if (e.target.id === 'b-kind') $('#b-invoice-field').hidden = e.target.value !== 'fatura';
    // Fatura escolhida no parcelamento: os juros saem dela, não do valor emprestado.
    $('#b-borrowed-field').hidden = !!debt.financed || !!chosenInvoice(read().invoiceRef);
    preview(); showModel();
  });

  $('#b-delete')?.addEventListener('click', () => deleteDebt(existing, inst));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = read();
    const err = (m) => { $('#b-errors').textContent = m; $('#b-errors').scrollIntoView({ block: 'center' }); };
    const problem = core.debtFormError(v, { isNew: !existing });
    if (problem) return err(problem);
    try {
      await saveDebtForm({ v, debt, existing, inst, model: showModel(), inv: chosenInvoice(v.invoiceRef) });
    } catch (error) {
      console.error(error);
      err(`Não foi possível salvar: ${error.message || error}. Feche e abra o app de novo e tente outra vez.`);
      $('#b-errors').scrollIntoView({ block: 'center' });
    }
  });
}

export function openBossSheet(id) {
  const debt = state.debts.find((d) => d.id === id);
  if (!debt) return;
  const s = core.debtStatus(debt, state.transactions);
  const model = bossModel(debt, s);
  const next = s.nextDue;
  const upcoming = core.debtInstallments(debt, state.transactions).filter((t) => !t.paid).slice(0, 4);
  const phase = s.defeated ? 'dead' : s.phase.key;
  openSheet(debt.name, `<div id="boss-sheet" class="boss-sheet">
    <div class="boss-stage ${state.profile ? 'with-hero' : ''}" style="${lairStyle(model)}">
      ${state.profile ? `<div class="stage-hero" id="stage-hero">${heroArt.heroSvg(heroKey(), heroData().life.phase, heroData().prog.gear)}</div>` : ''}
      <span class="tier tier-${s.tier.key}">${s.tier.label} · ${esc(core.DEBT_KINDS[debt.kind]?.label || '')}</span>
      <div class="boss-fig ${s.defeated ? '' : `move-${art.BOSS_MODELS[model].motion}`}" id="boss-fig">${art.bossSvg(model, phase, { label: art.BOSS_MODELS[model].name })}</div>
      <p class="boss-taunt">“${esc(core.bossTaunt(debt.id, s.defeated ? core.bossPhase(0, 1) : s.phase))}”</p>
    </div>
    ${segBar(s)}
    <div class="row-between small hp-line"><span>❤️ <strong>${core.formatMoney(s.hp)}</strong> de ${core.formatMoney(s.maxHp)}</span><span>${Math.round(s.ratio * 100)}%</span></div>
    ${s.heal ? `<p class="small expense">🩸 O chefão está se curando: ${s.overdue.length} parcela(s) atrasada(s) somam cerca de ${core.formatMoney(s.heal)} de multa e juros.</p>` : ''}
    <div class="invoice-total" style="margin-top:12px">
      <div><small>Parcelas pagas</small><strong>${s.paidCount} de ${debt.installments}</strong></div>
      <div><small>Faltam</small><strong>${s.remainingCount}</strong></div>
      <div><small>Derrota prevista</small><strong>${s.payoffDate ? `${core.monthShort(core.monthKey(s.payoffDate))}/${s.payoffDate.slice(2, 4)}` : '—'}</strong></div>
    </div>
    ${s.defeated ? '<p class="income" style="text-align:center"><strong>🏆 Chefão derrotado!</strong></p>' : `
    <details class="scroll"><summary>📜 Pergaminho de estratégia: e se eu pagar a mais?</summary>
      <div class="field" style="margin:10px 0 6px"><label for="sc-extra">Valor a mais por mês (R$)</label>
        <input id="sc-extra" inputmode="decimal" placeholder="Ex.: 150,00"></div>
      <p class="small" id="sc-result">Digite um valor para ver quando o chefão cai.</p></details>`}
    ${debt.payroll && !s.defeated ? '<p class="small muted">Desconto em folha: cada parcela é um golpe automático no vencimento.</p>' : ''}
    ${upcoming.length ? `<h3 class="small muted" style="margin-top:16px">Próximas parcelas</h3>
      <div class="tx-list" style="box-shadow:none;border:1px solid var(--line)">${upcoming.map(txRow).join('')}</div>` : ''}
    <button class="btn secondary" type="button" id="boss-edit" style="margin-top:16px">Editar dívida</button>
    <button class="btn secondary" type="button" data-close>Fechar</button>
    ${s.defeated ? '' : `<div class="attack-bar">
      ${next && !debt.payroll ? `<button class="btn attack" type="button" id="boss-attack">⚔️ Atacar · parcela ${next.seriesIndex}/${next.seriesCount}<small>${core.formatMoney(next.amount)}</small></button>` : ''}
      <button class="btn crit" type="button" id="boss-crit">💥 Golpe crítico<small>amortizar</small></button>
    </div>`}
  </div>`);
  lastHit = null;

  $('#sc-extra')?.addEventListener('input', (e) => {
    const extra = core.parseAmount(e.target.value);
    const out = $('#sc-result');
    if (!Number.isFinite(extra) || extra <= 0) { out.textContent = 'Digite um valor para ver quando o chefão cai.'; return; }
    const sim = hero.simulateExtra(s.remainingCount, debt.installmentValue, extra, next?.date);
    if (!sim) return;
    out.innerHTML = sim.saved > 0
      ? `Pagando ${core.formatMoney(extra)} a mais por mês (amortizando as últimas parcelas), o chefão cai em <strong>${sim.months} ${sim.months === 1 ? 'mês' : 'meses'}</strong>${sim.payoff ? ` (${esc(core.monthLabel(core.monthKey(sim.payoff)).toLowerCase())})` : ''}: <strong class="income">${sim.saved} ${sim.saved === 1 ? 'mês' : 'meses'} antes</strong>. E ainda sobra o desconto de juros que o banco dá na amortização.`
      : `Com ${core.formatMoney(extra)} a mais por mês ainda não dá para quitar uma parcela inteira antes. Tente um valor maior (a parcela é ${core.formatMoney(debt.installmentValue)}).`;
  });

  $('#boss-sheet').addEventListener('click', async (e) => {
    if (e.target.closest('#boss-attack') && next) {
      if (needsLateCheck(next)) return openLateFeeSheet(next, { reopen: true });
      next.paid = true;
      await db.put('transactions', next);
      return afterHit(debt, s, next.amount, { reopen: true });
    }
    if (e.target.closest('#boss-crit')) return openCriticalHit(debt);
    if (e.target.id === 'boss-edit') return openDebtForm(debt);
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) { await togglePaid(toggle.dataset.toggle); if (!$('#sheet').hidden && $('#boss-sheet')) openBossSheet(id); return; }
    const edit = e.target.closest('[data-edit]');
    if (edit) openTransactionForm(state.transactions.find((t) => t.id === edit.dataset.edit));
  });
}
// Depois de um golpe: animação, dano e (se zerou) a vitória.
export function afterHit(debt, before, damage, { critical = false, reopen = false, hits = 1 } = {}) {
  const after = core.debtStatus(debt, state.transactions);
  render();
  if (after.defeated && !before?.defeated) return showVictory(debt, after);
  if (reopen || $('#boss-sheet')) {
    openBossSheet(debt.id);
    lastHit = { debtId: debt.id, count: hits };
    const bar = $('#boss-sheet .seg-hp');
    if (bar) bar.outerHTML = segBar(after);
    lastHit = null;
  }
  const heroFig = $('#stage-hero');
  if (heroFig) { heroFig.classList.remove('lunge'); void heroFig.offsetWidth; heroFig.classList.add('lunge'); }
  const fig = $('#boss-fig');
  if (fig) {
    fig.classList.remove('hit', 'crit');
    void fig.offsetWidth;
    fig.classList.add(critical ? 'crit' : 'hit');
    const dmg = document.createElement('span');
    dmg.className = `dmg ${critical ? 'crit' : ''}`;
    dmg.textContent = `− ${core.formatMoney(damage)}`;
    fig.appendChild(dmg);
    if (critical) fig.insertAdjacentHTML('beforeend', '<span class="sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>');
  }
  const phaseChanged = before && before.phase.key !== after.phase.key;
  toast(`${critical ? '💥 Golpe crítico!' : '⚔️ Golpe!'} − ${core.formatMoney(damage)}${phaseChanged ? ' · o chefão está enfraquecendo!' : ''}`);
}

export function confetti(n = 28) {
  const colors = ['#f2b84b', '#e0505f', '#4cc58d', '#6f8cff', '#a67ce0', '#3fb7a0'];
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: n }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = ((i * 53) % 90) / 100;
    const dur = 1.6 + ((i * 29) % 70) / 100;
    return `<i style="left:${left}%;background:${colors[i % colors.length]};animation-delay:${delay}s;animation-duration:${dur}s"></i>`;
  }).join('')}</div>`;
}

export function showVictory(debt, s) {
  const model = bossModel(debt, s);
  const started = core.debtInstallments(debt, state.transactions)[0]?.date || core.todayISO();
  const months = Math.max(1, Math.round(core.daysBetween(started, s.defeatedAt || core.todayISO()) / 30));
  openSheet('🏆 Vitória!', `<div class="victory">
    ${confetti()}
    <div class="boss-stage victory-stage" style="${lairStyle(model)}"><div class="boss-fig fallen">${art.bossSvg(model, 'dead')}</div></div>
    <h3>Você derrotou ${esc(debt.name)}!</h3>
    <p class="muted">${s.tier.label} vencido em ${months} ${months === 1 ? 'mês' : 'meses'} de luta no app.</p>
    <div class="invoice-total">
      <div><small>Vida total</small><strong>${core.formatMoney(s.maxHp)}</strong></div>
      <div><small>Parcelas</small><strong>${debt.installments}</strong></div>
      <div><small>Golpes críticos</small><strong>${core.formatMoney(s.extrasTotal)}</strong></div>
    </div>
    <p class="small">Agora esse dinheiro da parcela (${core.formatMoney(debt.installmentValue)}/mês) está livre. Que tal usar no próximo chefão ou guardar num objetivo?</p>
    <button class="btn" type="button" data-close>Ver o Salão dos derrotados</button></div>`);
  state.view = 'bosses';
  render();
}
// Golpe crítico: pagou a mais e o banco tirou as últimas parcelas.
export function openCriticalHit(debt) {
  const s = core.debtStatus(debt, state.transactions);
  const pending = core.debtInstallments(debt, state.transactions).filter((t) => !t.paid);
  openSheet(`💥 Golpe crítico · ${debt.name}`, `
    <form id="crit-form" novalidate>
      <p class="muted small" style="margin-top:-8px">Amortizar é pagar parcelas futuras antes da hora. O banco desconta os juros, então você paga menos do que elas valem: o dano é maior que o valor pago!</p>
      <div class="row2">
        <div class="field"><label for="c-amount">Valor que você pagou (R$)</label>
          <input id="c-amount" class="amount-input" inputmode="decimal" placeholder="0,00"></div>
        <div class="field"><label for="c-count">Parcelas quitadas</label>
          <input id="c-count" type="number" min="1" max="${pending.length}" inputmode="numeric" value="1"></div>
      </div>
      <p class="muted small" style="margin-top:-6px">Confira no comprovante do banco quantas parcelas foram quitadas. Saem as últimas da lista (o prazo diminui).</p>
      <div class="row2">
        <div class="field"><label for="c-account">Pago com a conta</label><select id="c-account">${accountOptions(debt.accountId)}</select></div>
        <div class="field"><label for="c-date">Data</label><input id="c-date" type="date" value="${core.todayISO()}"></div>
      </div>
      <div class="plan-result" id="c-preview"></div>
      ${receiptFieldHtml()}
      <div class="errors" id="c-errors"></div>
      <button class="btn" type="submit">💥 Desferir golpe</button>
      <button class="btn secondary" type="button" id="c-back">Voltar</button>
    </form>`);
  const preview = () => {
    const paid = core.parseAmount($('#c-amount').value);
    const n = Math.min(pending.length, Math.max(0, parseInt($('#c-count').value, 10) || 0));
    const removed = pending.slice(pending.length - n).reduce((t, x) => t + x.amount, 0);
    $('#c-preview').innerHTML = n ? `<small>Dano no chefão</small><strong class="expense">− ${core.formatMoney(removed)}</strong>
      <small>${Number.isFinite(paid) && paid > 0 && removed > paid ? `você economiza ${core.formatMoney(removed - paid)} de juros · ` : ''}derrota ${n} ${n === 1 ? 'mês' : 'meses'} antes</small>` : '';
  };
  $('#c-amount').addEventListener('input', () => {
    const paid = core.parseAmount($('#c-amount').value);
    if (Number.isFinite(paid) && paid > 0) $('#c-count').value = Math.max(1, Math.min(pending.length, Math.floor(paid / debt.installmentValue) || 1));
    preview();
  });
  $('#c-count').addEventListener('input', preview);
  $('#c-back').addEventListener('click', () => openBossSheet(debt.id));
  const receipt = bindReceiptField(null);
  $('#crit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const paid = core.parseAmount($('#c-amount').value);
    const n = parseInt($('#c-count').value, 10) || 0;
    if (!Number.isFinite(paid) || paid <= 0) { $('#c-errors').textContent = 'Informe quanto você pagou.'; return; }
    if (n < 1 || n > pending.length) { $('#c-errors').textContent = `Escolha entre 1 e ${pending.length} parcela(s).`; return; }
    const { removed: removedList, damage, extra, debt: updated } = core.amortize(debt, pending, {
      paid, count: n, accountId: $('#c-account').value, date: $('#c-date').value || core.todayISO(),
    });
    await forgetReceipts(removedList);
    await db.removeMany('transactions', removedList.map((t) => t.id));
    await applyReceipt(extra, receipt.choice);
    await db.put('transactions', extra);
    await db.put('debts', updated);
    state.transactions = state.transactions.filter((t) => !removedList.includes(t)).concat(extra);
    state.debts = state.debts.map((d) => (d.id === debt.id ? updated : d));
    afterHit(updated, s, damage, { critical: true, reopen: true, hits: n });
  });
}
