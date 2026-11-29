// Desenhos dos chefões (SVG feito à mão, sem imagens externas).
// Cada modelo tem um corpo e um "rosto" que muda com a fase da luta:
//   full = deboche · hurt = bravo · weak = assustado · dead = derrotado
// Funções puras: devolvem texto SVG (dá para reaproveitar no Android).

const SHADOW = '<ellipse class="boss-shadow" cx="60" cy="108" rx="38" ry="5" fill="#000" opacity=".14"/>';

export const BOSS_MODELS = {
  slime: {
    motion: 'hop',
    name: 'Slime da parcela', desc: 'Pequeno, mas gruda', lair: ['#d9f2cc', '#1f3d18'],
    body: `<path d="M20 100 Q18 60 40 42 Q60 26 80 42 Q102 60 100 100 Z" fill="#6cc24a"/>
      <path d="M28 98 Q28 66 44 52" stroke="#9be07a" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="86" cy="92" r="4" fill="#9be07a"/><circle cx="30" cy="84" r="2.5" fill="#4f9a33"/>
      <rect x="51" y="29" width="18" height="11" rx="2" fill="#f2b84b"/><path d="M54 33 H66 M54 36 H62" stroke="#8a5a00" stroke-width="1.4"/>`,
    faces: [{ eyes: [[47, 66], [73, 66]], r: 9, mouth: [60, 85, 24] }],
    ink: '#1d2b12', patch: [80, 52], sweat: [30, 58],
  },
  goblin: {
    motion: 'walk',
    name: 'Goblin dos juros', desc: 'Cobra juros sobre juros', lair: ['#e6efd8', '#22301a'],
    body: `<g class="part ear-l"><path d="M20 44 L36 58 L30 36 Z" fill="#5aa04a"/></g><g class="part ear-r"><path d="M100 44 L84 58 L90 36 Z" fill="#5aa04a"/></g>
      <rect x="40" y="78" width="40" height="26" rx="9" fill="#7a4a2a"/><path d="M40 90 H80" stroke="#5c3418" stroke-width="3"/>
      <ellipse cx="60" cy="58" rx="28" ry="24" fill="#7cc35e"/><path d="M56 62 Q60 66 64 62" stroke="#4f8a3a" stroke-width="2" fill="none"/>
      <circle cx="90" cy="86" r="11" fill="#f2b84b" stroke="#b97d12" stroke-width="2"/>
      <path d="M85 92 L95 80" stroke="#7a4d00" stroke-width="2"/><circle cx="86" cy="82" r="2" fill="#7a4d00"/><circle cx="94" cy="90" r="2" fill="#7a4d00"/>`,
    faces: [{ eyes: [[50, 54], [70, 54]], r: 6.5, mouth: [60, 72, 22], eyeFill: '#fff3a0' }],
    ink: '#2b1a0a', patch: [76, 44], sweat: [36, 46],
  },
  polvo: {
    motion: 'fly',
    name: 'Polvo do consignado', desc: 'Agarra o salário', lair: ['#ece2fb', '#2a1d42'],
    body: `<g class="part tentacles"><path d="M30 76 Q18 96 30 104 M42 80 Q36 100 48 106 M60 82 Q58 100 64 108 M78 80 Q86 98 76 106 M90 76 Q104 92 94 104" stroke="#8a5cc9" stroke-width="7" fill="none" stroke-linecap="round"/></g>
      <ellipse cx="60" cy="52" rx="34" ry="32" fill="#a67ce0"/>
      <circle cx="40" cy="32" r="4" fill="#c4a6ef"/><circle cx="80" cy="30" r="3" fill="#c4a6ef"/><circle cx="86" cy="44" r="2.5" fill="#c4a6ef"/>
      <rect x="84" y="88" width="24" height="15" rx="2" fill="#e8f4e8" stroke="#5a8a5a"/><path d="M89 95.5 H103" stroke="#2d5a2d" stroke-width="2"/>`,
    faces: [{ eyes: [[47, 52], [73, 52]], r: 9, mouth: [60, 70, 22] }],
    ink: '#2a1347', patch: [36, 40], sweat: [88, 34],
  },
  fantasma: {
    motion: 'float',
    name: 'Fantasma do cheque especial', desc: 'Aparece sem avisar', lair: ['#e3e8f4', '#1b2135'],
    body: `<path d="M30 98 L30 52 Q30 20 60 20 Q90 20 90 52 L90 98 L82 90 L74 98 L66 90 L58 98 L50 90 L42 98 L36 92 Z" fill="#eef2fb" stroke="#aab4cc" stroke-width="2"/>
      <g class="part arm-l"><path d="M22 62 Q26 70 32 66" stroke="#aab4cc" stroke-width="3" fill="none" stroke-linecap="round"/></g>
      <g class="part arm-r"><path d="M98 62 Q94 70 88 66" stroke="#aab4cc" stroke-width="3" fill="none" stroke-linecap="round"/></g>
      <path d="M40 30 Q46 24 52 28" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    faces: [{ eyes: [[49, 50], [71, 50]], r: 7.5, mouth: [60, 72, 18], style: 'hollow' }],
    ink: '#2a3352', patch: [74, 34], sweat: [34, 44],
  },
  golem: {
    motion: 'stomp',
    name: 'Golem do financiamento', desc: 'Lento, enorme e pesado', lair: ['#ece9e2', '#262420'],
    body: `<g class="part arm-l"><rect x="24" y="50" width="20" height="40" rx="6" fill="#8d8a82"/></g><g class="part arm-r"><rect x="76" y="50" width="20" height="40" rx="6" fill="#8d8a82"/></g>
      <rect x="38" y="44" width="44" height="50" rx="8" fill="#a8a59c"/>
      <g class="part leg-l"><rect x="40" y="90" width="14" height="16" rx="3" fill="#77746c"/></g><g class="part leg-r"><rect x="66" y="90" width="14" height="16" rx="3" fill="#77746c"/></g>
      <path d="M40 30 L60 13 L80 30 Z" fill="#c25b3a"/><rect x="44" y="30" width="32" height="16" fill="#d9c3a0"/><rect x="56" y="35" width="8" height="11" fill="#7a4a2a"/>
      <rect x="47" y="34" width="6" height="5" fill="#8fc3e8"/><rect x="67" y="34" width="6" height="5" fill="#8fc3e8"/>
      <path d="M44 84 L50 78 M74 52 L70 58" stroke="#77746c" stroke-width="2"/>`,
    faces: [{ eyes: [[52, 62], [68, 62]], r: 4.8, mouth: [60, 76, 18], style: 'glow', eyeFill: '#f2b84b' }],
    ink: '#3f3d38', patch: [72, 82], sweat: [40, 56],
  },
  dragao: {
    motion: 'fly',
    name: 'Dragão do rotativo', desc: 'O mais caro de todos', lair: ['#fbe1dc', '#3a1418'],
    body: `<g class="part wing-l"><path d="M18 52 Q6 28 30 32 Q26 46 38 54 Z" fill="#b8323f"/></g><g class="part wing-r"><path d="M102 52 Q114 28 90 32 Q94 46 82 54 Z" fill="#b8323f"/></g>
      <g class="part tail"><path d="M84 96 Q104 98 106 84 Q104 92 92 90" fill="#b8323f"/></g>
      <path d="M38 104 Q30 70 44 54 Q60 40 76 54 Q90 70 82 104 Z" fill="#e0505f"/>
      <path d="M46 102 Q50 80 60 78 Q70 80 74 102 Z" fill="#f7c27a"/><path d="M50 88 H70 M48 95 H72" stroke="#e0a85a" stroke-width="2"/>
      <ellipse cx="60" cy="46" rx="22" ry="18" fill="#e0505f"/>
      <path d="M44 30 L48 40 M76 30 L72 40" stroke="#f7e3b0" stroke-width="4" stroke-linecap="round"/>
      <circle cx="55" cy="56" r="1.4" fill="#7a1820"/><circle cx="65" cy="56" r="1.4" fill="#7a1820"/>`,
    faces: [{ eyes: [[51, 47], [69, 47]], r: 4.6, mouth: [60, 61, 16], eyeFill: '#ffd23f', slit: true }],
    ink: '#3a0d12', patch: [70, 70], sweat: [40, 36],
  },
  caveira: {
    motion: 'float',
    name: 'Caveira da multa', desc: 'Nasce do atraso', lair: ['#f1ece0', '#2a251c'],
    body: `<path d="M60 18 Q88 18 88 48 Q88 62 80 68 L80 80 L40 80 L40 68 Q32 62 32 48 Q32 18 60 18 Z" fill="#f2eee3" stroke="#bdb59f" stroke-width="2"/>
      <path d="M56 64 L60 58 L64 64 Z" fill="#2a2620"/>
      <path d="M44 80 L44 88 M52 80 L52 90 M60 80 L60 90 M68 80 L68 90 M76 80 L76 88" stroke="#bdb59f" stroke-width="3"/>
      <path d="M42 92 L78 92" stroke="#f2eee3" stroke-width="6" stroke-linecap="round"/>
      <path d="M74 26 L70 34 L74 38" stroke="#bdb59f" stroke-width="1.6" fill="none"/>`,
    faces: [{ eyes: [[48, 48], [72, 48]], r: 8.5, mouth: null, style: 'hollow', pupil: '#ff5d73' }],
    ink: '#2a2620', patch: [44, 30], sweat: [86, 40],
  },
  hidra: {
    motion: 'sway',
    name: 'Hidra dos boletos', desc: 'Corta uma conta, nascem duas', lair: ['#d8f1ea', '#12302a'],
    body: `<path d="M34 104 Q32 82 60 78 Q88 82 86 104 Z" fill="#2f8f7a"/>
      <path d="M50 82 Q34 64 26 42" stroke="#3aa88f" stroke-width="12" fill="none" stroke-linecap="round"/>
      <path d="M60 80 Q60 56 60 32" stroke="#3aa88f" stroke-width="12" fill="none" stroke-linecap="round"/>
      <path d="M70 82 Q86 64 94 42" stroke="#3aa88f" stroke-width="12" fill="none" stroke-linecap="round"/>
      <circle cx="26" cy="36" r="12" fill="#4cc3a6"/><circle cx="60" cy="26" r="12" fill="#4cc3a6"/><circle cx="94" cy="36" r="12" fill="#4cc3a6"/>
      <rect x="44" y="88" width="32" height="11" rx="2" fill="#fff" opacity=".9"/>
      <path d="M47 90 V97 M50 90 V97 M52 90 V97 M56 90 V97 M58 90 V97 M62 90 V97 M65 90 V97 M69 90 V97 M72 90 V97" stroke="#0f2b25" stroke-width="1"/>`,
    faces: [
      { eyes: [[22, 34], [30, 34]], r: 3.4, mouth: [26, 42, 8] },
      { eyes: [[56, 24], [64, 24]], r: 3.4, mouth: [60, 32, 8] },
      { eyes: [[90, 34], [98, 34]], r: 3.4, mouth: [94, 42, 8] },
    ],
    ink: '#0f2b25', patch: [72, 92], sweat: [44, 20],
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
    return `<ellipse cx="${x}" cy="${y}" rx="${f(r * 0.8)}" ry="${r}" fill="${ink}"/><circle cx="${f(px)}" cy="${f(y + (phase === 'weak' ? r * 0.2 : 0))}" r="${f(pr)}" fill="${pc}"/>`;
  }
  if (style === 'glow') {
    const ry = phase === 'hurt' ? r * 0.5 : phase === 'weak' ? r * 0.7 : r;
    const op = phase === 'weak' ? 0.6 : 1;
    return `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f(ry)}" fill="${face.eyeFill || '#f2b84b'}" opacity="${op}"/>`;
  }
  const white = face.eyeFill || '#ffffff';
  const pr = phase === 'weak' ? r * 0.28 : r * 0.48;
  const dx = phase === 'full' ? r * 0.32 : 0;
  const dy = phase === 'hurt' ? r * 0.12 : 0;
  const pupil = face.slit
    ? `<ellipse cx="${f(x + dx)}" cy="${f(y + dy)}" rx="${f(r * 0.18)}" ry="${f(r * 0.75)}" fill="${ink}"/>`
    : `<circle cx="${f(x + dx)}" cy="${f(y + dy)}" r="${f(pr)}" fill="${ink}"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${white}"/>${pupil}`;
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

function mouth([cx, cy, w], phase, ink) {
  const h = w / 2;
  const sw = f(Math.max(1.8, w * 0.12));
  if (phase === 'full') {
    return `<path d="M${f(cx - h)} ${cy} Q${cx} ${f(cy + w * 0.4)} ${f(cx + h)} ${f(cy - w * 0.14)}" stroke="${ink}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`;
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
      + (fc.mouth ? mouth(fc.mouth, phase, m.ink) : '');
  }).join('');
  const aria = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 120 120" class="boss-art boss-${model} motion-${m.motion} phase-${phase} ${className}" ${aria}>${SHADOW}<g class="boss-body">${m.body}${face}${extras(m, phase)}</g></svg>`;
}
