// Desenhos dos chefões (SVG feito à mão, sem imagens externas).
// Cada modelo tem um corpo e um "rosto" que muda com a fase da luta:
//   full = deboche · hurt = bravo · weak = assustado · dead = derrotado
// Funções puras: devolvem texto SVG (dá para reaproveitar no Android).
import { uid, lin, rad, shaded, qpt } from './art-kit.js?v=17';

const SHADOW = '<ellipse class="boss-shadow" cx="60" cy="108" rx="38" ry="5" fill="#000" opacity=".16"/>';

// Contorno com a cor de tinta do chefão.
const ol = (m, w = 1.8) => `stroke="${m.ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
// Brilho de 4 pontas.
const sparkle = (x, y, r, fill = '#fff') => `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z" fill="${fill}"/>`;
// Linha grossa com contorno (tentáculos, pescoços, cauda): contorno + cor + brilho.
const tube = (d, m, w, color, light) => `<path d="${d}" stroke="${m.ink}" stroke-width="${w + 3.4}" fill="none" stroke-linecap="round"/>
  <path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round"/>
  ${light ? `<path d="${d}" stroke="${light}" stroke-width="${Math.max(1.2, w * 0.28)}" fill="none" stroke-linecap="round" opacity=".55" transform="translate(-${w * 0.18} -${w * 0.12})"/>` : ''}`;

// paint: degradês do modelo. body(u, m): desenho do corpo (u('nome') = url do degradê).
export const BOSS_MODELS = {
  slime: {
    motion: 'hop',
    name: 'Slime da parcela', desc: 'Pequeno, mas gruda', lair: ['#d9f2cc', '#1f3d18'],
    paint: (p) => shaded(`${p}-main`, '#6cc24a', 0.42, -0.35) + lin(`${p}-gold`, [[0, '#fff3c4'], [0.5, '#f2c94c'], [1, '#b8891a']], [0, 0, 1, 1]),
    body: (u, m) => `<path d="M30 100 q0 7 3.5 7 q3.5 0 3.5 -7 Z M78 101 q0 5 3 5 q3 0 3 -5 Z" fill="${u('main')}" ${ol(m, 1.6)}/>
      <path d="M18 101 Q13 66 34 46 Q47 33 60 32 Q73 33 86 46 Q107 66 102 101 Q60 109 18 101 Z" fill="${u('main')}" ${ol(m, 2)}/>
      <path d="M22 97 Q60 105 98 97 Q97 88 92 83 Q60 95 27 86 Q23 91 22 97 Z" fill="#1d4d12" opacity=".22"/>
      <circle cx="84" cy="84" r="4.6" fill="#e2ffcf" opacity=".5" stroke="#2f6b1f" stroke-opacity=".35"/>
      <circle cx="75" cy="95" r="2.6" fill="#e2ffcf" opacity=".5"/><circle cx="35" cy="91" r="2.2" fill="#e2ffcf" opacity=".5"/><circle cx="90" cy="70" r="1.8" fill="#e2ffcf" opacity=".5"/>
      <path d="M29 82 Q29 59 45 47" stroke="#fff" stroke-opacity=".6" stroke-width="5" fill="none" stroke-linecap="round"/>
      <circle cx="51.5" cy="42" r="2.6" fill="#fff" opacity=".85"/>
      <path d="M60 33 L61 25" stroke="${m.ink}" stroke-width="1.2"/>
      <g transform="rotate(-12 64 21)"><path d="M54 15.5 H70 L74.5 21 L70 26.5 H54 Z" fill="${u('gold')}" ${ol(m, 1.4)}/>
        <circle cx="70.4" cy="21" r="1.2" fill="${m.ink}"/>
        <text x="61.6" y="23.8" text-anchor="middle" style="fill:#6b4200;font:800 6.4px system-ui,sans-serif">12x</text></g>`,
    faces: [{ eyes: [[47, 66], [73, 66]], r: 9, mouth: [60, 85, 24] }],
    ink: '#1d2b12', patch: [80, 52], sweat: [30, 58],
  },
  goblin: {
    motion: 'walk',
    name: 'Goblin dos juros', desc: 'Cobra juros sobre juros', lair: ['#e6efd8', '#22301a'],
    paint: (p) => shaded(`${p}-skin`, '#7cc35e', 0.35, -0.35) + lin(`${p}-cloth`, [[0, '#9a6a42'], [1, '#4f3018']])
      + rad(`${p}-gold`, [[0, '#fff3c4'], [0.5, '#f2c94c'], [1, '#a87a14']], [0.35, 0.3, 0.8]),
    body: (u, m) => `<g class="part ear-l"><path d="M35 52 Q20 51 10 37 Q26 37 37 45 Z" fill="${u('skin')}" ${ol(m)}/>
        <path d="M31 48.6 Q22 46 17 40.6 Q26 41.6 33.4 45.6 Z" fill="#e88f8f" opacity=".75"/></g>
      <g class="part ear-r"><path d="M85 52 Q100 51 110 37 Q94 37 83 45 Z" fill="${u('skin')}" ${ol(m)}/>
        <path d="M89 48.6 Q98 46 103 40.6 Q94 41.6 86.6 45.6 Z" fill="#e88f8f" opacity=".75"/>
        <circle cx="99" cy="47.5" r="2.6" fill="none" stroke="#f2c94c" stroke-width="1.6"/></g>
      <ellipse cx="47" cy="105.5" rx="8" ry="3.8" fill="#3f2a1a" ${ol(m, 1.4)}/><ellipse cx="73" cy="105.5" rx="8" ry="3.8" fill="#3f2a1a" ${ol(m, 1.4)}/>
      <path d="M38 105 Q35 84 44 76 L76 76 Q85 84 82 105 Z" fill="${u('cloth')}" ${ol(m)}/>
      <path d="M38.8 92 H81.2" stroke="${m.ink}" stroke-width="5.4"/><path d="M38.8 92 H81.2" stroke="#2e1c0e" stroke-width="3.2"/>
      <rect x="57" y="88.8" width="6.4" height="6.4" rx="1.2" fill="#f2c94c" ${ol(m, 1.2)}/>
      <rect x="43.5" y="96" width="8" height="7" fill="#b48a5c" stroke="${m.ink}" stroke-width="1" stroke-dasharray="1.6 1.2"/>
      ${tube('M77 82 Q85 84 87 90', m, 4.6, '#7cc35e')}
      <path d="M81 85 Q78 101 93 103 Q108 101 105 85 Q101 78 93 78 Q85 78 81 85 Z" fill="${u('gold')}" ${ol(m)}/>
      <path d="M86 79.6 Q93 83 100 79.6" stroke="#8a5a00" stroke-width="2" fill="none"/>
      <text x="93" y="97" text-anchor="middle" style="fill:#7a4d00;font:900 12px system-ui,sans-serif">$</text>
      ${sparkle(102, 81, 2.4)}
      <ellipse cx="60" cy="56" rx="28" ry="23" fill="${u('skin')}" ${ol(m, 2)}/>
      <path d="M36 66 Q60 84 84 66 Q80 76 60 79 Q40 76 36 66 Z" fill="#2c5a1e" opacity=".22"/>
      <path d="M40 40 Q50 33 62 34" stroke="#fff" stroke-opacity=".45" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="40" cy="62" r="1.8" fill="#4f8a3a"/><circle cx="79" cy="45" r="1.4" fill="#4f8a3a"/><circle cx="82" cy="60" r="1.2" fill="#4f8a3a"/>
      <path d="M56 58 Q60 49 64.5 58 Q64.6 63.5 60 64 Q55.6 63.5 56 58 Z" fill="${u('skin')}" ${ol(m, 1.4)}/>
      <circle cx="58.4" cy="56.6" r="1" fill="#fff" opacity=".7"/>`,
    faces: [{ eyes: [[49.5, 52], [70.5, 52]], r: 6.5, mouth: [60, 71, 22], eyeFill: '#fff3a0', fang: true }],
    ink: '#2b1a0a', patch: [76, 42], sweat: [36, 46],
  },
  polvo: {
    motion: 'fly',
    name: 'Polvo do consignado', desc: 'Agarra o salário', lair: ['#ece2fb', '#2a1d42'],
    paint: (p) => shaded(`${p}-main`, '#a67ce0', 0.35, -0.35) + lin(`${p}-note`, [[0, '#f2fbf0'], [1, '#bfe3bf']]),
    body: (u, m) => {
      const arms = [[[30, 76], [18, 96], [30, 104]], [[42, 80], [36, 100], [48, 106]], [[60, 82], [58, 100], [64, 108]], [[78, 80], [86, 98], [76, 106]], [[90, 76], [104, 92], [96, 102]]];
      const cups = arms.map(([a, c, b]) => [0.45, 0.65, 0.85].map((t) => qpt(a, c, b, t))).flat();
      return `<g class="part tentacles">${arms.map(([a, c, b]) => tube(`M${a} Q${c} ${b}`, m, 6.6, '#8a5cc9', '#c9a9f2')).join('')}
          ${cups.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.25" fill="#ecdcff" stroke="${m.ink}" stroke-width=".5"/>`).join('')}</g>
        <ellipse cx="60" cy="52" rx="35" ry="32" fill="${u('main')}" ${ol(m, 2)}/>
        <path d="M26 58 Q60 92 94 58 Q93 79 60 84 Q27 79 26 58 Z" fill="#3a1d63" opacity=".2"/>
        <ellipse cx="45" cy="31" rx="11" ry="5.6" fill="#fff" opacity=".35" transform="rotate(-25 45 31)"/>
        <circle cx="76" cy="28" r="3.4" fill="#c9a9f2" ${ol(m, 1)}/><circle cx="86" cy="40" r="2.4" fill="#c9a9f2" ${ol(m, 1)}/><circle cx="34" cy="46" r="2" fill="#c9a9f2" ${ol(m, 1)}/>
        <path d="M51 80 L60 83.4 L69 80 L69 89 L60 85.6 L51 89 Z" fill="#e23b4e" ${ol(m, 1.4)}/><circle cx="60" cy="84.5" r="2.4" fill="#a8202f" ${ol(m, 1.2)}/>
        <g transform="rotate(-8 96 95)"><rect x="83" y="88" width="26" height="15" rx="2" fill="${u('note')}" ${ol(m, 1.3)}/>
          <circle cx="96" cy="95.5" r="4" fill="none" stroke="#3f7a3f" stroke-width="1.1"/>
          <text x="96" y="98" text-anchor="middle" style="fill:#2d5a2d;font:800 6.4px system-ui,sans-serif">R$</text>
          <path d="M86 91 H90 M102 100 H106" stroke="#3f7a3f" stroke-width="1"/></g>
        ${tube('M96 102 Q104 94 96 88', m, 4, '#8a5cc9')}`;
    },
    faces: [{ eyes: [[47, 52], [73, 52]], r: 9, mouth: [60, 70, 22] }],
    ink: '#2a1347', patch: [36, 38], sweat: [88, 34],
  },
  fantasma: {
    motion: 'float',
    name: 'Fantasma do cheque especial', desc: 'Aparece sem avisar', lair: ['#e3e8f4', '#1b2135'],
    paint: (p) => lin(`${p}-main`, [[0, '#ffffff'], [0.55, '#e6ecfa'], [1, '#aebbe0']]) + rad(`${p}-aura`, [[0, '#cfe0ff', 0.7], [1, '#cfe0ff', 0]], [0.5, 0.5, 0.5])
      + lin(`${p}-iron`, [[0, '#9aa3ad'], [1, '#3e454f']]),
    body: (u, m) => `<ellipse cx="60" cy="58" rx="46" ry="48" fill="${u('aura')}"/>
      <path d="M30 98 L30 52 Q30 20 60 20 Q90 20 90 52 L90 98 L82 90 L74 98 L66 90 L58 98 L50 90 L42 98 L36 92 Z" fill="${u('main')}" ${ol(m, 2)} stroke-opacity=".75"/>
      <path d="M78 26 Q90 34 90 52 L90 98 L82 90 L80 92 Q86 60 78 26 Z" fill="#6f7fae" opacity=".22"/>
      <path d="M38 34 Q44 25 53 26" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <ellipse cx="42" cy="62" rx="4" ry="2.2" fill="#8fb6ff" opacity=".45"/><ellipse cx="78" cy="62" rx="4" ry="2.2" fill="#8fb6ff" opacity=".45"/>
      <g class="part arm-l"><path d="M31 60 Q19 57 16 68 Q24 65.6 31 70 Z" fill="${u('main')}" ${ol(m, 1.6)} stroke-opacity=".75"/></g>
      <g class="part arm-r"><path d="M89 60 Q101 57 104 68 Q96 65.6 89 70 Z" fill="${u('main')}" ${ol(m, 1.6)} stroke-opacity=".75"/>
        <path d="M102 67 L101 72 M100.5 75 L99.5 80 M99 83 L98.5 86" stroke="#6f7782" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M91 87 H106 L109 100 H88 Z" fill="${u('iron')}" ${ol(m, 1.4)}/>
        <text x="98.5" y="97.4" text-anchor="middle" style="fill:#ffd2d8;font:800 6.4px system-ui,sans-serif">-R$</text></g>
      <circle cx="22" cy="40" r="2.2" fill="#fff" opacity=".7"/><circle cx="100" cy="32" r="1.6" fill="#fff" opacity=".7"/>${sparkle(18, 86, 3, '#eaf1ff')}`,
    faces: [{ eyes: [[49, 50], [71, 50]], r: 7.5, mouth: [60, 72, 18], style: 'hollow' }],
    ink: '#2a3352', patch: [74, 32], sweat: [34, 42],
  },
  golem: {
    motion: 'stomp',
    name: 'Golem do financiamento', desc: 'Lento, enorme e pesado', lair: ['#ece9e2', '#262420'],
    paint: (p) => lin(`${p}-stone`, [[0, '#c9c5bb'], [0.5, '#a8a59c'], [1, '#6f6b63']], [0, 0, 1, 1]) + lin(`${p}-roof`, [[0, '#e07a52'], [1, '#9c3d22']])
      + lin(`${p}-wall`, [[0, '#f1e1c4'], [1, '#c9ad80']]),
    body: (u, m) => `<g class="part arm-l"><path d="M42 50 L28 50 Q23 51 23 57 L24 84 Q24 91 32 91 L41 90 Z" fill="${u('stone')}" ${ol(m)}/>
        <path d="M25 70 H40 M31 58 L35 63" stroke="${m.ink}" stroke-opacity=".35" stroke-width="1.2"/></g>
      <g class="part arm-r"><path d="M78 50 L92 50 Q97 51 97 57 L96 84 Q96 91 88 91 L79 90 Z" fill="${u('stone')}" ${ol(m)}/>
        <path d="M80 70 H95 M89 58 L85 63" stroke="${m.ink}" stroke-opacity=".35" stroke-width="1.2"/></g>
      <g class="part leg-l"><rect x="40" y="89" width="15" height="17" rx="3" fill="#7d7970" ${ol(m, 1.6)}/></g>
      <g class="part leg-r"><rect x="65" y="89" width="15" height="17" rx="3" fill="#7d7970" ${ol(m, 1.6)}/></g>
      <path d="M41 43 L79 43 Q83 43 83 48 L82 91 Q82 95 78 95 L42 95 Q38 95 38 91 L37 48 Q37 43 41 43 Z" fill="${u('stone')}" ${ol(m, 2)}/>
      <path d="M38 61 H58 M62 61 H82 M38 80 H50 M54 80 H82 M58 44 V61 M50 61 V80 M70 61 V80 M64 80 V94" stroke="${m.ink}" stroke-opacity=".32" stroke-width="1.3"/>
      <path d="M41 44 q3 5 7 1 q3 4 7 0 M69 44 q3 4 6 0 q2 3 4 1" fill="#6aa84f" stroke="${m.ink}" stroke-width="1"/>
      <path d="M60 83 l-3 4.6 l4 2 l-3 4.4" stroke="#f2b84b" stroke-width="1.8" fill="none" stroke-linecap="round"/>
      <path d="M41 50 Q42 46 48 46" stroke="#fff" stroke-opacity=".4" stroke-width="2" fill="none" stroke-linecap="round"/>
      <rect x="71" y="14" width="6.6" height="12" fill="#8a3a22" ${ol(m, 1.3)}/>
      <circle class="smoke" cx="76" cy="9" r="3" fill="#d9d6cf" opacity=".8"/><circle cx="80" cy="4" r="2.2" fill="#d9d6cf" opacity=".6"/>
      <rect x="44" y="29" width="32" height="15" fill="${u('wall')}" ${ol(m, 1.5)}/>
      <path d="M36.5 31.5 L60 11 L83.5 31.5 Z" fill="${u('roof')}" ${ol(m, 1.8)}/>
      <path d="M44 25 L60 13 M48 27 L60 17.6" stroke="#fff" stroke-opacity=".3" stroke-width="1.4"/>
      <rect x="56.4" y="34.6" width="7.2" height="9.4" rx="1" fill="#7a4a2a" ${ol(m, 1.2)}/><circle cx="62" cy="39.6" r=".7" fill="#f2c94c"/>
      <rect x="46.8" y="33.4" width="6.4" height="5.4" fill="#ffe08a" ${ol(m, 1.1)}/><rect x="66.8" y="33.4" width="6.4" height="5.4" fill="#ffe08a" ${ol(m, 1.1)}/>
      <path d="M50 33.4 V38.8 M46.8 36.1 H53.2 M70 33.4 V38.8 M66.8 36.1 H73.2" stroke="${m.ink}" stroke-width=".7"/>`,
    faces: [{ eyes: [[52, 64], [68, 64]], r: 4.8, mouth: [60, 76, 18], style: 'glow', eyeFill: '#ffc94a' }],
    ink: '#3a3832', patch: [74, 84], sweat: [40, 56],
  },
  dragao: {
    motion: 'fly',
    name: 'Dragão do rotativo', desc: 'O mais caro de todos', lair: ['#fbe1dc', '#3a1418'],
    paint: (p) => shaded(`${p}-main`, '#e0505f', 0.3, -0.38) + lin(`${p}-wing`, [[0, '#d8475a'], [1, '#7a1828']]) + lin(`${p}-belly`, [[0, '#ffe0a3'], [1, '#e7a85a']])
      + lin(`${p}-horn`, [[0, '#fff6dc'], [1, '#c9a46a']]) + rad(`${p}-gold`, [[0, '#fff3c4'], [0.55, '#f2c94c'], [1, '#a87a14']], [0.35, 0.3, 0.8]),
    body: (u, m) => {
      const wing = (k) => `<path d="M36 54 Q22 42 7 47 Q9 36 17 27 Q22 34 29 33 Q27 25 33 18 Q38 32 44 46 Z" fill="${u('wing')}" ${ol(m, 1.7)}/>
        <path d="M36 52 L10 46 M36 52 L18 29 M37 51 L32 21" stroke="${m.ink}" stroke-width="1.1" stroke-opacity=".7"/>
        <path d="M7 47 L4 50 M17 27 L14 24 M33 18 L32 14" stroke="${m.ink}" stroke-width="1.6" stroke-linecap="round"/>`;
      return `<g class="part wing-l">${wing()}</g><g class="part wing-r"><g transform="matrix(-1 0 0 1 120 0)">${wing()}</g></g>
        <g class="part tail">${tube('M78 98 Q100 102 103 86', m, 6, '#c8404f', '#ff8a96')}
          <path d="M101.6 88 L98 79 L103.6 81.6 L109 77 L107.4 86 Z" fill="#7a1820" ${ol(m, 1.4)}/></g>
        <ellipse cx="38" cy="105" rx="9" ry="3.6" fill="${u('gold')}" ${ol(m, 1.3)}/><ellipse cx="34" cy="101.6" rx="6" ry="2.6" fill="${u('gold')}" ${ol(m, 1.2)}/>
        <ellipse cx="84" cy="105.5" rx="7" ry="3" fill="${u('gold')}" ${ol(m, 1.3)}/>
        <path d="M38 104 Q30 70 44 54 Q60 40 76 54 Q90 70 82 104 Z" fill="${u('main')}" ${ol(m, 2)}/>
        <path d="M40 66 L35 63 L39 60 M38 78 L32 76 L37 72 M82 78 L88 76 L83 72" fill="#7a1820" ${ol(m, 1.1)}/>
        <path d="M46 102 Q49 79 60 77 Q71 79 74 102 Z" fill="${u('belly')}" ${ol(m, 1.4)}/>
        <path d="M49.6 86 Q60 88 70.4 86 M48 94 Q60 96 72 94" stroke="#c9873e" stroke-width="1.5" fill="none"/>
        <path d="M42 106 q2 -5 6 -4 q3 -1 5 4 Z M67 106 q2 -5 5 -4 q4 -1 6 4 Z" fill="#c8404f" ${ol(m, 1.3)}/>
        <path d="M44 106 l-1 2.4 M48 106 l0 2.6 M71 106 l0 2.6 M75 106 l1 2.4" stroke="#fff6dc" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M45 35 Q37 22 42 11 Q44 22 52 30 Z M75 35 Q83 22 78 11 Q76 22 68 30 Z" fill="${u('horn')}" ${ol(m, 1.5)}/>
        <path d="M40 46 L33 42 L39 50 Z M80 46 L87 42 L81 50 Z" fill="#b8323f" ${ol(m, 1.3)}/>
        <ellipse cx="60" cy="46" rx="22" ry="18" fill="${u('main')}" ${ol(m, 2)}/>
        <ellipse cx="60" cy="57" rx="13" ry="7.6" fill="#f07a86" ${ol(m, 1.4)}/>
        <path d="M45 34 Q52 29 60 29" stroke="#fff" stroke-opacity=".45" stroke-width="2.6" fill="none" stroke-linecap="round"/>
        <ellipse cx="55.4" cy="54.6" rx="1.4" ry="1" fill="#5a0d15"/><ellipse cx="64.6" cy="54.6" rx="1.4" ry="1" fill="#5a0d15"/>
        <circle cx="50" cy="50" r="1.6" fill="#9e9e9e" opacity=".55"/><circle cx="47" cy="46" r="2.2" fill="#bdbdbd" opacity=".45"/>`;
    },
    faces: [{ eyes: [[51, 45], [69, 45]], r: 4.6, mouth: [60, 60.6, 15], eyeFill: '#ffd23f', slit: true, fang: true }],
    ink: '#3a0d12', patch: [70, 70], sweat: [40, 34],
  },
  caveira: {
    motion: 'float',
    name: 'Caveira da multa', desc: 'Nasce do atraso', lair: ['#f1ece0', '#2a251c'],
    paint: (p) => rad(`${p}-bone`, [[0, '#ffffff'], [0.55, '#efe9da'], [1, '#bfb59b']], [0.38, 0.3, 0.8])
      + rad(`${p}-flame`, [[0, '#ffe08a'], [0.45, '#ff8a3a', 0.95], [0.8, '#e0344a', 0.75], [1, '#8a1030', 0.2]], [0.5, 0.75, 0.75])
      + lin(`${p}-cloak`, [[0, '#4a3d6b'], [1, '#1f1833']]),
    body: (u, m) => `<path class="flame" d="M22 78 Q8 50 24 26 Q26 40 33 40 Q28 18 48 2 Q50 20 58 20 Q62 2 80 6 Q72 22 84 28 Q90 18 100 22 Q94 34 100 46 Q108 62 98 78 Z" fill="${u('flame')}" stroke="${m.ink}" stroke-width="1.4" stroke-opacity=".5" stroke-linejoin="round"/>
      <path d="M37 72 Q30 90 25 105 L34 100 L40 107 L48 100 L56 107 L64 100 L72 107 L80 100 L86 105 L95 105 Q90 90 83 72 Z" fill="${u('cloak')}" ${ol(m, 1.7)}/>
      <path d="M48 86 L46 100 M70 84 L73 99" stroke="#000" stroke-opacity=".3" stroke-width="1.4"/>
      <path d="M43 72 Q42 85 49 88 L71 88 Q78 85 77 72 Z" fill="${u('bone')}" ${ol(m, 1.7)}/>
      <path d="M49 74 V86 M54.5 74 V87.4 M60 74 V87.6 M65.5 74 V87.4 M71 74 V86 M45 79.6 H75" stroke="${m.ink}" stroke-width="1.1"/>
      <path d="M60 18 Q88 18 88 48 Q88 62 80 68 L80 74 Q60 78 40 74 L40 68 Q32 62 32 48 Q32 18 60 18 Z" fill="${u('bone')}" ${ol(m, 2)}/>
      <path d="M80 30 Q88 42 85 58 Q82 65 78 68 Q84 50 80 30 Z" fill="#8a7f63" opacity=".3"/>
      <path d="M40 30 Q46 22 56 21" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M56.4 66 L60 59 L63.6 66 Q60 68 56.4 66 Z" fill="${m.ink}"/>
      <path d="M36 56 Q40 60 44 58 M84 56 Q80 60 76 58" stroke="#8a7f63" stroke-width="1.3" fill="none"/>
      <path d="M45 22 L49 29 L46 33 L50 38" stroke="#8a7f63" stroke-width="1.4" fill="none" stroke-linecap="round"/>
      <g transform="rotate(10 72 25)"><rect x="61" y="19" width="22" height="11" rx="1" fill="#fff8d6" ${ol(m, 1.2)}/>
        <text x="72" y="26.6" text-anchor="middle" style="fill:#c81e3a;font:900 5.6px system-ui,sans-serif">MULTA</text>
        <circle cx="63.4" cy="21.4" r="1" fill="#6f7782"/></g>`,
    faces: [{ eyes: [[48, 48], [72, 48]], r: 8.5, mouth: null, style: 'hollow', pupil: '#ff5d73' }],
    ink: '#2a2620', patch: [40, 40], sweat: [86, 40],
  },
  hidra: {
    motion: 'sway',
    name: 'Hidra dos boletos', desc: 'Corta uma conta, nascem duas', lair: ['#d8f1ea', '#12302a'],
    paint: (p) => shaded(`${p}-main`, '#3aa88f', 0.35, -0.38) + shaded(`${p}-head`, '#4cc3a6', 0.4, -0.3) + lin(`${p}-belly`, [[0, '#d9f7c9'], [1, '#9fd8a0']]),
    body: (u, m) => {
      const heads = [[26, 36, -1], [60, 26, 0], [94, 36, 1]];
      const head = ([x, y, s]) => `<path d="M${x - 8} ${y - 7} Q${x - 13} ${y - 15} ${x - 7} ${y - 18} Q${x - 7.6} ${y - 12} ${x - 3.6} ${y - 9} Z M${x + 8} ${y - 7} Q${x + 13} ${y - 15} ${x + 7} ${y - 18} Q${x + 7.6} ${y - 12} ${x + 3.6} ${y - 9} Z" fill="#e9f5d0" ${ol(m, 1.2)}/>
        <ellipse cx="${x}" cy="${y}" rx="12.6" ry="11" fill="${u('head')}" ${ol(m, 1.8)}/>
        <ellipse cx="${x + s * 1}" cy="${y + 5.6}" rx="8.6" ry="5.2" fill="#7fe0c5" ${ol(m, 1.2)}/>
        <circle cx="${x - 2.2}" cy="${y + 3.4}" r=".8" fill="${m.ink}"/><circle cx="${x + 2.2}" cy="${y + 3.4}" r=".8" fill="${m.ink}"/>
        <path d="M${x - 7} ${y - 6} Q${x - 2} ${y - 10} ${x + 2} ${y - 9.4}" stroke="#fff" stroke-opacity=".5" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
      return `${tube('M50 82 Q34 64 26 42', m, 12, '#3aa88f', '#8fe6cf')}
        ${tube('M60 80 Q60 56 60 32', m, 12, '#3aa88f', '#8fe6cf')}
        ${tube('M70 82 Q86 64 94 42', m, 12, '#3aa88f', '#8fe6cf')}
        <path d="M33 105 Q31 82 60 77 Q89 82 87 105 Z" fill="${u('main')}" ${ol(m, 2)}/>
        <path d="M44 104 Q44 86 60 83 Q76 86 76 104 Z" fill="${u('belly')}" ${ol(m, 1.2)}/>
        <path d="M38 88 q3 -3 6 0 M76 88 q3 -3 6 0 M36 96 q3 -3 6 0 M78 96 q3 -3 6 0" stroke="${m.ink}" stroke-opacity=".4" stroke-width="1.1" fill="none"/>
        ${heads.map(head).join('')}
        <g transform="rotate(-4 60 93)"><rect x="44" y="87" width="32" height="13" rx="1.6" fill="#fff" ${ol(m, 1.2)}/>
          <path d="M47 89.5 V96 M49.4 89.5 V96 M51 89.5 V96 M54 89.5 V96 M55.6 89.5 V96 M58.6 89.5 V96 M61.6 89.5 V96 M63 89.5 V96 M66 89.5 V96 M68.6 89.5 V96 M70.2 89.5 V96 M73 89.5 V96" stroke="#0f2b25" stroke-width="1.1"/>
          <text x="60" y="99.2" text-anchor="middle" style="fill:#0f2b25;font:700 2.8px system-ui,sans-serif">BOLETO · VENCE HOJE</text></g>`;
    },
    faces: [
      { eyes: [[22, 33], [30, 33]], r: 3.4, mouth: [26, 42, 8] },
      { eyes: [[56, 23], [64, 23]], r: 3.4, mouth: [60, 32, 8] },
      { eyes: [[90, 33], [98, 33]], r: 3.4, mouth: [94, 42, 8] },
    ],
    ink: '#0f2b25', patch: [72, 92], sweat: [44, 16],
  },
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

const f = (n) => Math.round(n * 10) / 10;

function eye(x, y, r, phase, m, face) {
  const ink = m.ink;
  const style = face.style || 'white';
  if (phase === 'dead') {
    const d = r * 0.7;
    const c = style === 'hollow' ? '#e8e2d0' : ink;
    if (style === 'hollow') return `<ellipse cx="${x}" cy="${y}" rx="${f(r * 0.8)}" ry="${r}" fill="${ink}"/>
      <path d="M${f(x - d * 0.7)} ${f(y - d * 0.7)} L${f(x + d * 0.7)} ${f(y + d * 0.7)} M${f(x + d * 0.7)} ${f(y - d * 0.7)} L${f(x - d * 0.7)} ${f(y + d * 0.7)}" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
    return `<path d="M${f(x - d)} ${f(y - d)} L${f(x + d)} ${f(y + d)} M${f(x + d)} ${f(y - d)} L${f(x - d)} ${f(y + d)}" stroke="${c}" stroke-width="${f(Math.max(2, r * 0.4))}" stroke-linecap="round"/>`;
  }
  if (style === 'hollow') {
    const pr = phase === 'weak' ? r * 0.18 : r * 0.28;
    const px = phase === 'full' ? x + r * 0.25 : x;
    const pc = face.pupil || (phase === 'hurt' ? '#ff5d73' : '#ffffff');
    const py = f(y + (phase === 'weak' ? r * 0.2 : 0));
    return `<ellipse cx="${x}" cy="${y}" rx="${f(r * 0.8)}" ry="${r}" fill="${ink}"/><circle cx="${f(px)}" cy="${py}" r="${f(pr * 2.4)}" fill="${pc}" opacity=".25"/><circle cx="${f(px)}" cy="${py}" r="${f(pr)}" fill="${pc}"/>`;
  }
  if (style === 'glow') {
    const ry = phase === 'hurt' ? r * 0.5 : phase === 'weak' ? r * 0.7 : r;
    const op = phase === 'weak' ? 0.6 : 1;
    return `<circle cx="${x}" cy="${y}" r="${f(r * 2)}" fill="${face.eyeFill || '#f2b84b'}" opacity="${f(op * 0.25)}"/>
      <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f(ry)}" fill="${face.eyeFill || '#f2b84b'}" opacity="${op}" stroke="${ink}" stroke-width="1"/>
      <ellipse cx="${x}" cy="${y}" rx="${f(r * 0.45)}" ry="${f(ry * 0.45)}" fill="#fff" opacity="${f(op * 0.8)}"/>`;
  }
  const white = face.eyeFill || '#ffffff';
  const pr = phase === 'weak' ? r * 0.28 : r * 0.48;
  const dx = phase === 'full' ? r * 0.32 : 0;
  const dy = phase === 'hurt' ? r * 0.12 : 0;
  const pupil = face.slit
    ? `<ellipse cx="${f(x + dx)}" cy="${f(y + dy)}" rx="${f(r * 0.18)}" ry="${f(r * 0.75)}" fill="${ink}"/>`
    : `<circle cx="${f(x + dx)}" cy="${f(y + dy)}" r="${f(pr)}" fill="${ink}"/>`;
  const shine = phase === 'weak' ? '' : `<circle cx="${f(x + dx + r * 0.22)}" cy="${f(y + dy - r * 0.3)}" r="${f(Math.max(0.6, r * 0.2))}" fill="#fff"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${white}" stroke="${ink}" stroke-width="${f(Math.min(1.4, Math.max(0.7, r * 0.17)))}"/>${pupil}${shine}`;
}

function brow(x, y, r, phase, ink, side) {
  if (phase === 'dead') return '';
  const top = y - r - 2.5;
  const w = Math.max(2, r * 0.32);
  const s = side === 'left' ? 1 : -1; // direção para o centro do rosto
  let a; let b;
  if (phase === 'full') { // deboche: uma sobrancelha levantada
    a = [x - s * r, side === 'left' ? top - 3 : top];
    b = [x + s * r * 0.9, side === 'left' ? top - 5 : top + 1];
  } else if (phase === 'hurt') { // bravo: descem para o centro
    a = [x - s * r, top - 4]; b = [x + s * r * 0.9, top + 2];
  } else { // assustado: sobem para o centro
    a = [x - s * r, top + 1]; b = [x + s * r * 0.9, top - 5];
  }
  return `<path d="M${f(a[0])} ${f(a[1])} L${f(b[0])} ${f(b[1])}" stroke="${ink}" stroke-width="${f(w)}" stroke-linecap="round"/>`;
}

function mouth([cx, cy, w], phase, ink, fang) {
  const h = w / 2;
  const sw = f(Math.max(1.8, w * 0.12));
  if (phase === 'full') {
    const tooth = fang ? `<path d="M${f(cx + w * 0.12)} ${f(cy + w * 0.12)} l${f(w * 0.08)} ${f(w * 0.22)} l${f(w * 0.08)} ${f(-w * 0.24)} Z" fill="#fff" stroke="${ink}" stroke-width="${f(sw * 0.45)}" stroke-linejoin="round"/>` : '';
    return `<path d="M${f(cx - h)} ${cy} Q${cx} ${f(cy + w * 0.4)} ${f(cx + h)} ${f(cy - w * 0.14)}" stroke="${ink}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>${tooth}`;
  }
  if (phase === 'hurt') {
    const t = f(w * 0.13);
    const lines = [0.25, 0.5, 0.75].map((p) => `M${f(cx - h + w * p)} ${f(cy - t)} V${f(cy + t)}`).join(' ');
    return `<rect x="${f(cx - h)}" y="${f(cy - t)}" width="${w}" height="${f(t * 2)}" rx="${f(t * 0.6)}" fill="#fff" stroke="${ink}" stroke-width="${f(sw * 0.7)}"/>
      <path d="${lines}" stroke="${ink}" stroke-width="${f(sw * 0.5)}"/>`;
  }
  if (phase === 'weak') {
    const q = w / 4;
    return `<path d="M${f(cx - h)} ${cy} q${f(q / 2)} ${f(-w * 0.16)} ${f(q)} 0 t${f(q)} 0 t${f(q)} 0 t${f(q)} 0" stroke="${ink}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`;
  }
  return `<path d="M${f(cx - h)} ${cy} L${f(cx + h)} ${cy}" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round"/>
    <path d="M${f(cx + w * 0.05)} ${cy} q${f(w * 0.12)} ${f(w * 0.38)} ${f(w * 0.24)} 0" fill="#ff7a8d" stroke="${ink}" stroke-width="${f(sw * 0.5)}"/>`;
}

function extras(m, phase) {
  if (phase === 'hurt' && m.patch) {
    const [x, y] = m.patch;
    return `<g transform="rotate(-25 ${x} ${y})"><rect x="${x - 9}" y="${y - 3.5}" width="18" height="7" rx="3" fill="#f4cf9e" stroke="#c99a5c"/>
      <path d="M${x - 2} ${y - 2} V${y + 2} M${x + 2} ${y - 2} V${y + 2}" stroke="#c99a5c"/></g>`;
  }
  if (phase === 'weak' && m.sweat) {
    const [x, y] = m.sweat;
    return `<path class="boss-sweat" d="M${x} ${y} q-5 8 0 11 q5 -3 0 -11 Z" fill="#8fd0ff" stroke="#4a9bd8"/>`;
  }
  if (phase === 'dead') {
    return '<g class="boss-stars" fill="#f2b84b"><path d="M30 20 l2 5 5 1 -4 3 1 5 -4-3 -4 3 1-5 -4-3 5-1z"/><path d="M88 14 l1.5 4 4 1 -3 2 1 4 -3.5-2 -3.5 2 1-4 -3-2 4-1z"/></g>';
  }
  return '';
}

// SVG de um chefão. phase: 'full' | 'hurt' | 'weak' | 'dead'.
export function bossSvg(model, phase = 'full', { label = '', className = '' } = {}) {
  const m = BOSS_MODELS[model] || BOSS_MODELS.goblin;
  const face = m.faces.map((fc) => {
    const [[x1, y1], [x2, y2]] = fc.eyes;
    return eye(x1, y1, fc.r, phase, m, fc) + eye(x2, y2, fc.r, phase, m, fc)
      + brow(x1, y1, fc.r, phase, m.ink, 'left') + brow(x2, y2, fc.r, phase, m.ink, 'right')
      + (fc.mouth ? mouth(fc.mouth, phase, m.ink, fc.fang) : '');
  }).join('');
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  const p = uid('b');
  const u = (n) => `url(#${p}-${n})`;
  return `<svg viewBox="0 0 120 120" class="boss-art boss-${model} motion-${m.motion} phase-${phase} ${className}" ${aria}><defs>${m.paint(p)}</defs>${SHADOW}<g class="boss-body">${m.body(u, m)}${face}${extras(m, phase)}</g></svg>`;
}
