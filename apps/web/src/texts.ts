// Mandatory texts (SPEC.md, "Textos obligatorios"). Numbers come from the API rules,
// never written by hand. The interface talks about saving, consistency and reward;
// never about lottery, draws or bets.

import { num, pct } from './dom.js';
import { isHabitStars } from './api.js';
import type { QuarterlyRules, Rules, StarsV3 } from './api.js';

/** Header of every screen with money. */
export const MONEY_HEADER = 'Demo con dinero de prueba (nEUR) sin valor. No es un producto financiero ni acepta depósitos reales.';

/** Next to every yield figure. */
export const yieldNotice = (rules: Rules): string =>
  `Rendimiento simulado del ${pct(rules.annualYieldBps).replace(' %', '%')} anual. En la realidad es variable y no está garantizado; puedes perder parte de lo ahorrado.`;

export const SLOGAN = 'N0Loss: no pierdas el hábito.';

/** "Cómo funciona". */
export const howItWorksNotice = (rules: Rules): string =>
  `La liga se completa con participantes simulados hasta ${num(rules.participantsPerLeague, 0)}. Tus movimientos se registran en Stellar testnet en una cuenta que gestiona N0Loss por ti.`;

/**
 * The Premio fundador (internally, founderPot): N0Loss gives it from its own funds, at least once a
 * year. What advertisers pay for the videos is N0Loss's income, not a pot of the participants.
 */
export const FOUNDER_POT_NOTICE =
  'El Premio fundador lo da N0Loss con sus propios fondos, al menos una vez al año, a quienes cumplan el requisito del reto. ' +
  'El importe y las reglas de cada reparto los fija y publica N0Loss antes de repartir, sin azar. ' +
  'Lo que pagan los anunciantes por los vídeos es un ingreso de N0Loss, no un bote de los participantes, y ver vídeos no da ventaja. ' +
  'Los nEUR de la demo siguen sin valor y no se cambian por euros.';

/** Prizes and emblems (v1/v2). */
export const PRIZES_NOTICE = 'Los premios son nEUR de prueba. Los emblemas no son dinero y no se pueden canjear en la demo.';

/** Prizes and stars (v3). */
export const STARS_NOTICE = 'Los premios son nEUR de prueba. Las estrellas no son dinero, no se transfieren y no se pueden canjear en la demo.';

/** The notice of prizes and rewards for the cohort's model. */
export const prizesNotice = (rules: Rules): string => (rules.model === 'quarterly' ? STARS_NOTICE : PRIZES_NOTICE);

/** Star names of params v4 (habit) and v3, in the order they are shown. */
export const STAR_LABELS: Record<string, string> = {
  mesCumplido: 'Mes cumplido',
  racha: 'Racha',
  paciencia: 'Paciencia',
  liston: 'Listón',
  puntoPartida: 'Punto de partida',
  orbita: 'Órbita',
  constelacion: 'Constelación',
  regreso: 'Regreso',
  fundador: 'Fundador',
};

/** The star sources of a cohort's scheme, in display order. */
export const starKeys = (q: QuarterlyRules): string[] =>
  isHabitStars(q.stars) ? ['mesCumplido', 'racha', 'paciencia', 'liston'] : ['puntoPartida', 'orbita', 'constelacion', 'liston', 'regreso', 'fundador'];

/** Artwork of the habit stars (params v4), served by the landing. Stars are round, emblems square. */
export const STAR_IMAGES: Record<string, string> = {
  mesCumplido: '/estrellas/mes-cumplido.svg',
  racha: '/estrellas/racha.svg',
  paciencia: '/estrellas/paciencia.svg',
  liston: '/estrellas/liston.svg',
};

/**
 * Emblems (params v4; `badges` in the code): recognition kept in the savings record, never redeemed.
 * firstMonth and streakN are achievements of the engine; the other two come from GET /demo/state `badges`.
 */
export const BADGES = {
  firstMonth: { label: 'Punto de partida', image: 'punto-de-partida', locked: 'punto-de-partida-bloqueado' },
  streak3: { label: 'Constelación 3', image: 'constelacion-3', locked: 'constelacion-bloqueado' },
  streak6: { label: 'Constelación 6', image: 'constelacion-6', locked: 'constelacion-bloqueado' },
  streak12: { label: 'Constelación 12', image: 'constelacion-12', locked: 'constelacion-bloqueado' },
  fundador: { label: 'Fundador', image: 'fundador', locked: 'fundador-bloqueado' },
  embajador: { label: 'Embajador', image: 'enlace-1', locked: 'enlace-bloqueado' },
} as const;
export type BadgeKey = keyof typeof BADGES;

/** What earns each emblem (params v4), in display order. */
export const badgeRules = (q: QuarterlyRules): [BadgeKey, string][] => [
  ['firstMonth', 'Por cumplir tu primer mes.'],
  ...(['streak3', 'streak6', 'streak12'] as const).map((k): [BadgeKey, string] => [k, `Por llegar a una racha de ${months(Number(k.slice('streak'.length)))}.`]),
  ['fundador', 'Por cumplir tu primer mes en el reto. Es de quienes empezáis N0Loss.'],
  ['embajador', `Cuando alguien que invitaste cumple ${months(q.badges?.embajadorMonths ?? 3)}. Uno por cada persona.`],
];

export const BADGES_NOTICE = 'Los emblemas no son dinero, no se canjean y no se gastan: quedan en tu historial. En N0Loss, algunos te darán acceso a premios exclusivos, que se canjearán con estrellas.';

const pctText = (bps: number): string => pct(bps).replace(' %', '%');
const months = (n: number): string => (n === 1 ? '1 mes' : `${num(n, 0)} meses`);

/** What earns each star, with the amounts of the params. */
export const starRules = (q: QuarterlyRules): [string, string][] => {
  const stars = q.stars;
  if (isHabitStars(stars)) {
    return [
      ['mesCumplido', `${num(stars.mesCumplido, 0)} por cada mes que cumples tu objetivo. En el tope, cuenta el mes si entras o ahorras.`],
      ['racha', `${num(stars.racha.stars, 0)} cada vez que tu racha llega a un múltiplo de ${months(stars.racha.everyMonths)}.`],
      ['paciencia', `${num(stars.paciencia, 0)} cada trimestre que aspiras al premio y todavía no te toca.`],
      ['liston', `${num(stars.liston, 0)} cada trimestre que tu objetivo más bajo supera en un ${pctText(q.listonRaiseBps)} el más alto de los ${months(stars.listonLookbackMonths)} anteriores.`],
    ];
  }
  return starRulesV3(q, stars);
};

const starRulesV3 = (q: QuarterlyRules, stars: StarsV3): [string, string][] => [
  ['puntoPartida', `${num(stars.puntoPartida, 0)} estrellas por tu primer mes cumplido.`],
  ['orbita', `${num(stars.orbita, 0)} por cada mes cumplido del trimestre, al cerrarlo, si ese trimestre no cobras premio. En el tope, cuenta el mes si entras o ahorras.`],
  ['constelacion', stars.constelacion.map(c => `${num(c.stars, 0)} al llegar a ${months(c.months)} de racha`).join(', ') + '.'],
  ['liston', `${num(stars.liston, 0)} cada trimestre que subes tu objetivo un ${pctText(q.listonRaiseBps)} y lo cumples.`],
  ['regreso', `${num(stars.regreso, 0)} al volver a cumplir después de un mes fallido, como mucho una vez cada ${months(stars.regresoEveryMonths)}.`],
  ['fundador', `${num(stars.fundador, 0)} por cumplir tu primer mes en el reto.`],
];

/** How the quarterly league works (v3), for "Cómo funciona". Numbers come from the rules. */
export const quarterlyHowto = (q: QuarterlyRules): string[] => {
  const rungs = q.rungs.map((r, i) => {
    const next = q.rungs[i + 1];
    return `${next ? `de ${r.fromMonths} a ${next.fromMonths - 1}` : `${r.fromMonths} o más`} meses, peso ${num(r.weight, 0)}`;
  });
  return [
    `Cada ${months(q.monthsPerQuarter)} (un trimestre) se reparte la bolsa. Aspiras si cumples tu objetivo todos los meses del trimestre, llevas al menos ${months(q.rungs[0]?.fromMonths ?? 0)} de racha y tienes el mínimo en el Ahorro.`,
    `En la ${q.league.name} cobra cada trimestre el ${pctText(q.league.slotsBps)} de la liga. Las plazas se reparten entre los escalones de racha según cuántos aspirantes hay en cada uno: ${rungs.join('; ')}.`,
    isHabitStars(q.stars)
      ? 'Dentro de tu escalón, cobra primero quien lleva más trimestres sin premio; si empatáis, las personas reales van antes que los participantes simulados. Sin azar: tarde o temprano te toca si sigues cumpliendo.'
      : 'Dentro de tu escalón, cobra primero quien lleva más trimestres sin premio. Sin azar: tarde o temprano te toca si sigues cumpliendo.',
    'Si un mes no cumples, tu racha baja al principio del escalón anterior. No vuelves a cero.',
    isHabitStars(q.stars)
      ? `Si tu objetivo del trimestre supera en un ${pctText(q.listonRaiseBps)} el más alto de los ${months(q.stars.listonLookbackMonths)} anteriores y lo cumples, tu premio pesa un ${pctText(q.listonWeightBps - 10_000)} más.`
      : `Si subes tu objetivo un ${pctText(q.listonRaiseBps)} y lo mantienes todo el trimestre, tu premio pesa un ${pctText(q.listonWeightBps - 10_000)} más.`,
    'Lo que vuelves a ingresar después de una retirada la devuelve primero: no cuenta como ahorro nuevo.',
    q.sponsorBuysSlots ? 'El patrocinador no paga más a los mismos: su aportación añade plazas al premio medio de la liga.' : 'El patrocinador aporta a la bolsa de la liga.',
    'Quien cumple y no cobra suma estrellas. Todos tus meses cumplidos forman tu historial de ahorro.',
  ];
};

export const EMBLEM_LABELS: Record<string, string> = {
  aspirant: 'Aspirante',
  constancy: 'Constancia',
  improvement: 'Mejora',
  streak: 'Racha',
  challenge: 'Reto de calendario',
  achievements: 'Logros',
  comeback: 'Regreso',
};

export const ACHIEVEMENT_LABELS: Record<string, string> = {
  firstMonth: 'Primer mes cumplido',
  streak3: 'Racha de 3 meses',
  streak6: 'Racha de 6 meses',
  streak12: 'Racha de 12 meses',
  firstMaxImprovement: 'Primera mejora máxima',
  firstTier1: 'Primera vez en el nivel 1',
  chainTurn: 'Cobrar tu turno de la cadena',
  chainComplete: 'Terminar una cadena del tope',
};

/** The chain at the cap, explained (params v2). Numbers come from the rules. */
export const chainNotice = (chain: NonNullable<Rules['chain']>): string =>
  `Cuando tu Ahorro llega al tope, entras en una cadena del tope: un grupo de ${chain.size} que, mes a mes, ` +
  `entrega a uno de sus miembros el bote de la cadena, por turnos que cada uno elige al entrar. El bote es la parte de la bolsa que ` +
  'genera el Ahorro del grupo más su parte del patrocinio. Cobras en tu turno si ese día entras y no retiras nada. Si retiras, sales de la cadena. ' +
  `Además sigues en la liga con la regla de mantenimiento: cumples si entras y no retiras, sin puntos de mejora.`;

/** The maintenance rule of the league for those at the cap (params v2). */
export const MAINTENANCE_NOTICE =
  'Tu Ahorro está en el tope: sigues en la liga con la regla de mantenimiento. Cumples cada mes si entras (cobras la nómina) y no retiras nada; ' +
  'sumas constancia y racha, pero no mejora, así que compites por detrás de quien todavía está construyendo su ahorro.';

/**
 * Saver types: a friendly reading of the day-1 answers, not a test. They never change prizes,
 * leagues or rules; the metrics panel uses the stored answer to compare outcomes.
 */
export const SAVER_TYPES: Record<string, { name: string; text: string }> = {
  first: { name: 'Constante', text: 'Apartas primero y gastas después. Tu reto aquí es sostenerlo cuando llegue un imprevisto.' },
  leftover: { name: 'De lo que sobra', text: 'Ahorras si queda algo. Tu reto aquí es darle la vuelta: apartar primero, aunque sea poco.' },
  irregular: { name: 'A rachas', text: 'Sabes ahorrar, pero no todos los meses. Tu reto aquí es encadenar meses, no batir récords.' },
  none: { name: 'En la salida', text: 'Vas a empezar de cero, y es un buen sitio para empezar. Tu reto aquí es cumplir el primer mes.' },
};
export const SAVER_TIPS: Record<string, string> = {
  surprises: 'Habrá un gasto inesperado. Prueba a pagarlo sin tocar el Ahorro.',
  impulse: 'Pasa tu objetivo al Ahorro justo después de cobrar, antes de pensar en gastar.',
  forget: 'Entra siempre a la misma hora, por ejemplo con el café.',
  income: 'Elige el objetivo más bajo que puedas mantener. Cumplir pesa más que la cantidad.',
  nothing: 'Prueba a subir un poco tu objetivo cuando lleves varios meses cumplidos.',
};

export interface SurveyQuestion { id: string; label: string; options?: [string, string][]; text?: boolean }

/**
 * Survey questions and options (SPEC.md, "Encuestas"); the stored value is the option key. Which
 * questions go on which day comes from the API (day 1, the loss day and the last day).
 */
export const SURVEY_QUESTIONS: Record<string, SurveyQuestion> = {
  saving_style: { id: 'saving_style', label: 'Cuando cobras, ¿qué haces con el ahorro?', options: [['first', 'Lo aparto nada más cobrar'], ['leftover', 'Guardo lo que sobra a fin de mes'], ['irregular', 'Unos meses sí y otros no'], ['none', 'De momento no llego a ahorrar']] },
  saving_obstacle: { id: 'saving_obstacle', label: '¿Qué te lo pone más difícil?', options: [['surprises', 'Los imprevistos'], ['impulse', 'Los caprichos'], ['forget', 'Se me olvida'], ['income', 'Mis ingresos no dan para más'], ['nothing', 'Nada, lo llevo bien']] },
  monthly_savings: { id: 'monthly_savings', label: '¿Cuánto ahorras al mes hoy?', options: [['0', 'Nada'], ['1-50', 'Hasta 50 €'], ['51-100', 'De 51 a 100 €'], ['101-300', 'De 101 a 300 €'], ['300+', 'Más de 300 €']] },
  saving_purpose: { id: 'saving_purpose', label: '¿Para qué ahorras?', options: [['emergency', 'Un colchón para imprevistos'], ['goal', 'Un objetivo concreto'], ['retirement', 'La jubilación'], ['none', 'Ahora mismo no ahorro'], ['other', 'Otra cosa']] },
  custody: { id: 'custody', label: '¿Quién custodia tu dinero en la demo?', options: [['n0loss', 'N0Loss, en una cuenta de prueba que gestiona por mí'], ['me', 'Yo, en mi propia wallet'], ['bank', 'Mi banco']] },
  yield_guaranteed: { id: 'yield_guaranteed', label: '¿Está garantizado el rendimiento?', options: [['yes', 'Sí'], ['no', 'No']] },
  can_lose_savings: { id: 'can_lose_savings', label: '¿Puedes perder parte de lo ahorrado?', options: [['yes', 'Sí'], ['no', 'No']] },
  recommend_nps: { id: 'recommend_nps', label: '¿Recomendarías N0Loss? (0 = nada, 10 = seguro)', options: Array.from({ length: 11 }, (_, i): [string, string] => [String(i), String(i)]) },
  real_deposit_band: { id: 'real_deposit_band', label: '¿Cuánto pondrías con dinero real?', options: [['0', 'Nada'], ['1-100', 'Hasta 100 €'], ['101-300', 'De 101 a 300 €'], ['301-1000', 'De 301 a 1.000 €'], ['1000+', 'Más de 1.000 €']] },
  why_return: { id: 'why_return', label: '¿Qué te hizo volver cada día?', text: true },
};
