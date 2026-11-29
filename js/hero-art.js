// Desenhos do herói: ilustrações em img/herois/ (recortadas de
// design/personagens.jpg por design/recortar.py). A fase da vida aparece
// por cima da imagem:
//   full = normal · hurt = curativo · weak = suor e tremendo · dead = caído (CSS)

const IMG = (key) => new URL(`../img/herois/${key}.webp`, import.meta.url).href;

// size: tamanho da imagem em pixels · face: onde fica o rosto (fração da imagem)
export const HEROES = {
  guerreiro: { name: 'Guerreiro', desc: 'Forte e direto ao ponto', size: [210, 320], face: [0.56, 0.17] },
  maga: { name: 'Maga', desc: 'Planeja tudo com antecedência', size: [258, 320], face: [0.42, 0.25] },
  arqueira: { name: 'Arqueira', desc: 'Mira certa nos gastos', size: [208, 320], face: [0.43, 0.2] },
  ladino: { name: 'Ladino', desc: 'Esperto, foge das armadilhas', size: [201, 320], face: [0.6, 0.16] },
};

export const HERO_KEYS = Object.keys(HEROES);

// Caixa onde a imagem é desenhada (no viewBox 0 0 120 120), apoiada no chão.
const BOX = { x: 6, y: 2, w: 108, h: 108 };

// Posição da imagem e do rosto, com a imagem centralizada e apoiada embaixo.
export function placeImage([iw, ih], box) {
  const s = Math.min(box.w / iw, box.h / ih);
  const w = iw * s;
  const h = ih * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + box.h - h, w, h };
}

const r1 = (n) => Math.round(n * 10) / 10;

// Curativo, suor e estrelas desenhados perto do rosto (fx, fy).
export function phaseMarks(phase, fx, fy, k = 1) {
  if (phase === 'hurt') {
    return `<g transform="rotate(-25 ${r1(fx + 6 * k)} ${r1(fy - 4 * k)})"><rect x="${r1(fx + 6 * k - 8 * k)}" y="${r1(fy - 4 * k - 3 * k)}" width="${r1(16 * k)}" height="${r1(6 * k)}" rx="${r1(3 * k)}" fill="#f4cf9e" stroke="#b98a4c" stroke-width="1"/>
      <path d="M${r1(fx + 4 * k)} ${r1(fy - 6 * k)} v${r1(4 * k)} M${r1(fx + 8 * k)} ${r1(fy - 6 * k)} v${r1(4 * k)}" stroke="#b98a4c" stroke-width=".8"/></g>`;
  }
  if (phase === 'weak') {
    const x = r1(fx - 11 * k);
    const y = r1(fy - 6 * k);
    return `<path class="hero-sweat boss-sweat" d="M${x} ${y} q${r1(-4 * k)} ${r1(7 * k)} 0 ${r1(10 * k)} q${r1(4 * k)} ${r1(-3 * k)} 0 ${r1(-10 * k)} Z" fill="#8fd0ff" stroke="#2f7fc4" stroke-width="1"/>`;
  }
  return '';
}

function star(x, y, r, fill) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.45 : r;
    pts.push(`${r1(x + Math.cos(a) * d)},${r1(y + Math.sin(a) * d)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#7a5200" stroke-width=".8" stroke-linejoin="round"/>`;
}

// SVG do herói. gear (espada, escudo...) aparece na fileira de equipamentos.
export function heroSvg(key, phase = 'full', gear = {}, { label = '', className = '' } = {}) {
  const k = HEROES[key] ? key : 'guerreiro';
  const h = HEROES[k];
  const p = placeImage(h.size, BOX);
  const fx = p.x + p.w * h.face[0];
  const fy = p.y + p.h * h.face[1];
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 120 120" class="hero-art hero-${k} phase-${phase} ${className}" ${aria}>
    <ellipse class="hero-shadow" cx="60" cy="109" rx="30" ry="4.6" fill="#000" opacity=".18"/>
    <g class="hero-body"><image href="${IMG(k)}" x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}"/>${phaseMarks(phase, fx, fy)}</g>
    ${phase === 'dead' ? `<g class="hero-dizzy">${star(14, 54, 3.6, '#f2b84b')}${star(38, 50, 3, '#f2b84b')}${star(26, 44, 2.4, '#fff3c4')}</g>` : ''}</svg>`;
}
