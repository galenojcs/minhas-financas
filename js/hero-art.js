// Desenhos do herói (SVG feito à mão, com contorno, volume e brilho).
// Os 4 personagens usam o mesmo "molde" de corpo, então os equipamentos
// (espada, escudo, elmo, botas, capa) servem em todos. O rosto muda com a vida:
//   full = confiante · hurt = cansado · weak = machucado · dead = desmaiado
import { uid, mix, lin, rad, shaded } from './art-kit.js?v=17';

const OL = '#2b1c14'; // contorno
const S = `stroke="${OL}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
const S1 = `stroke="${OL}" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"`;

// Estrela de 5 pontas centrada em (x, y).
function star(x, y, r, fill, extra = '') {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.45 : r;
    pts.push(`${Math.round((x + Math.cos(a) * d) * 10) / 10},${Math.round((y + Math.sin(a) * d) * 10) / 10}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" ${extra}/>`;
}

// Brilho de 4 pontas (magia, ouro).
const sparkle = (x, y, r, fill = '#fff') => `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z" fill="${fill}"/>`;

export const HEROES = {
  guerreiro: {
    name: 'Guerreiro', desc: 'Forte e direto ao ponto',
    skin: '#f1c27d', hair: '#7a4520', outfit: '#c8402f', trim: '#f2b84b', eye: '#3d6fb6',
    hair_front: (u) => `<path d="M54 15 Q54 4 64 1 Q60 8 67 14 Z" fill="${u('hair')}" ${S}/>
      <path d="M35.5 46 Q32 22 50 15 Q60 10 72 14 Q88 20 84.5 46 Q82 34 77 30 L76 37 L70 28 L65 35 L60 26 L55 35 L49 28 L45 36 Q42 32 39.5 41 Z" fill="${u('hair')}" ${S}/>
      <path d="M46 19 Q56 13 67 15" stroke="#fff" stroke-opacity=".38" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
    chest: (u) => `<path d="M47 71.5 Q60 67 73 71.5 L74 84 Q60 86.5 46 84 Z" fill="${u('leather')}" ${S1}/>
      <path d="M49.5 74.5 Q60 71 70.5 74.5" stroke="#d9a875" stroke-width="1" stroke-dasharray="1.6 1.4" fill="none"/>
      <path d="M37.5 73 Q41 63.5 50 67.5 L47.5 76.5 Q41 78 37.5 73 Z" fill="${u('metal')}" ${S1}/>
      <path d="M82.5 73 Q79 63.5 70 67.5 L72.5 76.5 Q79 78 82.5 73 Z" fill="${u('metal')}" ${S1}/>
      <circle cx="43" cy="71" r=".9" fill="${OL}"/><circle cx="77" cy="71" r=".9" fill="${OL}"/>`,
    weapon: (u) => `<g transform="rotate(32 84.5 89)">
        <path d="M82.4 85 V57 L84.5 51 L86.6 57 V85 Z" fill="${u('wood')}" ${S1}/>
        <path d="M84.5 82 V58" stroke="#d6a56d" stroke-width=".9"/>
        <rect x="78.5" y="83.6" width="12" height="3.6" rx="1.5" fill="${u('wood')}" ${S1}/></g>`,
  },
  maga: {
    name: 'Maga', desc: 'Planeja tudo com antecedência',
    skin: '#e0ac69', hair: '#6b3fa8', outfit: '#6a4bc4', trim: '#f2d36b', eye: '#8a4fd8', robe: true,
    back: (u) => `<path d="M35 40 Q27 66 23 91 Q33 93 39 84 Q42 75 44 64 L76 64 Q78 75 81 84 Q87 93 97 91 Q93 66 85 40 Z" fill="${u('hair')}" ${S}/>
      <path d="M30 70 Q28 80 27 87 M90 70 Q92 80 93 87" stroke="#fff" stroke-opacity=".25" stroke-width="1.6" fill="none"/>`,
    hair_front: (u) => `<path d="M36.5 46 Q34 24 58 21 Q84 22 83.5 46 Q80 36 70 32 Q66 40 56 38 Q50 38 44 34 Q40 38 36.5 46 Z" fill="${u('hair')}" ${S}/>`,
    headwear: (u) => `<ellipse cx="60" cy="27.5" rx="32" ry="6.5" fill="${u('hat')}" ${S}/>
      <path d="M41 27 Q48 12 56 4 Q62 -3 75 0 Q66 4 66 10 Q70 18 79 27 Q60 31.5 41 27 Z" fill="${u('hat')}" ${S}/>
      <path d="M42.6 23 Q60 27.5 77.4 23 L78.8 27 Q60 31.5 41.2 27 Z" fill="${u('trim')}" ${S1}/>
      ${star(60, 15, 4.2, u('trim'), S1)}
      <path d="M49 21 Q53 11 59 6" stroke="#fff" stroke-opacity=".25" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
    chest: (u) => `<path d="M60 75 V107" stroke="${OL}" stroke-width="4.4"/><path d="M60 75 V107" stroke="#f2d36b" stroke-width="2.4"/>
      ${sparkle(48, 98, 2.6, '#f2d36b')}${sparkle(72, 94, 2, '#f2d36b')}${sparkle(51, 88, 1.5, '#fff6c9')}
      <path d="M50 67.5 Q60 74 70 67.5 L69 71 Q60 77 51 71 Z" fill="${u('trim')}" ${S1}/>
      <circle cx="60" cy="74.5" r="2.4" fill="#7fd3ff" ${S1}/>`,
    weapon: () => `<path d="M85.5 106 L88.5 55" stroke="${OL}" stroke-width="5" stroke-linecap="round"/>
      <path d="M85.5 106 L88.5 55" stroke="#8b5a2b" stroke-width="3" stroke-linecap="round"/>
      <path d="M88.5 55 Q83 50 86 44 Q91 39 96.5 43" stroke="${OL}" stroke-width="4.6" fill="none" stroke-linecap="round"/>
      <path d="M88.5 55 Q83 50 86 44 Q91 39 96.5 43" stroke="#8b5a2b" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <circle class="hero-orb-glow" cx="91" cy="48" r="11" fill="#8fe3ff" opacity=".28"/>
      <circle cx="91" cy="48" r="6" fill="url(#ORB)" ${S1}/>
      <circle cx="89" cy="46" r="1.8" fill="#fff" opacity=".9"/>
      ${sparkle(101, 40, 2.6, '#bff0ff')}${sparkle(80, 40, 1.8, '#bff0ff')}`,
  },
  arqueira: {
    name: 'Arqueira', desc: 'Mira certa nos gastos',
    skin: '#8d5524', hair: '#2a1d17', outfit: '#3f8a4a', trim: '#c9a227', eye: '#4f9a3f',
    back: (u) => `<g transform="rotate(22 80 66)">
        <rect x="75" y="50" width="10" height="26" rx="3" fill="${u('leather')}" ${S1}/>
        <path d="M76.5 51 l1.7 -7 1.7 7 Z M79.8 51 l1.7 -8 1.7 8 Z" fill="#e8e2d0" ${S1}/>
        <path d="M76.5 51 l1.7 -4 1.7 4 Z" fill="#d9483b"/></g>
      <path d="M30 58 Q26 18 60 12 Q94 18 90 58 Q88 67 82 71 L38 71 Q32 67 30 58 Z" fill="${u('hood')}" ${S}/>
      ${[[84, 56], [86.5, 62], [88.5, 68], [90, 74], [91, 80]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="3.8" ry="3.4" fill="${u('hair')}" ${S1}/>`).join('')}
      <path d="M89 84 l2 4 3 -3.4 Z" fill="#c9a227" ${S1}/>`,
    hair_front: (u) => `<path d="M38 44 Q40 28 60 27 Q80 28 82 44 Q76 36 66 37 Q60 33 52 37 Q44 36 38 44 Z" fill="${u('hair')}" ${S}/>`,
    headwear: (u) => `<path d="M32.5 51 Q30 17 60 14.5 Q90 17 87.5 51 Q86 32 76 26 Q60 19 44 26 Q34 32 32.5 51 Z" fill="${u('hood')}" ${S}/>
      <path d="M40 22 Q50 16 60 16" stroke="#fff" stroke-opacity=".25" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M79 23 Q90 9 99 12 Q93 19 83 27 Z" fill="#d9483b" ${S1}/><path d="M81 25 Q90 15 97 13" stroke="#ffd2c4" stroke-width=".9" fill="none"/>`,
    chest: (u) => `<path d="M44 72 L77 93" stroke="${OL}" stroke-width="6.4" stroke-linecap="round"/>
      <path d="M44 72 L77 93" stroke="#7a4e2c" stroke-width="4" stroke-linecap="round"/>
      <path d="M56 79.6 q2.8 -4 5.8 -.4 q-2.8 3.6 -5.8 .4 Z" fill="#8fd18a" ${S1}/>`,
    weapon: () => `<path d="M95 65 Q74 88 95 111" stroke="${OL}" stroke-width="5.2" fill="none" stroke-linecap="round"/>
      <path d="M95 65 Q74 88 95 111" stroke="#9a6a3a" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M95 65 L95 111" stroke="#efe7d2" stroke-width=".9"/>
      <circle cx="95" cy="65" r="1.6" fill="#c9a227" ${S1}/><circle cx="95" cy="111" r="1.6" fill="#c9a227" ${S1}/>`,
  },
  ladino: {
    name: 'Ladino', desc: 'Esperto, foge das armadilhas',
    skin: '#c68642', hair: '#2b2b38', outfit: '#3d4256', trim: '#a8b0c4', eye: '#c9a227',
    hair_front: (u) => `<path d="M35.5 44 Q33 20 58 16 Q86 16 84.5 44 Q80 32 72 30 L74 37 L66 29 L62 35 L56 28 L50 34 Q42 31 35.5 44 Z" fill="${u('hair')}" ${S}/>
      <path d="M44 22 Q52 17 62 17" stroke="#fff" stroke-opacity=".3" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    mask: () => `<path d="M84 45 L96 39 Q93 46 97 51 L84 51.5 Z" fill="#262a3d" ${S1}/>
      <path d="M35.5 44.5 Q60 37.5 84.5 44.5 L84 52.5 Q72 49.5 60 51.5 Q48 49.5 36 52.5 Z" fill="#262a3d" ${S1}/>`,
    chest: (u) => `<rect x="66" y="88" width="7" height="7" rx="1.6" fill="${u('leather')}" ${S1}/>
      <path d="M71 74 L77 87 L81 85 L74 72 Z" fill="#a8323f" ${S1}/>
      <path d="M45 68 Q60 76 75 68 L76 73 Q60 81 44 73 Z" fill="${u('scarf')}" ${S1}/>`,
    weapon: (u) => `<g transform="rotate(40 84.5 89)">
        <path d="M83 84 V68 L84.5 62 L86 68 V84 Z" fill="${u('metal')}" ${S1}/>
        <path d="M84.5 82 V67" stroke="#fff" stroke-opacity=".6" stroke-width=".7"/>
        <rect x="79.8" y="83.4" width="9.4" height="3" rx="1.2" fill="#7a4a2a" ${S1}/></g>`,
  },
};

export const HERO_KEYS = Object.keys(HEROES);

// Escudo: madeira (tábuas), ferro (rebites) e ouro (joia e brilho).
function shieldSvg(tier, u) {
  const shape = 'M21.5 77 H46.5 V90 Q46.5 101.5 34 107.5 Q21.5 101.5 21.5 90 Z';
  const base = `<path d="${shape}" fill="${u(`sh-${tier}`)}" stroke="${OL}" stroke-width="1.8" stroke-linejoin="round"/>`;
  if (tier === 'madeira') {
    return `${base}<path d="M29.8 77.5 V104 M38.2 77.5 V104" stroke="#5c3a20" stroke-width="1.1"/>
      <path d="M22 84 H46" stroke="#6f7782" stroke-width="2.6"/><circle cx="25" cy="84" r=".9" fill="${OL}"/><circle cx="43" cy="84" r=".9" fill="${OL}"/>`;
  }
  if (tier === 'ferro') {
    return `${base}<path d="M24.5 79.8 H43.5 V90 Q43.5 99.5 34 104.4 Q24.5 99.5 24.5 90 Z" fill="none" stroke="#5f6772" stroke-width="1.1"/>
      <circle cx="34" cy="89" r="4.2" fill="${u('metal')}" ${S1}/><circle cx="33" cy="88" r="1.2" fill="#fff" opacity=".8"/>
      ${[[25, 80], [43, 80], [25, 95], [43, 95]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="${OL}"/>`).join('')}`;
  }
  return `${base}<path d="M24.5 79.8 H43.5 V90 Q43.5 99.5 34 104.4 Q24.5 99.5 24.5 90 Z" fill="none" stroke="#a87a14" stroke-width="1.1"/>
    <path d="M34 82 L39 90 L34 98 L29 90 Z" fill="#e23b4e" ${S1}/><path d="M34 83.6 L36.6 89 L34 90" fill="#ff9aa6"/>
    ${sparkle(41, 81, 2.4)}${sparkle(27, 99, 1.6)}`;
}

function eyeOpen(x, y, u, { look = 0.6, iris = 1, shine = true } = {}) {
  return `<ellipse cx="${x}" cy="${y}" rx="4.4" ry="5.4" fill="#fff" stroke="${OL}" stroke-width="1.2"/>
    <ellipse cx="${x + look}" cy="${y + 0.6}" rx="${3.2 * iris}" ry="${4.1 * iris}" fill="${u('iris')}"/>
    <circle cx="${x + look}" cy="${y + 0.9}" r="${1.8 * iris}" fill="${OL}"/>
    ${shine ? `<circle cx="${x + look + 1.2}" cy="${y - 1.3}" r="1.3" fill="#fff"/><circle cx="${x + look - 1.1}" cy="${y + 2.4}" r=".6" fill="#fff"/>` : `<circle cx="${x + look + 0.8}" cy="${y - 0.6}" r=".7" fill="#fff"/>`}
    <path d="M${x - 4.9} ${y - 2.6} Q${x} ${y - 7.2} ${x + 4.9} ${y - 2.6}" stroke="${OL}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
}

function face(h, phase, u) {
  const brow = mix(h.hair, -0.25);
  const nose = `<path d="M59.2 52.6 Q60.4 53.8 61.7 52.8" stroke="${mix(h.skin, -0.32)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
  const blush = `<ellipse cx="45" cy="55" rx="3.6" ry="2" fill="#ff6f6f" opacity=".35"/><ellipse cx="75" cy="55" rx="3.6" ry="2" fill="#ff6f6f" opacity=".35"/>`;
  if (phase === 'dead') {
    const swirl = (x) => `<ellipse cx="${x}" cy="48" rx="4.6" ry="5" fill="#fff" stroke="${OL}" stroke-width="1"/><path d="M${x} 47.5 m-3.8 0 a3.8 3.8 0 1 1 3.8 3.8 a2.6 2.6 0 1 1 2.6 -2.6 a1.3 1.3 0 1 1 -1.3 1.3" stroke="${OL}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
    return `${swirl(51.5)}${swirl(68.5)}${nose}
      <ellipse cx="60" cy="58.5" rx="3.2" ry="2.6" fill="#7a2e35" ${S1}/>
      <path d="M45 40 L56 42 M64 42 L75 40" stroke="${brow}" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (phase === 'full') {
    return `${eyeOpen(51.5, 48, u)}${eyeOpen(68.5, 48, u)}
      <path d="M46.5 40.6 Q51 38 56 39.8 M64 39.8 Q69 38 73.5 40.6" stroke="${brow}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      ${nose}${blush}
      <path d="M53.8 56 Q60 64 66.2 56 Q60 58.2 53.8 56 Z" fill="#8a2f35" ${S1}/>
      <path d="M55.4 56.9 Q60 58.4 64.6 56.9 L64 58.1 Q60 59.2 56 58.1 Z" fill="#fff"/>
      <path d="M57 60.2 Q60 59 63 60.2 Q60 62.3 57 60.2 Z" fill="#ff8a8a"/>`;
  }
  if (phase === 'hurt') {
    return `${eyeOpen(51.5, 48, u, { look: 0 })}
      <path d="M72.6 44.6 L65 48 L72.6 51.4" stroke="${OL}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M46 41 L56 43.4 M64 43.4 L74 41" stroke="${brow}" stroke-width="2.4" stroke-linecap="round"/>
      ${nose}${blush}
      <rect x="54" y="55.6" width="12" height="5" rx="1.8" fill="#fff" ${S1}/>
      <path d="M54.5 58.1 H65.5 M58 55.8 V60.4 M62 55.8 V60.4" stroke="${OL}" stroke-width=".8"/>`;
  }
  // weak: machucado, com lágrima, curativo e suor
  return `${eyeOpen(51.5, 48, u, { look: 0, iris: 0.72, shine: false })}${eyeOpen(68.5, 48, u, { look: 0, iris: 0.72, shine: false })}
    <path d="M47 42.6 L55.6 39.8 M64.4 39.8 L73 42.6" stroke="${brow}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M48.4 54 q-1.8 3.2 0 4.6 q1.8 -1.4 0 -4.6 Z" fill="#8fd0ff" stroke="#4a9bd8" stroke-width=".8"/>
    ${nose}
    <path d="M54 58.4 q1.5 -2 3 0 t3 0 t3 0 t3 0" stroke="${OL}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <g transform="rotate(-20 72 33)"><rect x="64" y="30" width="16" height="6" rx="3" fill="#f4cf9e" stroke="#b98a4c" stroke-width="1"/>
      <path d="M70 31 V35 M74 31 V35" stroke="#b98a4c" stroke-width=".8"/></g>
    <path class="hero-sweat" d="M38 38 q-4 7 0 10 q4 -3 0 -10 Z" fill="#8fd0ff" stroke="#4a9bd8" stroke-width="1"/>`;
}

// SVG do herói. gear: { sword, shield: 'madeira'|'ferro'|'ouro'|null, helmet, boots, cape }
export function heroSvg(key, phase = 'full', gear = {}, { label = '', className = '' } = {}) {
  const h = HEROES[key] || HEROES.guerreiro;
  const p = uid('h');
  const u = (n) => `url(#${p}-${n})`;
  const defs = [
    shaded(`${p}-skin`, h.skin, 0.22, -0.14),
    lin(`${p}-hair`, [[0, mix(h.hair, 0.3)], [0.6, h.hair], [1, mix(h.hair, -0.3)]]),
    lin(`${p}-outfit`, [[0, mix(h.outfit, 0.18)], [0.55, h.outfit], [1, mix(h.outfit, -0.32)]]),
    lin(`${p}-trim`, [[0, mix(h.trim, 0.5)], [0.5, h.trim], [1, mix(h.trim, -0.35)]]),
    lin(`${p}-iris`, [[0, mix(h.eye, -0.35)], [0.6, h.eye], [1, mix(h.eye, 0.45)]]),
    lin(`${p}-metal`, [[0, '#f6f9fd'], [0.45, '#c3cbd4'], [1, '#76808c']], [0, 0, 1, 1]),
    lin(`${p}-gold`, [[0, '#fff3c4'], [0.45, '#f2c94c'], [1, '#a87a14']], [0, 0, 1, 1]),
    lin(`${p}-wood`, [[0, '#c99560'], [1, '#7a4a2a']], [0, 0, 1, 0]),
    lin(`${p}-leather`, [[0, '#a5744a'], [1, '#5c3a20']]),
    lin(`${p}-cape`, [[0, '#e8566a'], [1, '#86192b']]),
    lin(`${p}-hat`, [[0, '#6a4fc2'], [1, '#2c1d5e']]),
    lin(`${p}-hood`, [[0, '#4f9e5a'], [1, '#24572d']]),
    lin(`${p}-scarf`, [[0, '#d24a58'], [1, '#86202d']]),
    rad(`${p}-orb`, [[0, '#ffffff'], [0.4, '#8fe3ff'], [1, '#2f8fd0']]),
    lin(`${p}-sh-madeira`, [[0, '#c99560'], [1, '#7a4a2a']], [0, 0, 1, 1]),
    lin(`${p}-sh-ferro`, [[0, '#eef2f7'], [0.5, '#aab3bd'], [1, '#626a75']], [0, 0, 1, 1]),
    lin(`${p}-sh-ouro`, [[0, '#fff3c4'], [0.45, '#f2c94c'], [1, '#a87a14']], [0, 0, 1, 1]),
  ].join('');
  const fill = (s) => (typeof s === 'function' ? s(u) : s || '').replaceAll('url(#ORB)', u('orb'));

  const cape = gear.cape ? `<path class="hero-cape" d="M42 69 Q34 90 27 108 Q43 104 60 108 Q77 104 93 108 Q86 90 78 69 Z" fill="${u('cape')}" ${S}/>
    <path d="M38 92 Q36 100 34 106 M84 92 Q86 100 87 106" stroke="#000" stroke-opacity=".2" stroke-width="1.4" fill="none"/>` : '';
  const legs = `<rect x="48.6" y="89" width="9.6" height="15" rx="2" fill="${mix(h.outfit, -0.45)}" ${S1}/>
    <rect x="61.8" y="89" width="9.6" height="15" rx="2" fill="${mix(h.outfit, -0.45)}" ${S1}/>`;
  const feet = gear.boots
    ? `<path d="M44 107.5 Q44 102.5 49 102 V95 H58.6 V107.5 Z" fill="${u('leather')}" ${S1}/><path d="M76 107.5 Q76 102.5 71 102 V95 H61.4 V107.5 Z" fill="${u('leather')}" ${S1}/>
      <rect x="47.8" y="93.6" width="12" height="4" rx="1.5" fill="#a5744a" ${S1}/><rect x="60.2" y="93.6" width="12" height="4" rx="1.5" fill="#a5744a" ${S1}/>
      <rect x="52.2" y="99" width="3.4" height="3" fill="${u('gold')}" ${S1}/><rect x="64.4" y="99" width="3.4" height="3" fill="${u('gold')}" ${S1}/>`
    : `<path d="M44.5 107.5 Q44.5 102.5 50 102 H58.4 V107.5 Z" fill="#3a2a22" ${S1}/><path d="M75.5 107.5 Q75.5 102.5 70 102 H61.6 V107.5 Z" fill="#3a2a22" ${S1}/>`;
  const torso = h.robe
    ? `<path d="M42.5 71 Q60 63 77.5 71 L85 106 Q60 110.5 35 106 Z" fill="${u('outfit')}" ${S}/>
       <path d="M71 68.5 Q76 70 77.5 71 L85 106 Q79 107.5 74 108 Q78 88 71 68.5 Z" fill="#000" opacity=".14"/>`
    : `<path d="M42.5 71 Q60 63 77.5 71 L79.5 96 Q60 99.5 40.5 96 Z" fill="${u('outfit')}" ${S}/>
       <path d="M71 68.5 Q76 70 77.5 71 L79.5 96 Q75 97 71.5 97.4 Q74 82 71 68.5 Z" fill="#000" opacity=".14"/>`;
  const belt = h.robe
    ? `<path d="M41 85 Q60 89 79 85 L79.5 89 Q60 93 40.5 89 Z" fill="${u('trim')}" ${S1}/>`
    : `<path d="M41.2 84 Q60 87.4 78.8 84 L79.2 89 Q60 92.4 40.8 89 Z" fill="${u('leather')}" ${S1}/>
       <rect x="56.6" y="84.6" width="6.8" height="6.4" rx="1.2" fill="${u('gold')}" ${S1}/><rect x="58.6" y="86.6" width="2.8" height="2.4" fill="${mix(h.outfit, -0.3)}"/>`;
  const neck = `<path d="M54.5 60 H65.5 V69 Q60 72 54.5 69 Z" fill="${mix(h.skin, -0.16)}" ${S1}/>`;
  const vneck = `<path d="M53.4 67.6 L60 75 L66.6 67.6 Q60 70.4 53.4 67.6 Z" fill="${mix(h.skin, -0.1)}" ${S1}/>`;
  const armL = `<path d="M44.5 71 Q36 74 33 87.5 L40.5 89.5 Q42.4 80.5 48 76.5 Z" fill="${u('outfit')}" ${S}/>
    <circle cx="36.4" cy="90.2" r="4.8" fill="${u('skin')}" ${S}/>`;
  const sword = `<g class="hero-weapon" transform="rotate(32 84.5 89)">
      <path d="M82 84.5 V54 L84.5 46.5 L87 54 V84.5 Z" fill="${u('metal')}" ${S1}/>
      <path d="M84.5 82 V54" stroke="#7d8792" stroke-width=".9"/><path d="M83.3 81 V55" stroke="#fff" stroke-opacity=".8" stroke-width=".7"/>
      <path d="M77.5 83.4 Q84.5 81.4 91.5 83.4 L91.5 86.6 Q84.5 85 77.5 86.6 Z" fill="${u('gold')}" ${S1}/>
      <rect x="83" y="86.4" width="3" height="8" fill="#5a3418" ${S1}/>
      <circle cx="84.5" cy="96.4" r="2.4" fill="#e23b4e" ${S1}/></g>`;
  const weapon = gear.sword ? sword : `<g class="hero-weapon">${fill(h.weapon)}</g>`;
  const armR = `<g class="hero-arm-r"><path d="M75.5 71 Q84 74 87 86.5 L79.5 88.5 Q77.6 80.5 72 76.5 Z" fill="${u('outfit')}" ${S}/>
    ${weapon}<circle cx="84.5" cy="89" r="4.8" fill="${u('skin')}" ${S}/></g>`;
  const head = `<ellipse cx="37" cy="48" rx="3.6" ry="5.2" fill="${u('skin')}" ${S}/><ellipse cx="83" cy="48" rx="3.6" ry="5.2" fill="${u('skin')}" ${S}/>
    <path d="M37 45.5 q1.6 2.5 0 5" stroke="${mix(h.skin, -0.3)}" stroke-width="1" fill="none"/><path d="M83 45.5 q-1.6 2.5 0 5" stroke="${mix(h.skin, -0.3)}" stroke-width="1" fill="none"/>
    <circle cx="60" cy="44" r="23.5" fill="${u('skin')}" ${S}/>`;
  const helmet = `<path d="M33.5 45 Q32 12 60 11 Q88 12 86.5 45 L80.5 45 Q80 24 60 23 Q40 24 39.5 45 Z" fill="${u('metal')}" ${S}/>
    <path d="M36 31.5 Q60 23 84 31.5 L83.6 36.4 Q60 28 36.4 36.4 Z" fill="#8b949f" ${S1}/>
    ${[[42, 31.6], [51, 28.4], [60, 27.4], [69, 28.4], [78, 31.6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="${OL}"/>`).join('')}
    <path d="M42 22 Q50 15 60 14" stroke="#fff" stroke-opacity=".75" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M57.5 12 Q49 -1 60 -4 Q73 -2 63.5 12 Z" fill="${u('cape')}" ${S}/>
    <path d="M60 -1 Q57 4 59 10" stroke="#ff9aa6" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;

  const body = `
    ${cape}${fill(h.back)}
    ${legs}${feet}${neck}${torso}${fill(h.chest)}${belt}${vneck}
    ${gear.cape ? `<circle cx="45" cy="71" r="2.6" fill="${u('gold')}" ${S1}/><circle cx="75" cy="71" r="2.6" fill="${u('gold')}" ${S1}/>` : ''}
    ${armL}${head}${fill(h.hair_front)}${fill(h.mask)}
    ${face(h, phase, u)}
    ${gear.helmet ? helmet : fill(h.headwear)}
    ${armR}
    ${gear.shield ? `<g class="hero-shield">${shieldSvg(gear.shield, u)}</g>` : ''}`;
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 120 120" class="hero-art hero-${key} phase-${phase} ${className}" ${aria}><defs>${defs}</defs>
    <ellipse class="hero-shadow" cx="60" cy="109" rx="28" ry="4.4" fill="#000" opacity=".16"/>
    <g class="hero-body">${body}</g>${phase === 'dead' ? `<g class="hero-dizzy">${star(18, 56, 3.6, '#f2b84b', S1)}${star(42, 54, 3, '#f2b84b', S1)}${star(30, 48, 2.4, '#fff3c4', S1)}</g>` : ''}</svg>`;
}
