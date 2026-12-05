// Gráficos simples em SVG, sem bibliotecas externas (funcionam offline).
import { formatMoney, valuesAreHidden } from './core.js?v=88';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Rosca de despesas por categoria. rows: [{ name, color, total, icon }]
export function donut(rows, size = 132) {
  const total = rows.reduce((s, r) => s + r.total, 0);
  if (!total) return '';
  const r = size / 2 - 12;
  const c = 2 * Math.PI * r;
  // No máximo 5 fatias; o resto vira "Outras".
  // Cores por posição, sem verde (receita) nem vermelho (despesa).
  const PALETTE = ['#5b7cfa', '#a77bf3', '#f2a93b', '#3fb5d6', '#e879c9'];
  const top = rows.slice(0, 5).map((row, i) => ({ ...row, color: PALETTE[i] }));
  const rest = rows.slice(5).reduce((s, x) => s + x.total, 0);
  if (rest) top.push({ name: 'Outras', color: '#8a8f98', total: rest, icon: '…' });

  let offset = 0;
  const arcs = top.map((row) => {
    const len = (row.total / total) * c;
    const gap = top.length > 1 ? Math.min(2, len / 2) : 0;
    const arc = `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${row.color}"
      stroke-width="18" stroke-dasharray="${Math.max(len - gap, 0)} ${c}" stroke-dashoffset="${-offset}"
      transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(row.name)}: ${formatMoney(row.total)}</title></circle>`;
    offset += len;
    return arc;
  }).join('');

  const legend = top.map((row) => `
    <li><span class="dot" style="background:${row.color}"></span>
      <span class="name">${esc(row.icon || '')} ${esc(row.name)}</span>
      <span class="muted">${Math.round((row.total / total) * 100)}%</span></li>`).join('');

  return `<div class="donut-wrap">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Despesas por categoria">${arcs}</svg>
    <ul class="legend">${legend}</ul></div>`;
}

// Valor abreviado para eixos: 1.200 → "1,2 mil"
function shortMoney(cents) {
  if (valuesAreHidden()) return '•••';
  const v = cents / 100;
  if (v >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

// Linha com o total de cada dia do mês. points: [{ day, total }]
export function line(points, { width = 340, height = 170, color = 'var(--expense)', label = 'Total por dia' } = {}) {
  const padL = 40;
  const padB = 20;
  const padT = 8;
  const max = Math.max(1, ...points.map((p) => p.total));
  const w = width - padL - 6;
  const h = height - padB - padT;
  const x = (i) => padL + (points.length > 1 ? (i / (points.length - 1)) * w : w / 2);
  const y = (v) => padT + h - (v / max) * h;
  const grid = [0, 0.5, 1].map((f) => `
    <line x1="${padL}" x2="${width - 6}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--line)" stroke-dasharray="${f ? '3 3' : ''}"/>
    <text x="${padL - 6}" y="${y(max * f) + 4}" text-anchor="end">${shortMoney(max * f)}</text>`).join('');
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const dots = points.map((p, i) => (p.total ? `<circle cx="${x(i)}" cy="${y(p.total)}" r="3" fill="${color}">
    <title>Dia ${p.day}: ${formatMoney(p.total)}</title></circle>` : '')).join('');
  const ticks = points.filter((p) => p.day === 1 || p.day % 5 === 0)
    .map((p) => `<text x="${x(p.day - 1)}" y="${height - 4}" text-anchor="middle">${p.day}</text>`).join('');
  return `<svg width="100%" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">
    ${grid}<path d="${area}" fill="${color}" opacity=".12"/>
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>${dots}${ticks}</svg>`;
}

// Barras de receitas x despesas por mês. series: [{ label, income, expense }]
export function bars(series, { width = 320, height = 150 } = {}) {
  const max = Math.max(1, ...series.flatMap((s) => [s.income, s.expense]));
  const padBottom = 18;
  const h = height - padBottom;
  const slot = width / series.length;
  const bw = Math.min(14, slot / 3);
  const body = series.map((s, i) => {
    const x = i * slot + slot / 2;
    const hi = (s.income / max) * (h - 4);
    const he = (s.expense / max) * (h - 4);
    return `
      <rect x="${x - bw - 1}" y="${h - hi}" width="${bw}" height="${hi}" rx="3" fill="var(--income)">
        <title>${esc(s.label)} · receitas ${formatMoney(s.income)}</title></rect>
      <rect x="${x + 1}" y="${h - he}" width="${bw}" height="${he}" rx="3" fill="var(--expense)">
        <title>${esc(s.label)} · despesas ${formatMoney(s.expense)}</title></rect>
      <text x="${x}" y="${height - 4}" text-anchor="middle">${esc(s.label)}</text>`;
  }).join('');
  return `<svg width="100%" viewBox="0 0 ${width} ${height}" role="img" aria-label="Receitas e despesas por mês">
    <line x1="0" x2="${width}" y1="${h}" y2="${h}" stroke="var(--line)"/>${body}</svg>
    <div class="chart-key"><span class="k-income">Receitas</span><span class="k-expense">Despesas</span></div>`;
}
