// Desenhos do herói: ilustrações em img/herois/ (recortadas de
// design/personagens.jpg por design/recortar.py). A fase da vida aparece
// por cima da imagem:
//   full = normal · hurt = curativo · weak = suor e tremendo
//   dead = sem vida: outra ilustração, o herói caído no chão
//   (img/herois/<herói>-caido.webp, de design/recortar_derrotados.py)

const IMG = (key) => new URL(`../img/herois/${key}.webp`, import.meta.url).href;

// size: tamanho da imagem em pixels · face: onde fica o rosto (fração da imagem)
// down: tamanho da imagem do herói caído
export const HEROES = {
  guerreiro: { name: 'Guerreiro', desc: 'Forte e direto ao ponto', size: [210, 320], face: [0.56, 0.17], down: [480, 277] },
  maga: { name: 'Maga', desc: 'Planeja tudo com antecedência', size: [258, 320], face: [0.42, 0.25], down: [480, 222] },
  arqueira: { name: 'Arqueira', desc: 'Mira certa nos gastos', size: [208, 320], face: [0.43, 0.2], down: [480, 256] },
  ladino: { name: 'Ladino', desc: 'Esperto, foge das armadilhas', size: [201, 320], face: [0.6, 0.16], down: [480, 274] },
};

export const HERO_KEYS = Object.keys(HEROES);

// Caixa onde a imagem é desenhada (no viewBox 0 0 120 120), apoiada no chão.
const BOX = { x: 6, y: 2, w: 108, h: 108 };
// Caído é mais largo que alto: usa a largura toda, com uma leve sobra.
const DOWN_BOX = { x: -6, y: 2, w: 132, h: 108 };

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

// SVG do herói. gear (espada, escudo...) aparece na fileira de equipamentos.
export function heroSvg(key, phase = 'full', gear = {}, { label = '', className = '' } = {}) {
  const k = HEROES[key] ? key : 'guerreiro';
  const h = HEROES[k];
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  if (phase === 'dead') {
    // Caído no chão: a ilustração já traz as estrelinhas de tontura.
    const d = placeImage(h.down, DOWN_BOX);
    return `<svg viewBox="0 0 120 120" class="hero-art hero-${k} phase-dead ${className}" ${aria}>
    <ellipse class="hero-shadow" cx="60" cy="108" rx="50" ry="5" fill="#000" opacity=".18"/>
    <g class="hero-body"><image href="${IMG(`${k}-caido`)}" x="${r1(d.x)}" y="${r1(d.y)}" width="${r1(d.w)}" height="${r1(d.h)}"/></g></svg>`;
  }
  const p = placeImage(h.size, BOX);
  const fx = p.x + p.w * h.face[0];
  const fy = p.y + p.h * h.face[1];
  return `<svg viewBox="0 0 120 120" class="hero-art hero-${k} phase-${phase} ${className}" ${aria}>
    <ellipse class="hero-shadow" cx="60" cy="109" rx="30" ry="4.6" fill="#000" opacity=".18"/>
    <g class="hero-body"><image href="${IMG(k)}" x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}"/>${phaseMarks(phase, fx, fy)}</g>
    </svg>`;
}
