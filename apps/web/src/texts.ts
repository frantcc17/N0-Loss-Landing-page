// Mandatory texts (SPEC.md, "Textos obligatorios"). Numbers come from the API rules,
// never written by hand. The interface talks about saving, consistency and reward;
// never about lottery, draws or bets.

import { num, pct } from './dom.js';
import type { Rules } from './api.js';

/** Header of every screen with money. */
export const MONEY_HEADER = 'Demo con dinero de prueba (nEUR) sin valor. No es un producto financiero ni acepta depósitos reales.';

/** Next to every yield figure. */
export const yieldNotice = (rules: Rules): string =>
  `Rendimiento simulado del ${pct(rules.annualYieldBps).replace(' %', '%')} anual. En la realidad es variable y no está garantizado; puedes perder parte de lo ahorrado.`;

export const SLOGAN = 'N0Loss: no pierdas el hábito.';

/** "Cómo funciona". */
export const howItWorksNotice = (rules: Rules): string =>
  `La liga se completa con participantes simulados hasta ${num(rules.participantsPerLeague, 0)}. Tus movimientos se registran en Stellar testnet en una cuenta que gestiona N0Loss por ti.`;

/** The Bote fundador: real money of N0Loss, apart from the demo's test money. */
export const FOUNDER_POT_NOTICE =
  'El Bote fundador es dinero real de N0Loss, aparte de la demo: sale de lo que pagan los anunciantes por los vídeos del reto. ' +
  'Se repartirá en la primera liga real de N0Loss, con sus reglas de constancia y sin azar, y solo podrán optar quienes cumplan el requisito del reto. ' +
  'Los nEUR de la demo siguen sin valor y no se cambian por euros.';

/** Prizes and emblems. */
export const PRIZES_NOTICE = 'Los premios son nEUR de prueba. Los emblemas no son dinero y no se pueden canjear en la demo.';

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

/** Survey questions and options (SPEC.md, "Encuestas"); the stored value is the option key. */
export const SURVEYS: Record<number, { id: string; label: string; options?: [string, string][]; text?: boolean }[]> = {
  1: [
    { id: 'monthly_savings', label: '¿Cuánto ahorras al mes hoy?', options: [['0', 'Nada'], ['1-50', 'Hasta 50 €'], ['51-100', 'De 51 a 100 €'], ['101-300', 'De 101 a 300 €'], ['300+', 'Más de 300 €']] },
    { id: 'saving_purpose', label: '¿Para qué ahorras?', options: [['emergency', 'Un colchón para imprevistos'], ['goal', 'Un objetivo concreto'], ['retirement', 'La jubilación'], ['none', 'Ahora mismo no ahorro'], ['other', 'Otra cosa']] },
  ],
  22: [
    { id: 'custody', label: '¿Quién custodia tu dinero en la demo?', options: [['n0loss', 'N0Loss, en una cuenta de prueba que gestiona por mí'], ['me', 'Yo, en mi propia wallet'], ['bank', 'Mi banco']] },
    { id: 'yield_guaranteed', label: '¿Está garantizado el rendimiento?', options: [['yes', 'Sí'], ['no', 'No']] },
    { id: 'can_lose_savings', label: '¿Puedes perder parte de lo ahorrado?', options: [['yes', 'Sí'], ['no', 'No']] },
  ],
  30: [
    { id: 'recommend_nps', label: '¿Recomendarías N0Loss? (0 = nada, 10 = seguro)', options: Array.from({ length: 11 }, (_, i): [string, string] => [String(i), String(i)]) },
    { id: 'real_deposit_band', label: '¿Cuánto pondrías con dinero real?', options: [['0', 'Nada'], ['1-100', 'Hasta 100 €'], ['101-300', 'De 101 a 300 €'], ['301-1000', 'De 301 a 1.000 €'], ['1000+', 'Más de 1.000 €']] },
    { id: 'why_return', label: '¿Qué te hizo volver cada día?', text: true },
  ],
};
