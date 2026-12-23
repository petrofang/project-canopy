/** Small landscape vignettes for the places page. */
import type { PlaceRecord } from '../../../nature/Logbook';
import type { EvidenceId, HabitatId } from '../../../nature/types';
import { frond } from './botany';
import { drawEvidence } from './evidence';
import { INK, light, mix, type P, type Pen } from './pen';
import { BARK, LEAF, PINE, broadleaf, brook, conifer, crown, floor, hills, log, stone, trunk, water, woods } from './scene';

/** Places whose defining sight already has a sketch of its own. */
const LANDMARK: Record<string, EvidenceId> = { erratic: 'glacial_erratic', talus: 'talus_slope', beaver: 'beaver_dam', blowdown: 'aligned_deadfalls', summit: 'flag_trees', farm: 'cellar_hole' };

function falls(pen: Pen): void {
  for (const [x, h] of [[30, 150], [70, 172], [338, 168], [376, 146]] as Array<[number, number]>) conifer(pen, x, 188, h, 30);
  for (let row = 0; row < 5; row++) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) stone(pen, 200 + s * (58 + k * 40 + row * 4), 98 + row * 26 + k * 8, 26, 15, '#8f8a7e');
  const sheet = pen.curve([[160, 82], [238, 80], [246, 140], [254, 214], [148, 216], [154, 140]], true);
  pen.wash(sheet, '#dfe6e2', { shade: 0.1, edge: 0.15 });
  pen.detail(() => pen.clip(sheet, () => { for (let i = 0; i < 40; i++) { const x = pen.range(154, 248); pen.ink(pen.curve([[x, pen.range(80, 130)], [x + pen.jit(3), 160], [x + pen.jit(6), pen.range(180, 216)]]), 1.2, i % 3 ? '#6f8f9a' : '#fffdf6', 0.6); } }));
  water(pen, [[96, 214], [200, 206], [306, 214], [344, 250], [280, 286], [120, 286], [58, 250]]);
  pen.detail(() => { for (let i = 0; i < 22; i++) pen.blush(150 + i * 5, 214 + pen.jit(5), 11, 6, '#fffdf6', 0.7); });
  for (const [x, y, s] of [[86, 262, 28], [318, 266, 32], [142, 284, 18]] as Array<[number, number, number]>) stone(pen, x, y, s, s * 0.55);
}

function pool(pen: Pen, bog: boolean): void {
  if (bog) for (let i = 0; i < 13; i++) conifer(pen, 14 + i * 31, 130 + pen.jit(3), pen.range(30, 76), 9);
  else woods(pen, 150, 13);
  floor(pen, (x) => 140 + Math.sin(x * 0.02) * 4, bog ? '#a98a52' : '#a08a62', 60);
  water(pen, [[86, 190], [160, 168], [262, 170], [330, 196], [312, 232], [220, 250], [120, 238]], bog ? '#6f6a58' : '#7f8a7c');
  pen.detail(() => {
    if (bog) for (let i = 0; i < 26; i++) { const x = pen.range(14, 386); const y = pen.range(246, 284); pen.grass(x, y, 6, 20, i % 2 ? '#a08a4a' : '#8f5f44'); }
    else for (let i = 0; i < 5; i++) for (const a of [-2.3, -1.6, -0.9]) frond(pen, [[52, 262], [350, 250], [200, 280], [110, 280], [300, 282]][i] as [number, number], a, 34, LEAF, { pairs: 7, width: 0.26 });
  });
  if (!bog) { trunk(pen, 52, 206, -6, 12); trunk(pen, 352, 212, -6, 14); }
}

function forest(pen: Pen, evergreen: boolean, water_: boolean, ferns: boolean): void {
  woods(pen, 170, 12);
  floor(pen, (x) => 176 + Math.abs(x - 200) * -0.1 + 8, evergreen ? '#8f8a5c' : '#a4905f', 80);
  if (water_) {
    brook(pen, 178);
    for (const [x, y, s] of [[128, 222, 13], [262, 214, 11], [96, 262, 21], [318, 256, 24], [196, 204, 7]] as Array<[number, number, number]>) stone(pen, x, y, s, s * 0.55);
  } else if (!ferns) log(pen, 118, 262, 330, 238, 13, BARK, 0.8);
  const spots = [[44, 196, 12], [104, 186, 8], [300, 188, 9], [356, 204, 14]] as Array<[number, number, number]>;
  for (const [x, y, w] of spots) trunk(pen, x, y, -6, w, evergreen ? '#7d6a5c' : BARK);
  if (evergreen) for (const [x, h] of [[74, 74], [268, 96], [328, 62], [138, 56]] as Array<[number, number]>) conifer(pen, x, 206, h, h * 0.32);
  else for (let i = 0; i < 9; i++) crown(pen, 20 + i * 45, 22 + pen.jit(8), 36, 24, i % 2 ? LEAF : light(LEAF, 0.15), 4);
  if (ferns) pen.detail(() => { for (const [x, y] of [[80, 268], [146, 250], [262, 262], [330, 274], [208, 282]] as Array<[number, number]>) for (const a of [-2.5, -2, -1.5, -1, -0.6]) frond(pen, [x, y], a, 46, a % 1 ? LEAF : light(LEAF, 0.1), { pairs: 9, width: 0.24, bend: (a + 1.57) * 0.6 }); });
}

function field(pen: Pen, stream: boolean): void {
  hills(pen, 116);
  floor(pen, (x) => 118 + Math.sin(x * 0.02) * 4, '#b5ab6a', 20);
  if (stream) brook(pen, 122, '#9a9678');
  for (let i = 0; i < 46; i++) { const x = pen.range(10, 390); const y = pen.range(134, 284); if (stream && Math.abs(x - 206) < (y - 120) * 0.62 + 8) continue; pen.grass(x, y, 5, 8 + (y - 120) * 0.12, i % 3 ? '#8a9150' : '#a89a54'); }
  broadleaf(pen, 340, 160, 82, 32);
  if (stream) for (const [x, y] of [[88, 210], [62, 178], [330, 236]] as Array<[number, number]>) { trunk(pen, x, y, y - 12, 9); pen.fill(pen.ellipse(x, y - 13, 8, 3), '#d6bd8c', 1); pen.outline(pen.ellipse(x, y - 13, 8, 3), 1); }
}

function ridge(pen: Pen): void {
  hills(pen, 150);
  floor(pen, (x) => 196 - ((x - 200) / 200) ** 2 * -30, '#a89a66', 50);
  for (const [x, h] of [[58, 156], [134, 138], [250, 146], [336, 164]] as Array<[number, number]>) broadleaf(pen, x, 214, h, h * 0.3, mix(LEAF, '#8a7a44', 0.25));
  const ledge: P[] = [[150, 228], [210, 212], [300, 216], [360, 240], [330, 268], [200, 272], [140, 254]];
  const p = pen.shape(ledge, '#a8a498', { line: 1.3, shade: 0.4 });
  pen.stipple(p, 70, INK, 0.5, 1.4, 0.35);
}

const BY_HABITAT: Record<HabitatId, (pen: Pen) => void> = {
  stream: (p) => forest(p, false, true, false),
  alder_bank: (p) => field(p, true),
  meadow: (p) => field(p, false),
  old_field: (p) => field(p, false),
  hardwood: (p) => forest(p, false, false, false),
  rich_cove: (p) => forest(p, false, false, true),
  hemlock_ravine: (p) => forest(p, true, true, false),
  oak_ridge: ridge,
  spruce_fir: (p) => forest(p, true, false, false),
  krummholz: (p) => drawEvidence(p, 'flag_trees'),
  alpine: (p) => drawEvidence(p, 'flag_trees'),
  bog: (p) => pool(p, true),
  beaver_pond: (p) => drawEvidence(p, 'beaver_dam'),
  vernal_pool: (p) => pool(p, false),
};

export function drawPlace(pen: Pen, r: PlaceRecord): void {
  if (r.id === 'falls') return falls(pen);
  if (r.id === 'reach') return field(pen, true);
  if (LANDMARK[r.id]) return drawEvidence(pen, LANDMARK[r.id]);
  BY_HABITAT[r.habitats[0] ?? 'hardwood'](pen);
  if (r.habitats.includes('spruce_fir') && r.habitats[0] !== 'spruce_fir') pen.detail(() => conifer(pen, 372, 220, 96, 24, PINE));
}
