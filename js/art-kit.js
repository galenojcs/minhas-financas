// Ferramentas dos desenhos (herói e chefões): cores e degradês do SVG.
// Cada desenho ganha ids próprios para os degradês, porque vários SVGs
// ficam na mesma página e um id repetido pegaria o degradê do outro.

let seq = 0;
export const uid = (prefix) => `${prefix}${(++seq).toString(36)}`;

// Clareia (t > 0) ou escurece (t < 0) uma cor #rrggbb.
export function mix(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const k = t > 0 ? 255 : 0;
  const a = Math.abs(t);
  const ch = (v) => Math.round(v + (k - v) * a);
  const r = ch(n >> 16);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const stops = (list) => list.map(([o, c, op = 1]) => `<stop offset="${o}" stop-color="${c}"${op === 1 ? '' : ` stop-opacity="${op}"`}/>`).join('');

// Degradê em linha. Padrão: de cima para baixo.
export const lin = (id, list, [x1, y1, x2, y2] = [0, 0, 0, 1]) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;

// Degradê redondo. Padrão: luz vindo de cima, à esquerda.
export const rad = (id, list, [cx, cy, r] = [0.38, 0.32, 0.78]) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;

// Volume padrão de uma cor: brilho em cima, sombra embaixo.
export const shaded = (id, base, light = 0.28, dark = -0.3) => rad(id, [[0, mix(base, light)], [0.55, base], [1, mix(base, dark)]]);

// Ponto de uma curva quadrática (para enfileirar detalhes numa curva).
export const qpt = ([x0, y0], [cx, cy], [x1, y1], t) => [
  Math.round(((1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1) * 10) / 10,
  Math.round(((1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y1) * 10) / 10,
];
