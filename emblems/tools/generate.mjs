// generate.mjs — Fuente única de los emblemas de N0Loss.
// Edita aquí y ejecuta `node emblems/tools/generate.mjs` desde la raíz del repo.
// Genera:
//   emblems/svg/*.svg        29 SVG (viewBox 0 0 96 96)
//   emblems/src/emblems.ts   catálogo tipado + helpers
//   emblems/preview.html     vista previa a 96, 48 y 32 px, sobre oscuro y claro
//   frontend/emblemas/*.svg  copia servida por la web (/emblemas/…)
//
// Concepto: todos parten del «0» de N0Loss. Contenedor = cuadrado redondeado
// plano (rx 26). Anillo = nivel (se completa, se divide en segmentos o se llena
// de estrellas). Símbolo central + color = categoría. Gris = bloqueado.
// Sin monedas, €, dados, billetes, bronce/plata/oro, ∅, degradados ni brillos.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_SVG = join(ROOT, 'emblems', 'svg');
const OUT_WEB = join(ROOT, 'frontend', 'emblemas');

// ── Colores ────────────────────────────────────────────────────────────────
const FAMILIES = {
  constancia: { tone: '#C8F169', bg: '#1F2C12', label: 'Constancia' },
  racha:      { tone: '#7FE3D0', bg: '#0F2A26', label: 'Racha' },
  comunidad:  { tone: '#FF9EC4', bg: '#2E1622', label: 'Comunidad' },
  progreso:   { tone: '#FFB27A', bg: '#2E1E12', label: 'Progreso' },
  aspirante:  { tone: '#F4F6EF', bg: '#263023', label: 'Aspirante' },
  especial:   { tone: '#C8F169', tone2: '#F4F6EF', bg: '#10160F', label: 'Especiales' },
};
const LOCKED = {
  dark:  { line: '#7D8978', bg: '#141B13', border: '#3A4636' },
  light: { line: '#5A6656', bg: '#E9ECE3', border: '#A9B4A3' },
};

// ── Geometría ──────────────────────────────────────────────────────────────
const C = 48;          // centro
const R = 31;          // radio del anillo (el «0»)
const RING_W = 6;      // grosor del anillo
const TRACK_OPACITY = 0.22;
const pt = (angleDeg, r = R) => {
  const a = (angleDeg - 90) * Math.PI / 180;
  return [+(C + r * Math.cos(a)).toFixed(2), +(C + r * Math.sin(a)).toFixed(2)];
};

const container = (bg, border) =>
  `<rect x="1" y="1" width="94" height="94" rx="26" fill="${bg}"${border ? ` stroke="${border}" stroke-width="2"` : ''}/>`;

// Anillo de fondo + arco que se completa (fracción 0–1). Empieza arriba.
function ringArc(fraction, color, locked) {
  const track = `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${color}" stroke-opacity="${locked ? 0.55 : TRACK_OPACITY}" stroke-width="${locked ? 2 : RING_W}"${locked ? ' stroke-dasharray="3 5"' : ''}/>`;
  if (locked || fraction <= 0) return track;
  const len = Math.round(fraction * 100);
  return track + `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${color}" stroke-width="${RING_W}" stroke-linecap="round" pathLength="100" stroke-dasharray="${len >= 100 ? '100 0' : `${len} 100`}" transform="rotate(-90 ${C} ${C})"/>`;
}

// Anillo dividido en n segmentos; se rellenan los `filled` primeros.
function ringSegments(n, filled, color, locked) {
  const gap = 5;
  const seg = 100 / n;
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const on = !locked && i < filled;
    out += `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${color}" stroke-opacity="${on ? 1 : locked ? 0.55 : TRACK_OPACITY}" stroke-width="${locked ? 2 : RING_W}" stroke-linecap="butt" pathLength="100" stroke-dasharray="${(seg - gap).toFixed(2)} ${(100 - seg + gap).toFixed(2)}" stroke-dashoffset="${(-(i * seg + gap / 2)).toFixed(2)}" transform="rotate(-90 ${C} ${C})"/>`;
  }
  return out;
}

// Anillo de 24 puntos (meses); `filled` estrellas encendidas; `hollow` = índices
// salvados con comodín (estrella hueca).
function ringStars(filled, color, locked, hollow = []) {
  let out = '';
  for (let i = 0; i < 24; i += 1) {
    const [x, y] = pt(i * 15);
    if (hollow.includes(i) && !locked) {
      out += `<circle cx="${x}" cy="${y}" r="2.6" fill="none" stroke="${color}" stroke-width="1.4"/>`;
    } else if (!locked && i < filled) {
      out += `<path d="${star4(x, y, 4.2)}" fill="${color}"/>`;
    } else {
      out += `<circle cx="${x}" cy="${y}" r="1.5" fill="${color}" fill-opacity="${locked ? 0.6 : 0.3}"/>`;
    }
  }
  return out;
}

// Estrella de 4 puntas centrada en (x, y).
function star4(x, y, r) {
  const k = r * 0.32;
  return `M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`;
}

// ── Símbolos centrales (uno por categoría) ────────────────────────────────
const SYMBOLS = {
  // Órbita: núcleo + satélite.
  orbita: (c, locked) => locked
    ? `<circle cx="48" cy="48" r="8" fill="none" stroke="${c}" stroke-width="2"/><circle cx="60" cy="38" r="2.5" fill="none" stroke="${c}" stroke-width="1.6"/>`
    : `<circle cx="48" cy="48" r="8" fill="${c}"/><circle cx="60" cy="38" r="3" fill="${c}"/>`,
  // Ascenso: flecha hacia arriba.
  ascenso: (c, locked) => `<path d="M48 36v24M38 46l10-10 10 10" fill="none" stroke="${c}" stroke-width="${locked ? 2 : 4.5}" stroke-linecap="round" stroke-linejoin="round"/>`,
  // A un paso: peldaño (escalón hacia la meta).
  aUnPaso: (c, locked) => `<path d="M36 58h8v-8h8v-8h8" fill="none" stroke="${c}" stroke-width="${locked ? 2 : 4.5}" stroke-linecap="round" stroke-linejoin="round"/>${locked ? '' : `<circle cx="60" cy="36" r="2.6" fill="${c}"/>`}`,
  // Enlace: dos eslabones.
  enlace: (c, locked) => `<g fill="none" stroke="${c}" stroke-width="${locked ? 2 : 4}" stroke-linecap="round"><rect x="33" y="42" width="18" height="12" rx="6"/><rect x="45" y="42" width="18" height="12" rx="6"/></g>`,
  // Constelación: estrella central.
  constelacion: (c, locked) => locked
    ? `<path d="${star4(48, 48, 10)}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`
    : `<path d="${star4(48, 48, 10)}" fill="${c}"/>`,
  // Punto de partida: punto de salida con marca de inicio.
  puntoDePartida: (c, locked) => locked
    ? `<circle cx="48" cy="48" r="6" fill="none" stroke="${c}" stroke-width="2"/><path d="M48 20v8" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`
    : `<circle cx="48" cy="48" r="6.5" fill="${c}"/><path d="M48 19v9" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`,
  // Salto: arco de salto con aterrizaje más alto.
  salto: (c, locked) => `<path d="M34 58c4-16 20-20 26-10" fill="none" stroke="${c}" stroke-width="${locked ? 2 : 4.5}" stroke-linecap="round"/><path d="M56 42l5 6-7 2" fill="none" stroke="${c}" stroke-width="${locked ? 2 : 4}" stroke-linecap="round" stroke-linejoin="round"/>`,
  // Fundador: piedra angular (rombo con base).
  fundador: (c, locked, c2) => locked
    ? `<path d="M48 35l11 11-11 11-11-11z" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`
    : `<path d="M48 35l11 11-11 11-11-11z" fill="${c}"/><path d="M38 62h20" stroke="${c2}" stroke-width="3" stroke-linecap="round"/>`,
};

function svg({ id, label, body, size = 96, extraDefs = '' }) {
  const safe = label.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="${size}" height="${size}" role="img" aria-label="${safe}"><title>${safe}</title>${extraDefs}${body}</svg>`;
}

// ── Catálogo ───────────────────────────────────────────────────────────────
// kind: mensual (se repite cada mes), hito (único y permanente), especial.
const CATALOG = [];
const add = (e) => CATALOG.push(e);

add({ id: 'orbita-75', group: 'orbita', name: 'Órbita 75 %', family: 'constancia', kind: 'mensual', when: 'Plan de ahorro del mes cumplido al 75 % sin bajar del saldo medio.', draw: l => ringArc(0.75, ...l) , symbol: 'orbita' });
add({ id: 'orbita-100', group: 'orbita', name: 'Órbita 100 %', family: 'constancia', kind: 'mensual', when: 'Plan de ahorro del mes cumplido al 100 % sin bajar del saldo medio.', draw: l => ringArc(1, ...l), symbol: 'orbita' });
add({ id: 'ascenso-10', group: 'ascenso', name: 'Ascenso +10 %', family: 'progreso', kind: 'mensual', when: 'Ahorro neto del mes al menos un 10 % por encima de tu mejor mes de los 3 anteriores, sin retiradas netas en esa ventana.', draw: l => ringArc(0.5, ...l), symbol: 'ascenso' });
add({ id: 'ascenso-25', group: 'ascenso', name: 'Ascenso +25 %', family: 'progreso', kind: 'mensual', when: 'Ahorro neto del mes al menos un 25 % por encima de tu mejor mes de los 3 anteriores, sin retiradas netas en esa ventana.', draw: l => ringArc(1, ...l), symbol: 'ascenso' });
[1, 2, 3].forEach(n => add({ id: `a-un-paso-${n}`, group: 'a-un-paso', name: `A un paso · ${n}`, family: 'aspirante', kind: 'mensual', when: `Quedar en el ${n === 3 ? 'tercio más cercano' : n === 2 ? 'tercio intermedio' : 'tercio más alejado'} de la zona justo detrás de quienes clasifican (tantos puestos como la mitad de quienes clasifican, en tercios).`, draw: l => ringSegments(3, n, ...l), symbol: 'aUnPaso' }));
[
  ['enlace-101', 1, 'Puesto 101 o posterior'],
  ['enlace-11-100', 2, 'Puestos 11 a 100'],
  ['enlace-2-10', 3, 'Puestos 2 a 10'],
  ['enlace-1', 4, 'Primer puesto'],
].forEach(([id, filled, pos]) => add({ id, group: 'enlace', name: `Enlace · ${pos.toLowerCase()}`, family: 'comunidad', kind: 'mensual', when: `${pos} del ranking mensual de invitaciones válidas.`, draw: l => ringSegments(4, filled, ...l), symbol: 'enlace' }));
[3, 6, 12, 24].forEach(n => add({ id: `constelacion-${n}`, group: 'constelacion', name: `Constelación ${n}`, family: 'racha', kind: 'hito', when: `${n} meses seguidos con el plan cumplido (nivel Órbita).`, draw: l => ringStars(n, ...l), symbol: 'constelacion' }));
add({ id: 'constelacion-comodin-ejemplo', group: 'constelacion', name: 'Constelación con comodín (ejemplo)', family: 'racha', kind: 'hito', example: true, noLocked: true, when: 'Ejemplo: racha de 12 meses con un mes salvado por comodín (estrella hueca). Se gana 1 comodín cada 6 meses seguidos a nivel Órbita (máximo 1 guardado); no salva meses con retirada neta.', draw: l => ringStars(12, ...l, [6]), symbol: 'constelacion' });
add({ id: 'punto-de-partida', group: 'punto-de-partida', name: 'Punto de partida', family: 'constancia', kind: 'hito', when: 'Primer mes completo ahorrando.', draw: l => ringArc(1, ...l), symbol: 'puntoDePartida' });
add({ id: 'salto', group: 'salto', name: 'Salto', family: 'progreso', kind: 'hito', when: 'Subir de liga por primera vez. Hay uno por liga y su nombre aparece debajo del emblema.', draw: l => ringArc(1, ...l), symbol: 'salto' });
add({ id: 'fundador', group: 'fundador', name: 'Fundador', family: 'especial', kind: 'especial', when: 'Cerrar tu primer periodo en testnet o en la beta. Número de edición por orden de llegada en cada fase, desde 0001; se asigna una vez y no se reutiliza.', draw: l => doubleRing(...l), symbol: 'fundador' });
add({ id: 'fundador-edicion-ejemplo', group: 'fundador', name: 'Fundador · edición 0042 (ejemplo)', family: 'especial', kind: 'especial', example: true, noLocked: true, when: 'Ejemplo con número de edición. Úsalo a 96 px o más.', custom: () => fundadorEdicion('0042', 'BETA', '-ejemplo') });
add({ id: 'temporada-plantilla', group: 'temporada', name: 'Temporada (plantilla)', family: 'especial', kind: 'especial', example: true, noLocked: true, when: 'Reservado para campañas con patrocinador.', custom: () => temporadaPlantilla() });
add({ id: 'temporada-reto-testnet', group: 'temporada', name: 'Temporada · Reto de testnet', family: 'especial', kind: 'especial', when: 'Completar el reto de testnet de 30 días cumpliendo tu objetivo al menos 20 días.', custom: locked => temporadaReto(locked) });

function doubleRing(color, locked) {
  if (locked) return ringArc(0, color, true);
  const f = FAMILIES.especial;
  return `<circle cx="48" cy="48" r="${R}" fill="none" stroke="${f.tone}" stroke-width="4"/><circle cx="48" cy="48" r="${R - 7}" fill="none" stroke="${f.tone2}" stroke-width="1.5" stroke-opacity="0.7"/>`;
}

function fundadorEdicion(edition, phase, idSuffix = '', size = 96) {
  const f = FAMILIES.especial;
  const pathId = `fundador-arco${idSuffix}`;
  const defs = `<defs><path id="${pathId}" d="M 48 48 m -36 0 a 36 36 0 1 1 72 0 a 36 36 0 1 1 -72 0"/></defs>`;
  const body = container(f.bg) +
    `<circle cx="48" cy="48" r="${R - 6}" fill="none" stroke="${f.tone}" stroke-width="3"/>` +
    `<text font-family="'Space Grotesk', Inter, sans-serif" font-size="8.5" font-weight="700" letter-spacing="1.6" fill="${f.tone2}"><textPath href="#${pathId}" startOffset="25%" text-anchor="middle">FUNDADOR · ${phase}</textPath></text>` +
    // Piedra angular más pequeña y elevada para dejar sitio al número dentro del anillo.
    `<path d="M48 31l9 9-9 9-9-9z" fill="${f.tone}"/>` +
    `<text x="48" y="63" text-anchor="middle" font-family="'Space Grotesk', Inter, sans-serif" font-size="9.5" font-weight="700" fill="${f.tone2}">Nº ${edition}</text>`;
  return svg({ id: 'fundador-edicion', label: `Fundador ${phase}, edición ${edition}`, body, size, extraDefs: defs });
}

function temporadaPlantilla() {
  const f = FAMILIES.especial;
  const body = container(f.bg) +
    `<circle cx="48" cy="48" r="${R}" fill="none" stroke="${f.tone}" stroke-width="3" stroke-dasharray="2 4" stroke-linecap="round"/>` +
    `<rect x="30" y="38" width="36" height="20" rx="6" fill="none" stroke="${f.tone2}" stroke-width="1.5" stroke-dasharray="3 3"/>` +
    `<text x="48" y="51" text-anchor="middle" font-family="Inter, sans-serif" font-size="7.5" font-weight="600" fill="${f.tone2}">MARCA</text>` +
    `<text x="48" y="72" text-anchor="middle" font-family="'Space Grotesk', Inter, sans-serif" font-size="7" font-weight="700" letter-spacing="1.2" fill="${f.tone}">TEMPORADA</text>`;
  return svg({ id: 'temporada', label: 'Temporada (plantilla de campaña)', body });
}

// Temporada del reto de testnet: 30 marcas en el anillo (una por día) y «30» en el centro.
function temporadaReto(locked = false) {
  const f = FAMILIES.especial;
  const lk = LOCKED.dark;
  const tone = locked ? lk.line : f.tone;
  const tone2 = locked ? lk.line : f.tone2;
  let ticks = '';
  for (let i = 0; i < 30; i += 1) {
    const [x1, y1] = pt(i * 12, R - 3);
    const [x2, y2] = pt(i * 12, R + 3);
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${tone}" stroke-width="${locked ? 1.2 : 2.2}" stroke-linecap="round"${locked ? ' stroke-opacity="0.7"' : ''}/>`;
  }
  const number = locked
    ? `<text x="48" y="54" text-anchor="middle" font-family="'Space Grotesk', Inter, sans-serif" font-size="22" font-weight="700" fill="none" stroke="${tone2}" stroke-width="1">30</text>`
    : `<text x="48" y="54" text-anchor="middle" font-family="'Space Grotesk', Inter, sans-serif" font-size="22" font-weight="700" fill="${tone2}">30</text>`;
  const body = (locked ? container(lk.bg, lk.border) : container(f.bg)) + ticks + number +
    `<text x="48" y="66" text-anchor="middle" font-family="Inter, sans-serif" font-size="6.5" font-weight="700" letter-spacing="1.4" fill="${tone}">TESTNET</text>`;
  const label = locked ? 'Temporada · Reto de testnet (aún no conseguido)' : 'Temporada · Reto de testnet';
  return svg({ id: 'temporada-reto', label, body });
}

function renderEmblem(e, { locked = false, palette = 'dark', size = 96 } = {}) {
  if (e.custom) return e.custom(locked);
  const fam = FAMILIES[e.family];
  const lk = LOCKED[palette];
  const color = locked ? lk.line : fam.tone;
  const body = (locked ? container(lk.bg, lk.border) : container(fam.bg)) +
    e.draw([color, locked]) +
    SYMBOLS[e.symbol](color, locked, fam.tone2 || fam.tone);
  return svg({ id: e.id, label: locked ? `${e.name} (aún no conseguido)` : e.name, body, size });
}

// ── Salida ─────────────────────────────────────────────────────────────────
// Una variante bloqueada por emblema (grupo), con la geometría del nivel más bajo.
const lockedGroups = [];
for (const e of CATALOG) {
  if (e.noLocked || lockedGroups.some(g => g.group === e.group)) continue;
  lockedGroups.push(e);
}

rmSync(OUT_SVG, { recursive: true, force: true });
rmSync(OUT_WEB, { recursive: true, force: true });
mkdirSync(OUT_SVG, { recursive: true });
mkdirSync(OUT_WEB, { recursive: true });
const files = {};
for (const e of CATALOG) files[`${e.id}.svg`] = renderEmblem(e);
for (const e of lockedGroups) files[`${e.group}-bloqueado.svg`] = renderEmblem(e, { locked: true });
for (const [name, content] of Object.entries(files)) {
  writeFileSync(join(OUT_SVG, name), content + '\n');
  writeFileSync(join(OUT_WEB, name), content + '\n');
}

// emblems.ts — catálogo tipado + helpers (SVG embebidos, sin dependencias).
const ids = CATALOG.map(e => e.id);
const lockedIds = lockedGroups.map(e => `${e.group}-bloqueado`);
const ts = `// GENERADO por emblems/tools/generate.mjs — no editar a mano.
export type EmblemFamily = ${Object.keys(FAMILIES).map(k => `'${k}'`).join(' | ')};
export type EmblemKind = 'mensual' | 'hito' | 'especial';
export type EmblemId = ${ids.map(i => `'${i}'`).join('\n  | ')};
export type LockedEmblemId = ${lockedIds.map(i => `'${i}'`).join(' | ')};

export interface Emblem {
  id: EmblemId;
  group: string;
  name: string;
  family: EmblemFamily;
  kind: EmblemKind;
  /** Cuándo se consigue. */
  when: string;
  /** Solo ilustrativo (no se concede). */
  example: boolean;
  lockedId: LockedEmblemId | null;
}

export const EMBLEM_COLORS = ${JSON.stringify(FAMILIES, null, 2)} as const;
export const EMBLEM_LOCKED_COLORS = ${JSON.stringify(LOCKED, null, 2)} as const;

export const EMBLEMS: Record<EmblemId, Emblem> = ${JSON.stringify(Object.fromEntries(CATALOG.map(e => [e.id, {
  id: e.id, group: e.group, name: e.name, family: e.family, kind: e.kind, when: e.when, example: Boolean(e.example),
  lockedId: e.noLocked ? null : `${e.group}-bloqueado`,
}])), null, 2)};

const SVG: Record<EmblemId | LockedEmblemId, string> = ${JSON.stringify(Object.fromEntries(Object.entries(files).map(([n, c]) => [n.replace('.svg', ''), c])), null, 2)};

/** SVG inline del emblema (o de su variante bloqueada) al tamaño indicado. */
export function emblemSvg(id: EmblemId | LockedEmblemId, size = 96): string {
  return SVG[id].replace(/width="\\d+" height="\\d+"/, \`width="\${size}" height="\${size}"\`);
}

/** Variante bloqueada en paleta clara (para pantallas claras). */
export function lockedLightSvg(id: LockedEmblemId, size = 96): string {
  const d = EMBLEM_LOCKED_COLORS.dark, l = EMBLEM_LOCKED_COLORS.light;
  return emblemSvg(id, size).split(d.line).join(l.line).split(d.bg).join(l.bg).split(d.border).join(l.border);
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** Fundador con número de edición. Úsalo a 96 px o más; por debajo, 'fundador'.
 *  Si pintas varios inline en la misma página, pasa un idSuffix único (el textPath usa un id). */
export function fundadorEdicionSvg(edition: string, phase: string, idSuffix = '', size = 160): string {
  return SVG['fundador-edicion-ejemplo']
    .split('fundador-arco-ejemplo').join(\`fundador-arco\${esc(idSuffix)}\`)
    .split('Nº 0042').join(\`Nº \${esc(edition)}\`)
    .split('FUNDADOR · BETA').join(\`FUNDADOR · \${esc(phase)}\`)
    .split('edición 0042').join(\`edición \${esc(edition)}\`)
    .split('Fundador BETA').join(\`Fundador \${esc(phase)}\`)
    .replace(/width="\\d+" height="\\d+"/, \`width="\${size}" height="\${size}"\`);
}

/** Nivel de Órbita según el % del plan cumplido (null si no llega al 75 %). */
export const orbitaId = (pct: number): EmblemId | null => (pct >= 100 ? 'orbita-100' : pct >= 75 ? 'orbita-75' : null);
/** Nivel de Ascenso según la mejora frente al mejor de los 3 meses anteriores (null si < 10 %). Exige no tener retiradas netas en esa ventana. */
export const ascensoId = (pct: number): EmblemId | null => (pct >= 25 ? 'ascenso-25' : pct >= 10 ? 'ascenso-10' : null);
/** A un paso según el tercio (3 = el más cercano a clasificar). */
export const aUnPasoId = (tercio: 1 | 2 | 3): EmblemId => \`a-un-paso-\${tercio}\` as EmblemId;
/** Nivel de Enlace según el puesto en el ranking mensual de invitaciones válidas. */
export const enlaceId = (position: number): EmblemId =>
  position <= 1 ? 'enlace-1' : position <= 10 ? 'enlace-2-10' : position <= 100 ? 'enlace-11-100' : 'enlace-101';
/** Constelación más alta alcanzada con una racha de n meses (null si < 3). */
export const constelacionId = (months: number): EmblemId | null =>
  months >= 24 ? 'constelacion-24' : months >= 12 ? 'constelacion-12' : months >= 6 ? 'constelacion-6' : months >= 3 ? 'constelacion-3' : null;
`;
mkdirSync(join(ROOT, 'emblems', 'src'), { recursive: true });
writeFileSync(join(ROOT, 'emblems', 'src', 'emblems.ts'), ts);

// preview.html
// Cada copia inline necesita un id propio para el textPath del Fundador.
let copy = 0;
const cell = (name, content) => `<figure><div class="row">${[96, 48, 32].map(s => {
  copy += 1;
  const sized = content.replace(/width="\d+" height="\d+"/, `width="${s}" height="${s}"`)
    .split('fundador-arco-ejemplo').join(`fundador-arco-p${copy}`);
  return `<span style="width:${s}px;height:${s}px">${sized}</span>`;
}).join('')}</div><figcaption>${name}</figcaption></figure>`;
const all = () => Object.entries(files).map(([n, c]) => cell(n.replace('.svg', ''), c)).join('\n');
const preview = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Emblemas N0Loss · vista previa</title>
<style>
:root{--bg:#10160F;--fg:#F4F6EF;--muted:#9AA595}
body{margin:0;font-family:Inter,system-ui,sans-serif;background:var(--bg);color:var(--fg)}
h1{font-size:20px;margin:24px 16px 4px}p{margin:0 16px 16px;color:var(--muted);font-size:14px}
section{padding:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px}
section.light{background:#F4F6EF;color:#10160F}
figure{margin:0}.row{display:flex;align-items:flex-end;gap:12px}figcaption{font-size:12px;margin-top:6px;font-family:ui-monospace,monospace}
</style></head><body>
<h1>Emblemas N0Loss</h1><p>${Object.keys(files).length} SVG a 96, 48 y 32 px. Generado por emblems/tools/generate.mjs.</p>
<section>${all()}</section>
<section class="light">${all()}</section>
</body></html>
`;
writeFileSync(join(ROOT, 'emblems', 'preview.html'), preview);
console.log(`${Object.keys(files).length} SVG generados (${CATALOG.length} emblemas + ${lockedGroups.length} bloqueados).`);
