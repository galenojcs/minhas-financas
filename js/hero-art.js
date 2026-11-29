// Desenhos do herói (SVG feito à mão). Os 4 personagens usam o mesmo
// "molde" de corpo, então os equipamentos (espada, escudo, elmo, botas,
// capa) servem em todos. Rosto muda com a vida:
//   full = confiante · hurt = cansado · weak = machucado · dead = desmaiado

export const HEROES = {
  guerreiro: {
    name: 'Guerreiro', desc: 'Forte e direto ao ponto',
    skin: '#f1c27d', skinShade: '#d9a45e', hair: '#6b3e1f', outfit: '#c8402f', outfitShade: '#9c2f22', trim: '#f2b84b',
    hairShape: '<path d="M36 40 Q34 18 60 16 Q86 18 84 40 Q78 28 70 30 L66 22 L60 30 L54 22 L50 30 Q42 28 36 40 Z"/>',
    headwear: '',
    weapon: '<g class="hero-weapon"><rect x="88" y="70" width="5" height="22" rx="2" fill="#7a4a2a"/><circle cx="90.5" cy="69" r="5" fill="#9aa3ad"/></g>',
  },
  maga: {
    name: 'Maga', desc: 'Planeja tudo com antecedência',
    skin: '#e0ac69', skinShade: '#c38e4c', hair: '#5b3a8c', outfit: '#6a4bc4', outfitShade: '#4d3496', trim: '#f2d36b',
    hairShape: '<path d="M34 44 Q32 18 60 18 Q88 18 86 44 L88 70 Q82 60 80 48 Q72 32 60 32 Q48 32 40 48 Q38 60 32 70 Z"/>',
    headwear: '<path class="hero-hat" d="M30 30 Q60 34 90 30 L80 26 Q70 -4 54 4 Q62 10 58 26 Z" fill="#4d3496"/><path d="M34 30 Q60 33 86 30" stroke="#f2d36b" stroke-width="3" fill="none"/>',
    weapon: '<g class="hero-weapon"><rect x="90" y="52" width="4" height="50" rx="2" fill="#7a4a2a"/><circle cx="92" cy="50" r="6" fill="#7fd3ff" stroke="#3a8fc4" stroke-width="2"/></g>',
  },
  arqueira: {
    name: 'Arqueira', desc: 'Mira certa nos gastos',
    skin: '#8d5524', skinShade: '#6e3f17', hair: '#1f1a17', outfit: '#3f8a4a', outfitShade: '#2c6636', trim: '#c9a227',
    hairShape: '<path d="M36 42 Q34 18 60 18 Q86 18 84 42 Q80 30 60 28 Q40 30 36 42 Z"/><path d="M82 34 Q98 44 90 62 Q88 50 80 44 Z"/>',
    headwear: '<path class="hero-hood" d="M32 46 Q30 14 60 12 Q90 14 88 46 Q84 26 60 24 Q36 26 32 46 Z" fill="#2c6636"/>',
    weapon: '<g class="hero-weapon"><path d="M90 60 Q104 80 90 100" stroke="#7a4a2a" stroke-width="3.5" fill="none"/><path d="M90 60 L90 100" stroke="#e8e2d0" stroke-width="1"/></g>',
  },
  ladino: {
    name: 'Ladino', desc: 'Esperto, foge das armadilhas',
    skin: '#c68642', skinShade: '#a86c2e', hair: '#2b2b33', outfit: '#3d4256', outfitShade: '#2b2f3f', trim: '#a8b0c4',
    hairShape: '<path d="M36 40 Q34 18 60 17 Q86 18 84 40 Q72 30 60 31 Q48 30 36 40 Z"/>',
    headwear: '<path class="hero-mask" d="M37 44 Q60 38 83 44 L83 50 Q60 44 37 50 Z" fill="#2b2f3f"/><path d="M83 46 L94 42 L92 50 Z" fill="#2b2f3f"/>',
    weapon: '<g class="hero-weapon"><path d="M88 84 L100 70" stroke="#c9ced9" stroke-width="3.5" stroke-linecap="round"/><path d="M86 86 L91 81" stroke="#7a4a2a" stroke-width="4" stroke-linecap="round"/></g>',
  },
};

export const HERO_KEYS = Object.keys(HEROES);

const SHIELD_COLORS = { madeira: ['#a0703a', '#7a5228'], ferro: ['#aab3bd', '#6f7782'], ouro: ['#f2c94c', '#b8891a'] };

function face(h, phase) {
  const ink = '#2a1a10';
  if (phase === 'dead') {
    return `<path d="M47 43 L55 49 M55 43 L47 49 M65 43 L73 49 M73 43 L65 49" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M54 58 Q60 54 66 58" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  }
  let eyes;
  let mouth;
  let brows = '';
  if (phase === 'full') {
    eyes = '<circle cx="51" cy="46" r="4.4" fill="#fff"/><circle cx="69" cy="46" r="4.4" fill="#fff"/><circle cx="52" cy="46.5" r="2.4" fill="#2a1a10"/><circle cx="70" cy="46.5" r="2.4" fill="#2a1a10"/>';
    mouth = `<path d="M52 55 Q60 62 68 55" stroke="${ink}" stroke-width="2.2" fill="#fff" stroke-linecap="round"/>`;
    brows = `<path d="M46 39 L55 38 M65 38 L74 39" stroke="${h.hair}" stroke-width="2.4" stroke-linecap="round"/>`;
  } else if (phase === 'hurt') {
    eyes = `<path d="M47 46 Q51 44 55 46" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M65 46 Q69 44 73 46" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    mouth = `<path d="M54 57 L66 57" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;
    brows = `<path d="M46 40 L55 41 M65 41 L74 40" stroke="${h.hair}" stroke-width="2.4" stroke-linecap="round"/>`;
  } else {
    eyes = '<circle cx="51" cy="46" r="4.4" fill="#fff"/><circle cx="69" cy="46" r="4.4" fill="#fff"/><circle cx="51" cy="47" r="1.6" fill="#2a1a10"/><circle cx="69" cy="47" r="1.6" fill="#2a1a10"/>';
    mouth = `<path d="M54 58 q1.5 -2 3 0 t3 0 t3 0 t3 0" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    brows = `<path d="M46 40 L55 37 M65 37 L74 40" stroke="${h.hair}" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  const extra = phase === 'weak'
    ? '<g transform="rotate(-20 74 34)"><rect x="66" y="31" width="16" height="6" rx="3" fill="#f4cf9e" stroke="#c99a5c"/></g><path class="hero-sweat" d="M38 40 q-4 7 0 10 q4 -3 0 -10 Z" fill="#8fd0ff" stroke="#4a9bd8"/>'
    : '<ellipse cx="45" cy="53" rx="3.5" ry="2" fill="#ff8a8a" opacity=".45"/><ellipse cx="75" cy="53" rx="3.5" ry="2" fill="#ff8a8a" opacity=".45"/>';
  return eyes + brows + mouth + extra;
}

// SVG do herói. gear: { sword, shield: 'madeira'|'ferro'|'ouro'|null, helmet, boots, cape }
export function heroSvg(key, phase = 'full', gear = {}, { label = '', className = '' } = {}) {
  const h = HEROES[key] || HEROES.guerreiro;
  const shield = gear.shield && SHIELD_COLORS[gear.shield];
  const cape = gear.cape ? '<path class="hero-cape" d="M42 66 Q36 92 32 106 L88 106 Q84 92 78 66 Z" fill="#b3263a"/>' : '';
  const boots = gear.boots ? '#5c3418' : h.outfitShade;
  const body = `
    ${cape}
    <rect x="48" y="94" width="10" height="13" rx="3" fill="${boots}"/><rect x="62" y="94" width="10" height="13" rx="3" fill="${boots}"/>
    ${gear.boots ? '<rect x="46" y="103" width="14" height="5" rx="2" fill="#3f230f"/><rect x="60" y="103" width="14" height="5" rx="2" fill="#3f230f"/>' : ''}
    <path d="M44 70 Q60 62 76 70 L78 96 L42 96 Z" fill="${h.outfit}"/>
    <rect x="42" y="84" width="36" height="5" fill="${h.outfitShade}"/><rect x="57" y="83" width="6" height="7" rx="1" fill="${h.trim}"/>
    <g class="hero-arm-l"><rect x="32" y="70" width="11" height="20" rx="5" fill="${h.outfit}" transform="rotate(10 38 72)"/><circle cx="35" cy="90" r="5" fill="${h.skin}"/></g>
    <g class="hero-arm-r"><rect x="77" y="70" width="11" height="20" rx="5" fill="${h.outfit}" transform="rotate(-10 82 72)"/><circle cx="86" cy="89" r="5" fill="${h.skin}"/>
      ${gear.sword
    ? '<g class="hero-weapon"><path d="M86 86 L104 54" stroke="#dfe5ee" stroke-width="5" stroke-linecap="round"/><path d="M86 86 L104 54" stroke="#9aa3ad" stroke-width="1.5"/><path d="M80 82 L92 90" stroke="#c9a227" stroke-width="4" stroke-linecap="round"/><path d="M84 88 L82 94" stroke="#7a4a2a" stroke-width="4" stroke-linecap="round"/></g>'
    : h.weapon}</g>
    <circle cx="60" cy="44" r="24" fill="${h.skin}"/>
    <ellipse cx="36.5" cy="47" rx="3" ry="5" fill="${h.skinShade}"/><ellipse cx="83.5" cy="47" rx="3" ry="5" fill="${h.skinShade}"/>
    <g fill="${h.hair}">${h.hairShape}</g>
    ${gear.helmet ? '' : h.headwear}
    ${face(h, phase)}
    ${gear.helmet ? '<path d="M34 40 Q34 14 60 14 Q86 14 86 40 L80 40 Q80 22 60 22 Q40 22 40 40 Z" fill="#9aa3ad" stroke="#6f7782" stroke-width="1.5"/><rect x="57" y="14" width="6" height="12" rx="2" fill="#c8402f"/>' : ''}
    ${shield ? `<g class="hero-shield"><path d="M22 78 L42 78 L42 92 Q32 104 22 92 Z" fill="${shield[0]}" stroke="${shield[1]}" stroke-width="2.5"/><path d="M32 80 L32 98" stroke="${shield[1]}" stroke-width="2"/></g>` : ''}`;
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 120 120" class="hero-art hero-${key} phase-${phase} ${className}" ${aria}>
    <ellipse class="hero-shadow" cx="60" cy="109" rx="26" ry="4" fill="#000" opacity=".14"/>
    <g class="hero-body">${body}</g>${phase === 'dead' ? '<g class="hero-dizzy" fill="none" stroke="#f2b84b" stroke-width="2"><path d="M50 12 q5 -6 10 0 q5 6 10 0"/></g>' : ''}</svg>`;
}
