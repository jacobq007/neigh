// Flat illustrations standing in for photos in the sample data: rooms for the
// homes, objects for the second-hand things, and shop covers. Real listings
// always use real photos; these only exist so a fresh database looks alive.

const W = 800;
const H = 600;

const PALETTES = [
  { wall: '#EFE6DA', floor: '#D8C3A5', a: '#C8664B', b: '#6E8B74', sky: '#CFE3EA', wood: '#A77B55', ink: '#3B3530' },
  { wall: '#E7ECE6', floor: '#C9B79C', a: '#3F6E8C', b: '#D9A441', sky: '#DCEBF0', wood: '#8C6A4A', ink: '#2F3437' },
  { wall: '#F1E9E1', floor: '#CDB8A0', a: '#8B5E83', b: '#5E8C7A', sky: '#E4EEF2', wood: '#9A7152', ink: '#352F35' },
  { wall: '#E9E4F0', floor: '#C7B9A6', a: '#D0784A', b: '#4F7A6B', sky: '#D6E6EE', wood: '#94704E', ink: '#302C33' },
  { wall: '#F3ECDD', floor: '#D2BE9C', a: '#5C7F5A', b: '#C45A4A', sky: '#DAE9EC', wood: '#A0764F', ink: '#33302A' },
];

const shadow = (cx, cy, rx, ry = rx * 0.14) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity=".12"/>`;
const light = `<linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;

function frame(p, body, { floor = 440 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>${light}</defs>
<rect width="${W}" height="${H}" fill="${p.wall}"/>
<rect y="${floor}" width="${W}" height="${H - floor}" fill="${p.floor}"/>
<rect y="${floor}" width="${W}" height="6" fill="#000" opacity=".06"/>
${body}
<rect width="${W}" height="${H}" fill="url(#l)"/>
</svg>`;
}

function windowAt(p, x, y, w, h) {
  return `<rect x="${x - 10}" y="${y - 10}" width="${w + 20}" height="${h + 20}" rx="6" fill="#fff" opacity=".85"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${p.sky}"/>
<circle cx="${x + w * 0.72}" cy="${y + h * 0.3}" r="${w * 0.1}" fill="#fff" opacity=".8"/>
<path d="M${x} ${y + h * 0.78} q${w * 0.25} -${h * 0.18} ${w * 0.5} 0 t${w * 0.5} 0 V${y + h} H${x}z" fill="${p.b}" opacity=".45"/>
<rect x="${x + w / 2 - 3}" y="${y}" width="6" height="${h}" fill="#fff" opacity=".9"/>
<rect x="${x}" y="${y + h / 2 - 3}" width="${w}" height="6" fill="#fff" opacity=".9"/>
<polygon points="${x},${y + h} ${x + w},${y + h} ${x + w + 120},${H} ${x - 60},${H}" fill="#fff" opacity=".12"/>`;
}

function plant(p, x, y, s = 1) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
<ellipse cx="0" cy="-70" rx="22" ry="48" fill="${p.b}" transform="rotate(-25)"/>
<ellipse cx="6" cy="-80" rx="20" ry="52" fill="${p.b}" opacity=".85" transform="rotate(18)"/>
<ellipse cx="0" cy="-60" rx="16" ry="40" fill="${p.b}" opacity=".7"/>
<path d="M-30 -20 H30 L22 30 H-22z" fill="${p.a}"/>
</g>`;
}

const SCENES = {
  living: (p) =>
    frame(p, `${windowAt(p, 480, 90, 210, 220)}
<ellipse cx="300" cy="500" rx="240" ry="40" fill="${p.a}" opacity=".25"/>
${shadow(270, 440, 190)}
<rect x="100" y="270" width="340" height="90" rx="26" fill="${p.a}"/>
<rect x="110" y="330" width="320" height="90" rx="18" fill="${p.a}"/>
<rect x="120" y="340" width="150" height="46" rx="12" fill="#fff" opacity=".12"/>
<rect x="274" y="340" width="150" height="46" rx="12" fill="#fff" opacity=".12"/>
<rect x="80" y="300" width="50" height="120" rx="20" fill="${p.a}" style="filter:brightness(.9)"/>
<rect x="410" y="300" width="50" height="120" rx="20" fill="${p.a}"/>
<rect x="120" y="420" width="10" height="24" fill="${p.ink}"/><rect x="410" y="420" width="10" height="24" fill="${p.ink}"/>
<line x1="740" y1="440" x2="740" y2="250" stroke="${p.ink}" stroke-width="5"/>
<path d="M705 250 h70 l-14 -50 h-42z" fill="${p.b}"/>
${plant(p, 60, 440, 0.9)}`),

  bedroom: (p) =>
    frame(p, `${windowAt(p, 90, 90, 190, 200)}
${shadow(500, 470, 260)}
<rect x="300" y="200" width="400" height="170" rx="18" fill="${p.wood}"/>
<rect x="280" y="330" width="440" height="120" rx="16" fill="#fff"/>
<rect x="280" y="380" width="440" height="80" rx="14" fill="${p.a}"/>
<rect x="320" y="290" width="150" height="60" rx="24" fill="#fff" stroke="#000" stroke-opacity=".06"/>
<rect x="520" y="290" width="150" height="60" rx="24" fill="#fff" stroke="#000" stroke-opacity=".06"/>
<rect x="290" y="450" width="14" height="30" fill="${p.ink}"/><rect x="696" y="450" width="14" height="30" fill="${p.ink}"/>
<rect x="190" y="360" width="80" height="90" rx="8" fill="${p.wood}"/>
<rect x="200" y="395" width="60" height="6" rx="3" fill="#000" opacity=".15"/>
<line x1="230" y1="360" x2="230" y2="310" stroke="${p.ink}" stroke-width="4"/>
<path d="M205 312 h50 l-10 -34 h-30z" fill="${p.b}"/>`),

  kitchen: (p) =>
    frame(p, `${windowAt(p, 300, 80, 200, 150)}
<rect x="40" y="70" width="230" height="130" rx="8" fill="${p.b}"/>
<rect x="530" y="70" width="230" height="130" rx="8" fill="${p.b}"/>
<line x1="155" y1="70" x2="155" y2="200" stroke="#fff" stroke-opacity=".4" stroke-width="3"/>
<line x1="645" y1="70" x2="645" y2="200" stroke="#fff" stroke-opacity=".4" stroke-width="3"/>
<rect x="30" y="300" width="740" height="18" rx="4" fill="#f7f4ef"/>
<rect x="40" y="318" width="720" height="130" fill="${p.b}"/>
${[0, 1, 2, 3, 4].map((i) => `<line x1="${40 + 144 * i}" y1="318" x2="${40 + 144 * i}" y2="448" stroke="#fff" stroke-opacity=".35" stroke-width="3"/><rect x="${100 + 144 * i}" y="340" width="24" height="5" rx="2" fill="#fff" opacity=".7"/>`).join('')}
<rect x="520" y="284" width="160" height="16" rx="4" fill="${p.ink}"/>
<circle cx="560" cy="284" r="14" fill="${p.ink}"/><circle cx="640" cy="284" r="14" fill="${p.ink}"/>
<path d="M540 270 q20 -40 40 0z" fill="${p.a}"/><rect x="535" y="268" width="50" height="10" rx="4" fill="${p.a}"/>
<rect x="120" y="250" width="40" height="50" rx="6" fill="${p.a}" opacity=".9"/>
<rect x="170" y="262" width="30" height="38" rx="6" fill="${p.wood}"/>`, { floor: 448 }),

  balcony: (p) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>${light}<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky}"/><stop offset="1" stop-color="#FBEBD6"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#s)"/>
<circle cx="600" cy="170" r="54" fill="#fff" opacity=".7"/>
<path d="M0 360 h60 v-80 h50 v50 h40 v-110 h70 v140 h40 v-60 h60 v80 h50 v-130 h80 v120 h40 v-70 h60 v90 h60 v-50 h90 V420 H0z" fill="${p.b}" opacity=".35"/>
<rect y="420" width="${W}" height="180" fill="${p.floor}"/>
<rect y="330" width="${W}" height="10" fill="${p.ink}" opacity=".8"/>
${Array.from({ length: 21 }, (_, i) => `<rect x="${i * 40 + 8}" y="340" width="5" height="90" fill="${p.ink}" opacity=".7"/>`).join('')}
${plant(p, 110, 470, 1.1)}${plant(p, 700, 480, 0.8)}
<rect width="${W}" height="${H}" fill="url(#l)"/>
</svg>`,

  bath: (p) =>
    frame(p, `<g opacity=".35">${Array.from({ length: 10 }, (_, i) => `<line x1="0" y1="${i * 48}" x2="${W}" y2="${i * 48}" stroke="#fff" stroke-width="3"/>`).join('')}${Array.from({ length: 17 }, (_, i) => `<line x1="${i * 50}" y1="0" x2="${i * 50}" y2="440" stroke="#fff" stroke-width="3"/>`).join('')}</g>
<rect x="300" y="70" width="200" height="170" rx="90" fill="${p.sky}" stroke="#fff" stroke-width="10"/>
<rect x="270" y="290" width="260" height="36" rx="18" fill="#fff"/>
<path d="M290 326 h220 l-30 70 h-160z" fill="#fff" opacity=".9"/>
<rect x="385" y="396" width="30" height="50" fill="#fff" opacity=".8"/>
<path d="M392 290 v-26 h36" stroke="${p.ink}" stroke-width="8" fill="none" stroke-linecap="round"/>
<rect x="600" y="220" width="16" height="140" rx="8" fill="${p.a}"/>
<rect x="560" y="210" width="96" height="14" rx="7" fill="${p.ink}"/>`),

  building: (p) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>${light}</defs>
<rect width="${W}" height="${H}" fill="${p.sky}"/>
<circle cx="130" cy="110" r="46" fill="#fff" opacity=".8"/>
<rect x="220" y="80" width="360" height="460" fill="${p.wall}"/>
<rect x="220" y="80" width="360" height="24" fill="${p.a}"/>
${[0, 1, 2, 3, 4].map((r) => [0, 1, 2].map((c) => `<rect x="${250 + c * 112}" y="${130 + r * 80}" width="72" height="52" rx="4" fill="${p.sky}" stroke="#fff" stroke-width="5"/><rect x="${244 + c * 112}" y="${184 + r * 80}" width="84" height="8" fill="${p.ink}" opacity=".5"/>`).join('')).join('')}
<rect x="370" y="470" width="60" height="70" fill="${p.wood}"/>
<rect y="540" width="${W}" height="60" fill="${p.floor}"/>
<circle cx="680" cy="400" r="80" fill="${p.b}"/><circle cx="640" cy="440" r="60" fill="${p.b}" opacity=".85"/>
<rect x="672" y="450" width="16" height="90" fill="${p.wood}"/>
<circle cx="110" cy="450" r="60" fill="${p.b}" opacity=".9"/><rect x="102" y="470" width="14" height="70" fill="${p.wood}"/>
<rect width="${W}" height="${H}" fill="url(#l)"/>
</svg>`,

  room: (p) =>
    frame(p, `${windowAt(p, 520, 80, 180, 190)}
${shadow(230, 470, 170)}
<rect x="60" y="340" width="330" height="80" rx="14" fill="#fff"/>
<rect x="60" y="380" width="330" height="60" rx="12" fill="${p.a}"/>
<rect x="70" y="300" width="110" height="50" rx="20" fill="#fff" stroke="#000" stroke-opacity=".06"/>
<rect x="60" y="250" width="16" height="200" rx="6" fill="${p.wood}"/>
<rect x="480" y="330" width="240" height="16" rx="4" fill="${p.wood}"/>
<rect x="490" y="346" width="12" height="100" fill="${p.wood}"/><rect x="698" y="346" width="12" height="100" fill="${p.wood}"/>
<rect x="560" y="270" width="80" height="56" rx="6" fill="${p.ink}"/><rect x="590" y="326" width="20" height="6" fill="${p.ink}"/>
<rect x="540" y="380" width="70" height="70" rx="12" fill="${p.b}"/>`),

  shopspace: (p) =>
    frame(p, `<rect x="120" y="60" width="560" height="80" rx="8" fill="${p.a}"/>
<rect x="160" y="88" width="300" height="24" rx="12" fill="#fff" opacity=".85"/>
<rect x="140" y="160" width="520" height="290" fill="${p.ink}" opacity=".85"/>
${Array.from({ length: 14 }, (_, i) => `<rect x="140" y="${170 + i * 20}" width="520" height="4" fill="#fff" opacity=".18"/>`).join('')}
<rect x="380" y="420" width="40" height="10" rx="4" fill="#fff" opacity=".6"/>`, { floor: 450 }),

  // ── Things ────────────────────────────────────────────────────────
  table: (p) =>
    frame(p, `${shadow(400, 470, 230)}
<rect x="170" y="250" width="460" height="24" rx="6" fill="${p.wood}"/>
<rect x="190" y="274" width="20" height="196" fill="${p.wood}"/><rect x="590" y="274" width="20" height="196" fill="${p.wood}"/>
<rect x="440" y="274" width="150" height="80" fill="${p.wood}" style="filter:brightness(.9)"/>
<rect x="495" y="306" width="40" height="8" rx="4" fill="#fff" opacity=".6"/>
<path d="M250 250 v-110 l60 -30" stroke="${p.ink}" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M290 96 l60 20 l-18 34 l-58 -24z" fill="${p.a}"/>
<rect x="360" y="218" width="90" height="32" rx="3" fill="${p.b}"/><rect x="368" y="198" width="80" height="20" rx="3" fill="${p.a}" opacity=".8"/>`),

  cycle: (p) =>
    frame(p, `${shadow(400, 470, 250)}
<g fill="none" stroke="${p.ink}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
<circle cx="230" cy="380" r="95"/><circle cx="570" cy="380" r="95"/>
<path d="M230 380 L330 250 H520 L570 380 M330 250 L410 380 L520 250 M410 380 H230" stroke="${p.a}"/>
<path d="M320 220 h40 M520 250 l-20 -50 h50"/>
</g>
<circle cx="410" cy="380" r="18" fill="${p.ink}"/>
<g stroke="${p.ink}" stroke-opacity=".35" stroke-width="2">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="230" y1="380" x2="${230 + 90 * Math.cos(a)}" y2="${380 + 90 * Math.sin(a)}"/><line x1="570" y1="380" x2="${570 + 90 * Math.cos(a)}" y2="${380 + 90 * Math.sin(a)}"/>`; }).join('')}</g>`, { floor: 470 }),

  boxes: (p) =>
    frame(p, `${shadow(400, 470, 260)}
${[[150, 300, 200, 160], [360, 250, 240, 210], [230, 170, 160, 130], [610, 340, 130, 120]].map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#C9A06B"/><rect x="${x + w / 2 - 14}" y="${y}" width="28" height="${h}" fill="#E8D3A8" opacity=".8"/><rect x="${x}" y="${y}" width="${w}" height="10" fill="#000" opacity=".08"/>`).join('')}`),

  books: (p) =>
    frame(p, `${shadow(400, 470, 220)}
${[[220, 390, 360, 40, p.a], [240, 350, 330, 40, p.b], [210, 310, 350, 40, p.wood], [250, 270, 300, 40, p.ink], [230, 230, 320, 40, p.a]].map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${c}"/><rect x="${x + w - 30}" y="${y + 6}" width="20" height="${h - 12}" fill="#fff" opacity=".7"/>`).join('')}`),

  cot: (p) =>
    frame(p, `${shadow(400, 470, 250)}
<rect x="170" y="200" width="460" height="16" rx="8" fill="${p.wood}"/>
<rect x="170" y="370" width="460" height="16" rx="8" fill="${p.wood}"/>
${Array.from({ length: 12 }, (_, i) => `<rect x="${184 + i * 38}" y="216" width="10" height="154" fill="${p.wood}"/>`).join('')}
<rect x="160" y="180" width="22" height="290" rx="8" fill="${p.wood}"/><rect x="618" y="180" width="22" height="290" rx="8" fill="${p.wood}"/>
<rect x="190" y="340" width="420" height="30" rx="10" fill="#fff"/>
<circle cx="520" cy="130" r="22" fill="${p.a}"/><circle cx="470" cy="150" r="16" fill="${p.b}"/><line x1="400" y1="80" x2="520" y2="108" stroke="${p.ink}" stroke-width="3"/>`),

  mixer: (p) =>
    frame(p, `${shadow(400, 470, 150)}
<rect x="300" y="340" width="200" height="130" rx="28" fill="#F5F2EE"/>
<circle cx="400" cy="410" r="26" fill="${p.a}"/><rect x="396" y="390" width="8" height="22" rx="4" fill="#fff"/>
<path d="M320 340 L340 150 H460 L480 340z" fill="${p.sky}" opacity=".85" stroke="#fff" stroke-width="6"/>
<rect x="330" y="130" width="140" height="26" rx="10" fill="${p.ink}"/>
<path d="M480 200 q60 20 0 110" stroke="${p.ink}" stroke-width="12" fill="none"/>`),

  guitar: (p) =>
    frame(p, `${shadow(400, 490, 160)}
<g transform="rotate(-18 400 300)">
<rect x="385" y="40" width="30" height="260" fill="${p.wood}" style="filter:brightness(.7)"/>
<rect x="375" y="20" width="50" height="50" rx="8" fill="${p.ink}"/>
<path d="M400 250 c-90 0 -110 70 -80 110 c-60 30 -40 150 80 150 c120 0 140 -120 80 -150 c30 -40 10 -110 -80 -110z" fill="${p.a}"/>
<circle cx="400" cy="360" r="34" fill="${p.ink}"/>
<rect x="360" y="430" width="80" height="14" rx="4" fill="${p.ink}"/>
${[0, 1, 2, 3, 4, 5].map((i) => `<line x1="${391 + i * 3.6}" y1="40" x2="${391 + i * 3.6}" y2="437" stroke="#fff" stroke-opacity=".7" stroke-width="1.2"/>`).join('')}
</g>`, { floor: 480 }),

  chair: (p) =>
    frame(p, `${shadow(400, 480, 160)}
<rect x="300" y="110" width="200" height="190" rx="40" fill="${p.ink}"/>
<rect x="290" y="300" width="220" height="50" rx="22" fill="${p.ink}"/>
<rect x="392" y="350" width="16" height="70" fill="#9aa0a6"/>
<path d="M300 440 L400 420 L500 440 M400 420 L400 450 M330 460 L400 420 L470 460" stroke="#9aa0a6" stroke-width="10" stroke-linecap="round"/>
<rect x="270" y="250" width="30" height="80" rx="12" fill="${p.ink}" opacity=".85"/><rect x="500" y="250" width="30" height="80" rx="12" fill="${p.ink}" opacity=".85"/>`, { floor: 460 }),

  lens: (p) =>
    frame(p, `${shadow(400, 470, 160)}
<rect x="280" y="220" width="240" height="220" rx="30" fill="${p.ink}"/>
<rect x="280" y="260" width="240" height="18" fill="#fff" opacity=".12"/><rect x="280" y="330" width="240" height="40" fill="#000" opacity=".25"/>
<ellipse cx="400" cy="220" rx="120" ry="40" fill="#1d1f22"/>
<ellipse cx="400" cy="220" rx="80" ry="26" fill="${p.a}" opacity=".7"/><ellipse cx="380" cy="214" rx="24" ry="8" fill="#fff" opacity=".6"/>`),

  choli: (p) =>
    frame(p, `<line x1="400" y1="60" x2="400" y2="100" stroke="${p.ink}" stroke-width="4"/>
<path d="M340 100 h120 l30 90 h-180z" fill="${p.b}"/>
<path d="M310 190 h180 l120 290 h-420z" fill="${p.a}"/>
${Array.from({ length: 8 }, (_, i) => `<circle cx="${230 + i * 48}" cy="440" r="8" fill="#F4D35E"/>`).join('')}
${Array.from({ length: 5 }, (_, i) => `<circle cx="${320 + i * 40}" cy="300" r="6" fill="#fff" opacity=".8"/>`).join('')}`, { floor: 500 }),

  shelf: (p) =>
    frame(p, `${shadow(400, 470, 180)}
<rect x="260" y="80" width="280" height="390" rx="6" fill="${p.wood}"/>
${[0, 1, 2].map((i) => `<rect x="276" y="${96 + i * 124}" width="248" height="108" fill="${p.wall}" style="filter:brightness(.92)"/>`).join('')}
${[p.a, p.b, p.ink, p.a, p.b].map((c, i) => `<rect x="${290 + i * 22}" y="${130}" width="18" height="74" fill="${c}"/>`).join('')}
${plant(p, 470, 452, 0.6)}`),

  // ── Shop covers ───────────────────────────────────────────────────
  chai: (p) =>
    frame(p, `${shadow(400, 470, 280)}
<path d="M250 250 h160 l-20 200 h-120z" fill="#C0C4C8"/><path d="M410 290 q60 10 40 70" stroke="#C0C4C8" stroke-width="14" fill="none"/>
<path d="M250 260 l-60 -40" stroke="#C0C4C8" stroke-width="16" stroke-linecap="round"/>
<rect x="240" y="236" width="180" height="24" rx="10" fill="#9DA3A8"/>
${[480, 560, 640].map((x) => `<path d="M${x} 360 h56 l-8 100 h-40z" fill="#fff" opacity=".7"/><path d="M${x + 4} 380 h48 l-6 76 h-36z" fill="#C8894F"/>`).join('')}
<path d="M300 200 q20 -30 0 -60 q-20 -30 0 -60" stroke="#fff" stroke-width="8" fill="none" opacity=".7" stroke-linecap="round"/>`),

  bakery: (p) =>
    frame(p, `<rect x="120" y="360" width="560" height="20" rx="6" fill="${p.wood}"/>
${shadow(400, 470, 250)}
<ellipse cx="260" cy="340" rx="110" ry="60" fill="#C68B4E"/><path d="M190 320 q30 -20 60 0 M240 310 q30 -20 60 0 M290 320 q30 -20 50 -4" stroke="#F2D5A8" stroke-width="8" fill="none"/>
<ellipse cx="500" cy="330" rx="130" ry="70" fill="#B97941"/><path d="M420 330 h160" stroke="#F2D5A8" stroke-width="10" stroke-linecap="round"/>
${[0, 1, 2].map((i) => `<circle cx="${300 + i * 110}" cy="440" r="36" fill="#D9A066"/><circle cx="${290 + i * 110}" cy="432" r="6" fill="#5A3A22"/><circle cx="${312 + i * 110}" cy="450" r="5" fill="#5A3A22"/>`).join('')}`, { floor: 380 }),

  cafe: (p) =>
    frame(p, `${shadow(400, 470, 240)}
<path d="M230 250 h150 l-18 210 h-114z" fill="#fff" opacity=".6"/><path d="M236 290 h138 l-14 166 h-110z" fill="#6B4430"/>
<rect x="240" y="300" width="130" height="20" fill="#E9D8C4" opacity=".7"/>
<rect x="300" y="170" width="10" height="120" fill="${p.a}" transform="rotate(12 305 230)"/>
<path d="M450 340 h160 v80 a40 40 0 0 1 -40 40 h-80 a40 40 0 0 1 -40 -40z" fill="#fff"/>
<path d="M610 360 q50 10 0 60" stroke="#fff" stroke-width="12" fill="none"/>
<ellipse cx="530" cy="340" rx="80" ry="12" fill="#8B5A3C"/>`),

  tools: (p) =>
    frame(p, `${shadow(400, 470, 250)}
<g fill="none" stroke="${p.ink}" stroke-width="12" stroke-linecap="round"><circle cx="300" cy="330" r="110"/><circle cx="300" cy="330" r="20"/></g>
<rect x="470" y="200" width="30" height="230" rx="10" fill="${p.a}" transform="rotate(20 485 315)"/>
<path d="M560 200 l40 40 l-120 160 l-30 -30z" fill="#9DA3A8"/>
<circle cx="600" cy="220" r="30" fill="none" stroke="#9DA3A8" stroke-width="14"/>`),

  tailor: (p) =>
    frame(p, `${shadow(400, 470, 250)}
${[[230, p.a], [330, p.b], [430, '#F4D35E'], [530, p.ink]].map(([x, c]) => `<rect x="${x - 30}" y="300" width="60" height="140" rx="8" fill="${p.wood}"/><rect x="${x - 26}" y="316" width="52" height="108" rx="6" fill="${c}"/>`).join('')}
<path d="M600 220 L700 420 M700 220 L600 420" stroke="#9DA3A8" stroke-width="12" stroke-linecap="round"/>
<circle cx="600" cy="200" r="26" fill="none" stroke="${p.a}" stroke-width="10"/><circle cx="700" cy="200" r="26" fill="none" stroke="${p.a}" stroke-width="10"/>
<path d="M120 460 q200 -60 560 0" stroke="${p.a}" stroke-width="4" fill="none" stroke-dasharray="10 8"/>`),

  yoga: (p) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>${light}<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBE3C8"/><stop offset="1" stop-color="${p.wall}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#s)"/>
<circle cx="400" cy="300" r="110" fill="#F4B860" opacity=".8"/>
<rect y="400" width="${W}" height="200" fill="${p.floor}"/>
<path d="M150 440 h500 l40 50 h-580z" fill="${p.b}"/>
<rect x="640" y="380" width="60" height="80" rx="30" fill="${p.a}"/>
${plant(p, 110, 420, 0.9)}
<rect width="${W}" height="${H}" fill="url(#l)"/>
</svg>`,
};

// Returns an SVG string for a scene, coloured by palette number.
export function sampleArt(scene, palette = 0) {
  const draw = SCENES[scene] || SCENES.living;
  return draw(PALETTES[palette % PALETTES.length]);
}
