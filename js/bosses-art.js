// Desenhos dos chefões: ilustrações em img/chefoes/ (recortadas de
// design/personagens.jpg por design/recortar.py). A fase da luta aparece
// por cima da imagem e no movimento (CSS):
//   full = normal · hurt = curativo · weak = suor e tremendo · dead = parado e cinza
import { placeImage, phaseMarks } from './hero-art.js?v=75';

const IMG = (key) => new URL(`../img/chefoes/${key}.webp`, import.meta.url).href;
const SHADOW = '<ellipse class="boss-shadow" cx="60" cy="108" rx="38" ry="5" fill="#000" opacity=".16"/>';

// size: tamanho da imagem em pixels · face: onde fica o rosto (fração da imagem)
export const BOSS_MODELS = {
  slime: { motion: 'hop', name: 'Slime da parcela', desc: 'Pequeno, mas gruda', lair: ['#d9f2cc', '#1f3d18'], size: [266, 294], face: [0.5, 0.55] },
  goblin: { motion: 'walk', name: 'Goblin dos juros', desc: 'Cobra juros sobre juros', lair: ['#e6efd8', '#22301a'], size: [256, 290], face: [0.45, 0.22] },
  polvo: { motion: 'fly', name: 'Polvo do consignado', desc: 'Agarra o salário', lair: ['#ece2fb', '#2a1d42'], size: [310, 297], face: [0.5, 0.3] },
  fantasma: { motion: 'float', name: 'Fantasma do cheque especial', desc: 'Aparece sem avisar', lair: ['#e3e8f4', '#1b2135'], size: [263, 265], face: [0.5, 0.3] },
  golem: { motion: 'stomp', name: 'Golem do financiamento', desc: 'Lento, enorme e pesado', lair: ['#ece9e2', '#262420'], size: [251, 295], face: [0.45, 0.55] },
  dragao: { motion: 'fly', name: 'Dragão do rotativo', desc: 'O mais caro de todos', lair: ['#fbe1dc', '#3a1418'], size: [288, 298], face: [0.5, 0.18] },
  caveira: { motion: 'float', name: 'Caveira da multa', desc: 'Nasce do atraso', lair: ['#f1ece0', '#2a251c'], size: [238, 265], face: [0.45, 0.52] },
  hidra: { motion: 'sway', name: 'Hidra dos boletos', desc: 'Corta uma conta, nascem duas', lair: ['#d8f1ea', '#12302a'], size: [286, 300], face: [0.48, 0.14] },
};

export const BOSS_MODEL_KEYS = Object.keys(BOSS_MODELS);

// Modelo sugerido pelo tipo e tamanho da dívida.
export function defaultBossModel(kind, maxHp = 0) {
  if (kind === 'consignado') return 'polvo';
  if (kind === 'financiamento') return 'golem';
  if (kind === 'fatura') return 'hidra';
  if (maxHp && maxHp <= 100000) return 'slime';
  if (kind === 'outro') return 'caveira';
  return 'goblin';
}

const BOX = { x: 4, y: 4, w: 112, h: 104 };
const r1 = (n) => Math.round(n * 10) / 10;
const DEAD_STARS = '<g class="boss-stars" fill="#f2b84b" stroke="#7a5200" stroke-width=".8"><path d="M30 20 l2 5 5 1 -4 3 1 5 -4-3 -4 3 1-5 -4-3 5-1z"/><path d="M88 14 l1.5 4 4 1 -3 2 1 4 -3.5-2 -3.5 2 1-4 -3-2 4-1z"/></g>';

// SVG de um chefão. phase: 'full' | 'hurt' | 'weak' | 'dead'.
export function bossSvg(model, phase = 'full', { label = '', className = '' } = {}) {
  const key = BOSS_MODELS[model] ? model : 'goblin';
  const m = BOSS_MODELS[key];
  const p = placeImage(m.size, BOX);
  const fx = p.x + p.w * m.face[0];
  const fy = p.y + p.h * m.face[1];
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 120 120" class="boss-art boss-${key} motion-${m.motion} phase-${phase} ${className}" ${aria}>${SHADOW}
    <g class="boss-body"><image href="${IMG(key)}" x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}"/>${phaseMarks(phase, fx, fy, 1.2)}${phase === 'dead' ? DEAD_STARS : ''}</g></svg>`;
}
