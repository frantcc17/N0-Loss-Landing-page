// Demo web app (SPEC.md, "Pantallas de la web"): picks the screen from the API state and
// renders it. Every figure comes from the API; the control group never sees the league.

import { ApiError } from './api.js';
import type { Api, ChainView, DayResult, DemoState, LeagueRow, LeagueView, QuarterLeagueView, QuarterlyRules, Rules } from './api.js';
import { h, nEUR, num, parseNEUR, pct } from './dom.js';
import type { EventQueue } from './events.js';
import { adDots, confetti, countdownRing, dayTrack, progressRing, savingsJar } from './widgets.js';
import { adManagerPlayer } from './ads.js';
import type { AdPlayer } from './ads.js';
import {
  ACHIEVEMENT_LABELS, EMBLEM_LABELS, FOUNDER_POT_NOTICE, MAINTENANCE_NOTICE, MONEY_HEADER, PRIZES_NOTICE, SLOGAN, STAR_LABELS, STARS_NOTICE, SURVEYS, chainNotice,
  howItWorksNotice, prizesNotice, quarterlyHowto, starRules, yieldNotice,
} from './texts.js';

export interface AppDeps {
  api: Api;
  events: EventQueue;
  /** Waits `ms` milliseconds (tests replace it to run the 30 days quickly). */
  wait: (ms: number) => Promise<void>;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Origin of the site, for the personal invitation link. */
  origin: string;
  /** Login page that returns to the demo afterwards. */
  loginUrl: string;
  /** Real rewarded ads; by default built from the rules (Ad Manager), tests inject a fake. */
  adPlayer?: (config: { unitPath: string; cmpPublisherId: string | null }) => AdPlayer;
  /** UTM parameters of the visit, stored when the demo starts. */
  utm?: { source?: string; campaign?: string };
}

type Tab = 'today' | 'league' | 'emblems' | 'invite' | 'howto';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const BPS = 10_000;

export class DemoApp {
  private state: DemoState | null = null;
  private tab: Tab = 'today';
  private notice: { text: string; error: boolean } | null = null;
  /** Which form of the money card is open: save or withdraw. */
  private moneyMode: 'deposit' | 'withdraw' = 'deposit';
  /** Last value shown of each figure, so a changed one can pulse. */
  private readonly lastFigures = new Map<string, string>();
  private readonly seen = new Set<string>();
  private sessionTracked = false;
  private inflight = 0;

  constructor(private readonly root: HTMLElement, private readonly deps: AppDeps) {}

  /** Marks the root as busy while operations run (data-busy), so tests and styles can follow them. */
  private async busy<T>(work: () => Promise<T>): Promise<T> {
    this.inflight += 1;
    this.root.dataset.busy = 'true';
    try {
      return await work();
    } finally {
      this.inflight -= 1;
      if (this.inflight === 0) this.root.dataset.busy = 'false';
    }
  }

  /** Loads the state and shows the right screen. */
  refresh(): Promise<void> {
    return this.busy(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      this.state = await this.deps.api.state();
    } catch (err) {
      this.state = null;
      if (err instanceof ApiError && err.status === 401) return this.show(this.loginScreen());
      if (err instanceof ApiError && err.code === 'no_demo') return this.show(this.welcomeScreen());
      if (err instanceof ApiError && err.code === 'closing') return this.show(this.closingScreen());
      return this.show(this.errorScreen(err));
    }
    const s = this.state;
    if (!this.sessionTracked) {
      this.sessionTracked = true;
      this.deps.events.track('session_started', { day: s.day });
    }
    const lossDay = s.rules.shocks.find(x => x.type === 'vault_loss')?.day ?? 0;
    if (s.pendingSurveys.includes(1)) return this.show(this.surveyScreen(1));
    if (s.pendingSurveys.includes(lossDay)) return this.show(await this.lossScreen(lossDay));
    if (s.finished) return this.show(await this.finalScreen());
    const lastClosed = s.day - 1;
    if (s.group === 'league' && lastClosed >= 1 && !this.wasSeen(`result-${lastClosed}`)) return this.show(await this.resultScreen(lastClosed));
    return this.show(await this.mainScreen());
  }

  // ------------------------------------------------------------------ plumbing

  private show(screen: HTMLElement): void {
    this.root.replaceChildren(screen);
  }

  private key(name: string): string {
    return `n0loss-reto:${this.state?.cohortSeq ?? 0}:${name}`;
  }

  private wasSeen(name: string): boolean {
    return this.seen.has(this.key(name)) || this.deps.storage?.getItem(this.key(name)) === '1';
  }

  private markSeen(name: string): void {
    this.seen.add(this.key(name));
    try {
      this.deps.storage?.setItem(this.key(name), '1');
    } catch {
      // Private mode or blocked storage: the in-memory set is enough for this visit.
    }
  }

  /** Runs an operation, shows its message and reloads the state. */
  private act(operation: () => Promise<string | null>): Promise<void> {
    return this.busy(() => this.runOperation(operation));
  }

  private async runOperation(operation: () => Promise<string | null>): Promise<void> {
    try {
      const message = await operation();
      this.notice = message ? { text: message, error: false } : null;
    } catch (err) {
      this.notice = { text: err instanceof ApiError ? err.message : 'No se ha podido completar la operación. Inténtalo de nuevo.', error: true };
    }
    await this.deps.events.flush();
    await this.load();
  }

  private frame(screenId: string, withMoney: boolean, ...content: (Node | null | false)[]): HTMLElement {
    const notice = this.notice;
    this.notice = null;
    return h('main', { class: 'reto', 'data-screen': screenId },
      withMoney ? h('p', { class: 'money-header', role: 'note' }, MONEY_HEADER) : null,
      notice ? h('p', { class: notice.error ? 'notice notice-error' : 'notice', role: 'status' }, notice.text) : null,
      ...content.filter((c): c is Node => Boolean(c)),
      h('p', { class: 'slogan' }, SLOGAN),
    );
  }

  private button(label: string, action: string, onClick: () => void, kind: 'primary' | 'secondary' = 'primary', disabled = false): HTMLButtonElement {
    return h('button', { type: 'button', class: `btn btn-${kind}`, 'data-action': action, disabled, onclick: () => onClick() }, label);
  }

  private monthLabel(day: number): string {
    return MONTHS[(day - 1) % MONTHS.length] ?? '';
  }

  // ------------------------------------------------------------------ simple screens

  private loginScreen(): HTMLElement {
    return this.frame('login', false,
      h('h1', {}, 'El reto de 30 días'),
      h('p', {}, 'Inicia sesión con tu cuenta de N0Loss para empezar o seguir con el reto.'),
      h('a', { class: 'btn btn-primary', href: this.deps.loginUrl, 'data-action': 'login' }, 'Iniciar sesión'),
    );
  }

  private closingScreen(): HTMLElement {
    return this.frame('closing', false,
      h('h1', {}, 'Cerrando el mes'),
      h('p', {}, 'Estamos calculando los resultados del día. Vuelve en unos minutos.'),
      this.button('Volver a intentarlo', 'retry', () => void this.refresh()),
    );
  }

  private errorScreen(err: unknown): HTMLElement {
    return this.frame('error', false,
      h('h1', {}, 'No hemos podido cargar la demo'),
      h('p', {}, err instanceof ApiError ? err.message : 'Comprueba tu conexión e inténtalo de nuevo.'),
      this.button('Volver a intentarlo', 'retry', () => void this.refresh()),
    );
  }

  private welcomeScreen(): HTMLElement {
    const objective = h('input', { type: 'text', inputmode: 'decimal', name: 'objective', value: '30', 'aria-describedby': 'objective-help' });
    const consent = h('input', { type: 'checkbox', name: 'consent' });
    return this.frame('welcome', true,
      h('h1', {}, 'El reto de 30 días'),
      h('p', {}, 'Cada día real es un mes de ahorro. Cobras una nómina de prueba, decides cuánto ahorrar y ves cómo crece tu hábito durante 30 meses simulados.'),
      h('p', {}, 'Usamos dinero de prueba (nEUR): no tiene valor y no puedes perder dinero real.'),
      h('label', { class: 'field' }, 'Tu objetivo de ahorro al mes (nEUR)', objective),
      h('p', { id: 'objective-help', class: 'help' }, 'Puedes subirlo cuando quieras. Si lo bajas, el cambio cuenta desde el día siguiente.'),
      h('label', { class: 'check' }, consent, ' Acepto que se registren métricas de uso anónimas para mejorar N0Loss. La demo funciona igual si no lo aceptas.'),
      this.button('Empezar el reto', 'start', () => {
        const cents = parseNEUR(objective.value);
        if (cents === null) {
          this.notice = { text: 'Escribe un objetivo válido, por ejemplo 30.', error: true };
          void this.refresh();
          return;
        }
        void this.act(async () => {
          await this.deps.api.start(cents, consent.checked, this.deps.utm);
          return '¡Empieza el reto! Hoy es tu mes de enero.';
        });
      }),
    );
  }

  private surveyScreen(day: number): HTMLElement {
    const questions = SURVEYS[day] ?? [];
    const fields = new Map<string, HTMLSelectElement | HTMLTextAreaElement>();
    const items = questions.map(q => {
      const control = q.text
        ? h('textarea', { name: q.id, rows: 3 })
        : h('select', { name: q.id }, h('option', { value: '' }, 'Elige una respuesta'), ...(q.options ?? []).map(([value, label]) => h('option', { value }, label)));
      fields.set(q.id, control);
      return h('label', { class: 'field' }, q.label, control);
    });
    return this.frame(`survey-${day}`, false,
      h('h1', {}, day === 1 ? 'Antes de empezar' : 'Una pregunta rápida'),
      h('p', {}, 'Tus respuestas nos ayudan a mejorar N0Loss.'),
      ...items,
      this.button('Enviar respuestas', 'survey-submit', () => {
        const answers: Record<string, string> = {};
        for (const [id, control] of fields) if (control.value.trim()) answers[id] = control.value.trim();
        if (Object.keys(answers).length === 0) {
          this.notice = { text: 'Responde al menos una pregunta.', error: true };
          void this.refresh();
          return;
        }
        void this.act(async () => {
          await this.deps.api.survey(day, answers);
          return 'Gracias por tus respuestas.';
        });
      }),
    );
  }

  private async lossScreen(lossDay: number): Promise<HTMLElement> {
    const s = this.requireState();
    const [before, after] = await Promise.all([this.deps.api.results(lossDay - 1), this.deps.api.results(lossDay)]);
    this.deps.events.track('loss_viewed', { day: lossDay });
    const lossBps = s.rules.shocks.find(x => x.type === 'vault_loss')?.bps ?? 0;
    return this.frame('loss', true,
      h('h1', {}, 'La estrategia ha perdido valor'),
      h('p', {}, `Al cierre del día ${lossDay}, la estrategia donde está el Ahorro de tu grupo ha perdido un ${pct(lossBps)} de su valor. Es una pérdida simulada para que veas cómo funciona el riesgo.`),
      h('dl', { class: 'figures' },
        h('dt', {}, 'Tu Ahorro antes'), h('dd', {}, nEUR(Math.floor(before.savingsCents))),
        h('dt', {}, 'Tu Ahorro ahora'), h('dd', {}, nEUR(Math.floor(after.savingsCents))),
      ),
      h('p', {}, 'El Ahorro entra en modo pérdida: todo lo que se genere se queda en el Ahorro hasta recuperar el valor máximo anterior. Mientras tanto no se reparte nada a la bolsa de la liga ni a N0Loss.'),
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
      this.surveyScreen(lossDay),
    );
  }

  private requireState(): DemoState {
    if (!this.state) throw new Error('State not loaded');
    return this.state;
  }

  // ------------------------------------------------------------------ result of the month (league)

  private async resultScreen(day: number): Promise<HTMLElement> {
    const s = this.requireState();
    const r = await this.deps.api.results(day);
    if (s.rules.quarterly) return this.quarterResultScreen(day, r, s.rules.quarterly);
    const emblems = Object.entries(r.emblems ?? {}).filter(([, v]) => Number(v) > 0);
    const total = emblems.reduce((sum, [, v]) => sum + Number(v), 0);
    if (total > 0) this.deps.events.track('emblem_earned', { day, emblems: Math.round(total * 100) / 100 });
    for (const a of r.achievements ?? []) this.deps.events.track('achievement_earned', { day, achievement: a });
    return this.frame('result', true,
      h('h1', {}, `Resultado de ${this.monthLabel(day)} (día ${day})`),
      h('p', {}, r.complied ? 'Cumpliste tu objetivo.' : 'Este mes no llegaste a tu objetivo.'),
      r.points ? h('dl', { class: 'figures' },
        h('dt', {}, 'Constancia'), h('dd', {}, num(r.points.constancy)),
        h('dt', {}, 'Mejora'), h('dd', {}, num(r.points.improvement)),
        h('dt', {}, 'Racha'), h('dd', {}, num(r.points.streak)),
        h('dt', {}, 'Total'), h('dd', {}, `${num(r.points.total)} de 100`),
        h('dt', {}, 'Puesto'), h('dd', {}, r.rank ? `${r.rank}` : 'Sin clasificar'),
        h('dt', {}, 'Nivel'), h('dd', {}, r.tier ? `${r.tier}` : '—'),
      ) : null,
      r.chain ? h('section', { class: 'card chain' },
        h('h2', {}, `Cadena del tope · mes ${r.chain.month} de ${r.chain.months}`),
        r.chain.payoutCents > 0
          ? h('p', {}, `Era tu turno y has cobrado el bote: ${nEUR(r.chain.payoutCents)}.`)
          : r.chain.left ? h('p', {}, 'Saliste de la cadena al retirar.')
            : r.chain.turn === r.chain.month ? h('p', {}, 'Era tu turno, pero no lo cobraste: el bote pasa al mes siguiente.')
              : h('p', {}, r.chain.turn !== null ? `Tu turno es el mes ${r.chain.turn}.` : 'Tu turno se asigna en el primer cierre de la cadena.'),
      ) : null,
      (r.prizeCents ?? 0) > 0 ? h('section', { class: 'card prize' }, h('h2', {}, `Premio: ${nEUR(r.prizeCents ?? 0)}`)) : null,
      this.claimSection(day, r, s.rules),
      emblems.length ? h('section', { class: 'card' },
        h('h2', {}, 'Emblemas del mes'),
        h('ul', {}, ...emblems.map(([k, v]) => h('li', {}, `${EMBLEM_LABELS[k] ?? k}: ${num(Number(v))}`))),
      ) : null,
      (r.achievements ?? []).length ? h('section', { class: 'card' },
        h('h2', {}, 'Logros nuevos'),
        h('ul', {}, ...(r.achievements ?? []).map(a => h('li', {}, ACHIEVEMENT_LABELS[a] ?? a))),
      ) : null,
      r.challengeDone ? h('p', {}, 'Has completado el reto de calendario del mes.') : null,
      r.pool ? h('p', { class: 'help' }, `Bolsa del mes: ${nEUR(r.pool.totalCents)} (rendimiento ${nEUR(r.pool.yieldCents)}, anuncios ${nEUR(r.pool.adsCents)}, patrocinio ${nEUR(r.pool.sponsorCents)}).`) : null,
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
      h('p', { class: 'help' }, PRIZES_NOTICE),
      this.button('Continuar', 'result-continue', () => {
        this.markSeen(`result-${day}`);
        void this.refresh();
      }),
    );
  }

  /** The prize to claim of a closed day, if any. */
  private claimSection(day: number, r: DayResult, rules: Rules): HTMLElement | null {
    if (!r.claim) return null;
    return h('section', { class: 'card claim' },
      h('h2', {}, `Para cobrar: ${nEUR(r.claim.amountCents)}`),
      r.claim.source === 'both' ? h('p', {}, 'Incluye tu premio de la liga y el bote de tu cadena.') : null,
      r.claim.claimed
        ? h('p', { class: 'ok' }, 'Cobrado en tu Cuenta.', r.claim.txHash ? h('span', {}, ' ', h('a', { href: `https://stellar.expert/explorer/testnet/tx/${r.claim.txHash}`, target: '_blank', rel: 'noopener', 'data-action': 'claim-tx' }, 'Ver la transacción')) : null)
        : this.button('Reclamar', 'claim', () => void this.act(async () => {
          const res = await this.deps.api.claim(day);
          return `Has cobrado ${nEUR(res.amountCents)} en tu Cuenta.`;
        })),
      h('p', { class: 'help' }, `Tienes ${rules.claimWindowDays} días para reclamarlo. El cobro se registra en Stellar testnet.`),
    );
  }

  /** v3: the month's result inside its quarter; on the quarter's last day, who collects. */
  private quarterResultScreen(day: number, r: DayResult, qr: QuarterlyRules): HTMLElement {
    const s = this.requireState();
    const q = r.quarter ?? null;
    const stars = Object.entries(r.stars ?? {}).filter(([, v]) => Number(v) > 0);
    const total = stars.reduce((sum, [, v]) => sum + Number(v), 0);
    if (total > 0) this.deps.events.track('emblem_earned', { day, stars: total });
    for (const a of r.achievements ?? []) this.deps.events.track('achievement_earned', { day, achievement: a });
    const closeDay = q ? q.quarter * qr.monthsPerQuarter : day;
    const qp = r.pool?.quarter ?? null;
    let closeText: HTMLElement | null = null;
    if (q?.close) {
      closeText = h('section', { class: q.aspirant && (r.prizeCents ?? 0) > 0 ? 'card prize quarter-close' : 'card quarter-close', 'data-card': 'quarter-close' },
        h('h2', {}, `Cierre del trimestre ${q.quarter}`),
        (r.prizeCents ?? 0) > 0
          ? h('p', {}, `Te ha tocado premio este trimestre: ${nEUR(r.prizeCents ?? 0)}.`)
          : q.aspirant
            ? h('p', {}, `Eras aspirante y esta vez no te ha tocado: subes en el turno de tu escalón (${q.quartersWithoutPrize + 1 === 1 ? '1 trimestre' : `${num(q.quartersWithoutPrize + 1, 0)} trimestres`} sin premio). Te llevas tus estrellas de Órbita.`)
            : h('p', {}, `Este trimestre no has sido aspirante: hace falta cumplir los ${num(qr.monthsPerQuarter, 0)} meses, llevar racha de al menos ${num(qr.rungs[0]?.fromMonths ?? 0, 0)} y tener ${nEUR(s.rules.minBalanceForPrizeCents)} en el Ahorro.`),
        qp ? h('p', { class: 'help' }, `${num(qp.aspirants, 0)} aspirantes; han cobrado ${num(qp.winners, 0)}: ${num(qp.baseSlots, 0)} plazas de la liga${qp.extraSlots ? ` y ${num(qp.extraSlots, 0)} que ha comprado el patrocinador` : ''}.`) : null,
      );
    }
    return this.frame('result', true,
      h('h1', {}, `Resultado de ${this.monthLabel(day)} (día ${day})`),
      h('p', {}, r.complied ? 'Cumpliste tu objetivo.' : 'Este mes no llegaste a tu objetivo.'),
      q ? h('dl', { class: 'figures' },
        h('dt', {}, 'Trimestre'), h('dd', {}, `${num(q.quarter, 0)} · mes ${num(q.month, 0)} de ${num(qr.monthsPerQuarter, 0)}`),
        h('dt', {}, 'Meses cumplidos del trimestre'), h('dd', {}, `${num(q.compliedMonths, 0)} de ${num(q.month, 0)}`),
        h('dt', {}, 'Escalón de racha'), h('dd', {}, q.rung > 0 ? `${num(q.rung, 0)} de ${num(qr.rungs.length, 0)}` : 'Aún sin escalón'),
        h('dt', {}, 'Ahorro nuevo que cuenta'), h('dd', {}, nEUR(q.countedCents)),
        q.recycledCents > 0 ? h('dt', {}, 'Pendiente de devolver') : null, q.recycledCents > 0 ? h('dd', {}, nEUR(q.recycledCents)) : null,
      ) : null,
      closeText ?? (q ? h('p', { class: 'help' }, q.compliedMonths === q.month
        ? `Vas cumpliendo todos los meses del trimestre. La bolsa se reparte en el cierre del día ${closeDay}.`
        : `Este trimestre ya no puedes aspirar al premio, pero tu racha y tus estrellas siguen contando. La bolsa se reparte en el cierre del día ${closeDay}.`) : null),
      this.claimSection(day, r, s.rules),
      stars.length ? h('section', { class: 'card' },
        h('h2', {}, 'Estrellas de este cierre'),
        h('ul', {}, ...stars.map(([k, v]) => h('li', {}, `${STAR_LABELS[k] ?? k}: ${num(Number(v), 0)}`))),
      ) : null,
      r.pool ? h('p', { class: 'help' }, `Bolsa del trimestre hasta hoy: ${nEUR(r.pool.totalCents)} (rendimiento del mes ${nEUR(r.pool.yieldCents)}, anuncios ${nEUR(r.pool.adsCents)}, patrocinio ${nEUR(r.pool.sponsorCents)}).`) : null,
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
      h('p', { class: 'help' }, STARS_NOTICE),
      this.button('Continuar', 'result-continue', () => {
        this.markSeen(`result-${day}`);
        void this.refresh();
      }),
    );
  }

  // ------------------------------------------------------------------ final (day 30)

  private async finalScreen(): Promise<HTMLElement> {
    const s = this.requireState();
    const results: DayResult[] = [];
    for (let d = 1; d <= s.rules.days; d += 1) results.push(await this.deps.api.results(d));
    if (!this.wasSeen('finished')) {
      this.markSeen('finished');
      this.deps.events.track('demo_finished', { group: s.group });
    }
    const contributed = results.reduce((sum, r) => sum + r.netCents, 0);
    const savings = Math.floor(results[results.length - 1]?.savingsCents ?? s.savings.valueCents);
    const prizes = results.reduce((sum, r) => sum + (r.prizeCents ?? 0), 0);
    const quarterly = s.rules.model === 'quarterly';
    const emblems = results.reduce((sum, r) => sum + Object.values((quarterly ? r.stars : r.emblems) ?? {}).reduce((a, v) => a + Number(v), 0), 0);
    const fund = fundValue(results.map(r => r.netCents), s.rules);
    const complied = results.filter(r => r.complied).length;
    return this.frame('final', true,
      h('h1', {}, '¡Has terminado el reto!'),
      h('p', {}, `Has cumplido tu objetivo ${complied} de ${s.rules.days} meses.`),
      h('dl', { class: 'figures' },
        h('dt', {}, 'Ahorrado (neto)'), h('dd', {}, nEUR(contributed)),
        h('dt', {}, 'Tu Ahorro final'), h('dd', {}, nEUR(savings)),
        h('dt', {}, 'Rendimiento simulado'), h('dd', {}, nEUR(savings - contributed)),
        s.group === 'league' ? h('dt', {}, 'Premios') : null, s.group === 'league' ? h('dd', {}, nEUR(prizes)) : null,
        s.group === 'league' ? h('dt', {}, quarterly ? 'Estrellas' : 'Emblemas') : null, s.group === 'league' ? h('dd', {}, num(emblems, quarterly ? 0 : 2)) : null,
      ),
      h('section', { class: 'card' },
        h('h2', {}, `Comparado con un fondo al ${pct(s.rules.annualYieldBps).replace(' %', '%')}`),
        h('p', {}, `Con los mismos ingresos y retiradas, un fondo que rinde un ${pct(s.rules.annualYieldBps).replace(' %', '%')} anual sin comisiones valdría ${nEUR(Math.floor(fund))} (simulado). En N0Loss, tu Ahorro vale ${nEUR(savings)}${s.group === 'league' ? ` y has ganado ${nEUR(prizes)} en premios` : ''} (simulado).`),
      ),
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
      s.group === 'league' ? h('p', { class: 'help' }, prizesNotice(s.rules)) : null,
      s.pendingSurveys.includes(s.rules.days) ? this.surveyScreen(s.rules.days) : null,
      h('section', { class: 'card' },
        h('h2', {}, '¿Probarías N0Loss con dinero real?'),
        h('p', {}, 'Si abrimos la beta con dinero real, ¿quieres que te avisemos?'),
        this.button('Sí, avisadme', 'beta-intent', () => {
          this.deps.events.track('beta_intent', { intent: true });
          void this.act(async () => 'Te avisaremos cuando abramos la beta.');
        }),
      ),
    );
  }

  // ------------------------------------------------------------------ main screen with tabs

  private async mainScreen(): Promise<HTMLElement> {
    const s = this.requireState();
    const tabs: [Tab, string][] = s.group === 'league'
      ? [['today', 'Hoy'], ['league', 'Liga'], ['emblems', s.rules.model === 'quarterly' ? 'Estrellas' : 'Emblemas'], ['invite', 'Invitar'], ['howto', 'Cómo funciona']]
      : [['today', 'Hoy'], ['invite', 'Invitar'], ['howto', 'Cómo funciona']];
    if (!tabs.some(([t]) => t === this.tab)) this.tab = 'today';
    const nav = h('nav', { class: 'tabs', 'aria-label': 'Secciones' }, ...tabs.map(([t, label]) =>
      h('button', { type: 'button', class: t === this.tab ? 'tab active' : 'tab', 'data-tab': t, 'aria-current': t === this.tab ? 'page' : undefined, onclick: () => {
        this.tab = t;
        void this.refresh();
      } }, label)));
    const content = this.tab === 'league' ? await this.leagueTab()
      : this.tab === 'emblems' ? this.emblemsTab()
        : this.tab === 'invite' ? await this.inviteTab()
          : this.tab === 'howto' ? this.howtoTab()
            : this.todayTab();
    // Every tab shows amounts in nEUR, so all of them carry the money header.
    return this.frame(this.tab, true, nav, content);
  }

  /** A figure that pulses when its value changed since the last render. */
  private figure(name: string, text: string, tag: 'dd' | 'strong' = 'dd'): HTMLElement {
    const before = this.lastFigures.get(name);
    this.lastFigures.set(name, text);
    return h(tag, { 'data-figure': name, class: before !== undefined && before !== text ? 'figure bump' : 'figure' }, text);
  }

  private todayTab(): HTMLElement {
    const s = this.requireState();
    const r = s.rules;
    const league = s.group === 'league';
    const progress = Math.max(0, Math.min(1, s.netTodayCents / s.objectiveCents));
    const reached = s.netTodayCents >= s.objectiveCents;
    const amount = h('input', { type: 'text', inputmode: 'decimal', name: 'amount', 'aria-label': 'Importe en nEUR', placeholder: '0,00' });
    const reason = h('input', { type: 'text', name: 'reason', maxlength: 200, 'aria-label': 'Motivo de la retirada (opcional)' });
    const objective = h('input', { type: 'text', inputmode: 'decimal', name: 'new-objective', value: num(s.objectiveCents / 100, 2), 'aria-label': 'Nuevo objetivo en nEUR' });
    const room = Math.max(0, Math.min(s.accountCents, r.capCents - s.savings.valueCents));
    const toGoal = Math.max(0, s.objectiveCents - s.netTodayCents);
    const readAmount = (): number | null => {
      const cents = parseNEUR(amount.value);
      if (cents === null || cents <= 0) {
        this.notice = { text: 'Escribe un importe válido, por ejemplo 30.', error: true };
        void this.refresh();
        return null;
      }
      return cents;
    };
    if (s.event && !this.wasSeen(`event-${s.day}`)) {
      this.markSeen(`event-${s.day}`);
      this.deps.events.track('event_viewed', { day: s.day, type: s.event.type });
    }
    // Confetti only the first time the objective shows as reached that day.
    const celebrate = reached && !this.wasSeen(`goal-${s.day}`);
    if (celebrate) this.markSeen(`goal-${s.day}`);
    const capShare = Math.max(0, Math.min(1, s.savings.valueCents / r.capCents));
    const payrollJustClaimed = s.payrollClaimed && this.lastFigures.get('payroll') === 'pending';
    this.lastFigures.set('payroll', s.payrollClaimed ? 'claimed' : 'pending');

    const setMode = (mode: 'deposit' | 'withdraw'): void => {
      this.moneyMode = mode;
      depositPanel.hidden = mode !== 'deposit';
      withdrawPanel.hidden = mode !== 'withdraw';
      depositTab.classList.toggle('active', mode === 'deposit');
      withdrawTab.classList.toggle('active', mode === 'withdraw');
      depositTab.setAttribute('aria-pressed', String(mode === 'deposit'));
      withdrawTab.setAttribute('aria-pressed', String(mode === 'withdraw'));
    };
    const depositTab = h('button', { type: 'button', class: 'seg', 'data-action': 'mode-deposit', onclick: () => setMode('deposit') }, 'Ahorrar');
    const withdrawTab = h('button', { type: 'button', class: 'seg', 'data-action': 'mode-withdraw', onclick: () => setMode('withdraw') }, 'Retirar');
    const depositPanel = h('div', { class: 'money-panel' },
      h('p', { class: 'flow-hint' }, h('span', { class: 'pill' }, 'Cuenta'), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), h('span', { class: 'pill pill-save' }, 'Ahorro')),
      this.button('Ahorrar', 'deposit', () => {
        const cents = readAmount();
        if (cents !== null) void this.act(async () => {
          const res = await this.deps.api.deposit(cents);
          return res.objectiveReached ? `Has ahorrado ${nEUR(cents)}. ¡Objetivo cumplido!` : `Has ahorrado ${nEUR(cents)}.`;
        });
      }),
    );
    const withdrawPanel = h('div', { class: 'money-panel' },
      h('p', { class: 'flow-hint' }, h('span', { class: 'pill pill-save' }, 'Ahorro'), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), h('span', { class: 'pill' }, 'Cuenta')),
      h('label', { class: 'field' }, 'Motivo de la retirada (opcional)', reason),
      s.chain?.status === 'member'
        ? h('p', { class: 'help warn' }, 'Si retiras cualquier importe, sales de la cadena del tope y vuelves a la liga. Si aún no has cobrado tu turno, lo pierdes.')
        : league && r.quarterly ? h('p', { class: 'help warn' }, 'Si retiras, ese dinero queda pendiente: lo que vuelvas a ingresar lo devuelve primero y no cuenta como ahorro nuevo. Si no cumples el mes, tu racha baja un escalón.')
          : league ? h('p', { class: 'help warn' }, 'Si retiras, tu ahorro neto de hoy baja: puedes dejar de cumplir tu objetivo, romper la racha y perder el reto de calendario.') : null,
      this.button('Retirar', 'withdraw', () => {
        const cents = readAmount();
        if (cents !== null) void this.act(async () => {
          await this.deps.api.withdraw(cents, reason.value);
          return `Has retirado ${nEUR(cents)} a tu Cuenta.`;
        });
      }, 'secondary'),
    );
    setMode(this.moneyMode);

    return h('div', { class: 'today' },
      h('div', { class: 'today-head' },
        h('h1', {}, `Día ${s.day} de ${r.days} · ${this.monthLabel(s.day)}`),
        dayTrack(s.day, r.days),
      ),
      league && r.quarterly ? this.quarterStrip(s, r.quarterly) : null,
      league && !r.quarterly && s.calendarChallenge ? h('p', { class: 'challenge' },
        `Reto de ${this.monthLabel(s.day)}: ${s.calendarChallenge}. Cumple tu objetivo hoy sin retirar nada y suma ${r.calendarChallengeEmblems} emblemas.`,
        r.doubleEmblemDays.includes(s.day) ? ' Hoy los emblemas valen el doble.' : '') : null,
      h('section', { class: 'card wallet' },
        h('div', { class: 'pocket' },
          h('span', { class: 'pocket-icon', 'aria-hidden': 'true' }, '€'),
          h('span', { class: 'pocket-label' }, 'Cuenta'),
          this.figure('account', nEUR(s.accountCents), 'strong'),
        ),
        h('span', { class: 'wallet-arrow', 'aria-hidden': 'true' }, '⇄'),
        h('div', { class: 'pocket pocket-save' },
          savingsJar(capShare),
          h('span', { class: 'pocket-label' }, 'Ahorro'),
          this.figure('savings', nEUR(s.savings.valueCents), 'strong'),
          h('span', { class: 'help' }, `${num(capShare * 100, 0)} % del tope de ${nEUR(r.capCents)}`),
        ),
      ),
      s.payrollClaimed
        ? h('p', { class: payrollJustClaimed ? 'payroll-done coin-drop' : 'payroll-done' }, h('span', { class: 'coin', 'aria-hidden': 'true' }), 'Nómina de hoy cobrada.')
        : h('section', { class: 'card payroll' },
          h('span', { class: 'coin bounce', 'aria-hidden': 'true' }),
          h('div', {}, h('h2', {}, 'Tu nómina de hoy'), h('p', { class: 'help' }, 'Entra cada día a cobrarla: sin nómina no hay mes.')),
          this.button(`Cobrar nómina (${nEUR(r.payrollCents)})`, 'payroll', () => void this.act(async () => {
            const res = await this.deps.api.payroll();
            return res.bonusCents > 0 ? `Nómina cobrada, con una paga extra de ${nEUR(res.bonusCents)}.` : 'Nómina cobrada.';
          })),
        ),
      h('p', { class: 'yield-notice' }, yieldNotice(r)),
      league ? this.chainCard(s) : null,
      h('section', { class: reached ? 'card goal reached' : 'card goal' },
        celebrate ? confetti() : null,
        h('h2', {}, 'Tu objetivo de este mes'),
        h('div', { class: 'goal-body' },
          progressRing(progress, `${num(progress * 100, 0)} %`, reached ? 'cumplido' : 'del objetivo', 'Progreso de tu objetivo de hoy'),
          h('div', { class: 'goal-text' },
            h('p', {}, h('strong', {}, nEUR(s.netTodayCents)), ` de ${nEUR(s.objectiveCents)}`),
            reached ? h('p', { class: 'ok' }, '¡Objetivo cumplido!') : h('p', { class: 'help' }, `Te faltan ${nEUR(toGoal)}.`),
            s.objectiveNextCents !== null ? h('p', { class: 'help' }, `Desde mañana tu objetivo será ${nEUR(s.objectiveNextCents)}.`) : null,
          ),
        ),
      ),
      s.event ? this.eventCard(s) : null,
      h('section', { class: 'card money' },
        h('div', { class: 'segmented', role: 'group', 'aria-label': 'Ahorrar o retirar' }, depositTab, withdrawTab),
        h('label', { class: 'field' }, 'Importe (nEUR)', amount),
        h('div', { class: 'shortcuts chips' },
          toGoal > 0 ? this.button(`Mi objetivo (${nEUR(Math.min(toGoal, room))})`, 'fill-goal', () => { amount.value = num(Math.min(toGoal, room) / 100, 2); }, 'secondary') : null,
          room > 0 ? this.button(`Todo (${nEUR(room)})`, 'fill-all', () => { amount.value = num(room / 100, 2); }, 'secondary') : null,
        ),
        depositPanel,
        withdrawPanel,
      ),
      h('section', { class: 'card ads' },
        h('div', { class: 'ads-head' },
          h('span', { class: 'ad-icon', 'aria-hidden': 'true' }, '▶'),
          h('div', {}, h('h2', {}, 'Vídeos para el Bote fundador'), h('p', { class: 'help' }, league
            ? `Hasta ${r.maxAdsPerDay} al día. Cada vídeo aporta al Bote fundador y suma ${nEUR(r.adPoolCents)} a la bolsa de prueba de tu liga. ${r.quarterly ? 'No da estrellas.' : 'No da puntos.'}`
            : `Hasta ${r.maxAdsPerDay} al día. Cada vídeo aporta al Bote fundador. ${r.quarterly ? 'No da estrellas.' : 'No da puntos.'}`)),
        ),
        adDots(r.maxAdsPerDay - (s.adsRemaining ?? 0), r.maxAdsPerDay),
        (s.adsRemaining ?? 0) > 0
          ? this.button(`Ver un vídeo (quedan ${s.adsRemaining ?? 0})`, 'ad', () => void this.watchAd())
          : h('p', { class: 'help' }, 'Ya has visto los vídeos de hoy.'),
      ),
      this.founderPotCard(s),
      h('details', { class: 'card objective-change' },
        h('summary', {}, 'Cambiar el objetivo'),
        h('label', { class: 'field' }, 'Nuevo objetivo al mes (nEUR)', objective),
        h('p', { class: 'help' }, `Mínimo ${nEUR(r.minObjectiveCents)}. Subirlo cuenta desde hoy; bajarlo, desde mañana.`),
        this.button('Guardar objetivo', 'objective', () => {
          const cents = parseNEUR(objective.value);
          if (cents === null) {
            this.notice = { text: 'Escribe un objetivo válido.', error: true };
            void this.refresh();
            return;
          }
          void this.act(async () => {
            const res = await this.deps.api.objective(cents);
            return res.objectiveNextCents !== null ? `Tu objetivo bajará a ${nEUR(res.objectiveNextCents)} desde mañana.` : `Tu objetivo es ahora ${nEUR(res.objectiveCents)}.`;
          });
        }, 'secondary'),
      ),
    );
  }

  /** v3: where today stands in the quarter, on the Hoy tab. */
  private quarterStrip(s: DemoState, qr: QuarterlyRules): HTMLElement {
    const q = s.provisional?.quarter ?? null;
    const month = ((s.day - 1) % qr.monthsPerQuarter) + 1;
    const quarter = Math.floor((s.day - 1) / qr.monthsPerQuarter) + 1;
    const closeDay = quarter * qr.monthsPerQuarter;
    const done = q?.compliedMonths ?? 0;
    return h('p', { class: 'challenge quarter-strip', 'data-card': 'quarter' },
      `Trimestre ${num(quarter, 0)}, mes ${num(month, 0)} de ${num(qr.monthsPerQuarter, 0)}. `,
      done === month
        ? (month === qr.monthsPerQuarter ? 'Si cumples hoy, aspiras al premio de esta noche.' : `Vas cumpliendo todos los meses: la bolsa se reparte el día ${closeDay}.`)
        : month === 1 ? 'Cumple tu objetivo hoy para empezar bien el trimestre.' : `Este trimestre ya no aspiras al premio, pero tu racha y tus estrellas siguen contando hasta el día ${closeDay}.`,
    );
  }

  /** v3: the league tab, the quarter as it stands with today's provisional close. */
  private quarterLeagueTab(s: DemoState, view: QuarterLeagueView, qr: QuarterlyRules): HTMLElement {
    const you = view.you;
    const monthsText = (n: number): string => (n === 1 ? '1 mes' : `${num(n, 0)} meses`);
    let headline = 'Este trimestre ya no puedes aspirar';
    if (you?.winner) headline = `Cobras en este cierre: ${nEUR(you.prizeCents)} (provisional)`;
    else if (you?.onTrack && you.positionInRung !== null && you.projectedRungSlots !== null) {
      headline = you.positionInRung <= you.projectedRungSlots ? 'Vas en plaza de premio' : 'Vas como aspirante';
    }
    const rungRows = view.projection.rungs.map(r => {
      const next = view.projection.rungs[r.rung];
      const mine = you?.rungAtClose === r.rung;
      return h('tr', { class: mine ? 'you' : undefined },
        h('td', {}, mine ? `${num(r.rung, 0)} (el tuyo)` : num(r.rung, 0)),
        h('td', {}, next ? `${num(r.fromMonths, 0)}-${num(next.fromMonths - 1, 0)}` : `${num(r.fromMonths, 0)}+`),
        h('td', {}, `×${num(r.weight, 0)}`),
        h('td', {}, num(r.onTrack, 0)),
        h('td', {}, num(r.projectedSlots, 0)));
    });
    const last = view.lastQuarter;
    return h('div', { class: 'league' },
      h('h1', {}, 'Tu liga'),
      h('p', { class: 'help' }, `${view.league.name} · trimestre ${num(view.quarter, 0)}, mes ${num(view.monthInQuarter, 0)} de ${num(view.monthsPerQuarter, 0)}. La bolsa se reparte en el cierre del día ${num(view.closeDay, 0)} y cobra el ${pct(view.league.slotsBps)} de la liga.`),
      you ? h('section', { class: 'card', 'data-card': 'quarter-you' },
        h('h2', {}, headline),
        h('dl', { class: 'figures' },
          h('dt', {}, 'Racha'), h('dd', {}, monthsText(you.streak)),
          h('dt', {}, 'Escalón'), h('dd', {}, you.rung > 0 ? `${num(you.rung, 0)} de ${num(qr.rungs.length, 0)}` : 'Aún sin escalón'),
          h('dt', {}, 'Meses cumplidos del trimestre'), h('dd', {}, `${num(you.compliedMonths, 0)} de ${num(view.monthInQuarter, 0)}`),
          h('dt', {}, 'Trimestres sin premio (tu turno)'), h('dd', {}, num(you.quartersWithoutPrize, 0)),
        ),
        you.onTrack && you.positionInRung !== null
          ? h('p', {}, `En tu escalón vas el ${num(you.positionInRung, 0)} de ${num(you.rungCandidates ?? 0, 0)}, y con los datos de hoy le tocarían ${num(you.projectedRungSlots ?? 0, 0)} plazas${you.slotsIncludeSponsor ? ', contando las que compra el patrocinador' : ', sin contar las que compra el patrocinador'}.`)
          : h('p', {}, 'Sigue cumpliendo: tu racha y tus estrellas siguen contando, y el próximo trimestre vuelves a aspirar.'),
        you.recycledCents > 0 ? h('p', { class: 'help warn' }, `Tienes ${nEUR(you.recycledCents)} pendientes de devolver de una retirada: lo que ingreses los devuelve primero y no cuenta como ahorro nuevo.`) : null,
        you.liston.targetCents !== null
          ? h('p', { class: 'help' }, you.liston.objectiveCents >= you.liston.targetCents
            ? `Listón: tu objetivo de ${nEUR(you.liston.objectiveCents)} supera en un ${pct(qr.listonRaiseBps)} el del trimestre pasado. Si lo cumples todo el trimestre, tu premio pesa más.`
            : `Listón: con un objetivo de al menos ${nEUR(you.liston.targetCents)} todo el trimestre, tu premio pesaría más y sumarías ${num(qr.stars.liston, 0)} estrellas.`)
          : null,
      ) : null,
      h('section', { class: 'card' },
        h('h2', {}, 'Escalones de racha'),
        h('table', { class: 'ranking rungs' }, h('caption', {}, 'Aspirantes en camino y plazas previstas con los datos de hoy'),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Escalón'), h('th', { scope: 'col' }, 'Meses'), h('th', { scope: 'col' }, 'Peso'), h('th', { scope: 'col' }, 'En camino'), h('th', { scope: 'col' }, 'Plazas'))),
          h('tbody', {}, ...rungRows)),
        h('p', { class: 'help' }, 'Dentro de cada escalón cobra primero quien lleva más trimestres sin premio. Sin azar.'),
      ),
      h('section', { class: 'card' },
        h('h2', {}, `Bolsa del trimestre: ${nEUR(view.pool.totalCents)}`),
        h('ul', {},
          view.pool.carryInCents ? h('li', {}, `Acumulado de los cierres anteriores: ${nEUR(view.pool.carryInCents)}`) : null,
          h('li', {}, `Rendimiento de este mes (${pct(s.rules.split.poolBps)} de lo generado): ${nEUR(view.pool.yieldCents)}`),
          h('li', {}, `Anuncios: ${nEUR(view.pool.adsCents)}`),
          h('li', {}, `Patrocinio: ${nEUR(view.pool.sponsorCents)}`),
        ),
      ),
      last ? h('section', { class: 'card' },
        h('h2', {}, `Trimestre ${num(last.quarter, 0)}`),
        h('p', {}, `${num(last.aspirants, 0)} aspirantes; cobraron ${num(last.winners, 0)} (${num(last.baseSlots, 0)} plazas de la liga y ${num(last.extraSlots, 0)} del patrocinador)${last.winners ? `, ${nEUR(Math.floor(last.distributedCents / last.winners))} de media` : ''}.`),
      ) : null,
      view.sponsor ? h('section', { class: 'card sponsor' },
        h('h2', {}, view.sponsor.name),
        h('p', {}, view.sponsor.buysSlots ? 'Compra plazas extra de premio en tu liga cada trimestre.' : 'Patrocina la bolsa de tu liga.'),
        this.button('Conocer al patrocinador', 'sponsor', () => {
          this.deps.events.track('sponsor_clicked');
          void this.act(async () => 'Gracias por tu interés. El patrocinador es de prueba en esta demo.');
        }, 'secondary'),
      ) : null,
      h('p', { class: 'help' }, STARS_NOTICE),
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
    );
  }

  /** v3: stars by source and how each one is earned. */
  private starsTab(s: DemoState, qr: QuarterlyRules): HTMLElement {
    this.deps.events.track('emblems_viewed');
    const totals = s.stars ?? {};
    const total = Object.values(totals).reduce((sum, v) => sum + Number(v ?? 0), 0);
    return h('div', { class: 'emblems stars' },
      h('h1', {}, 'Tus estrellas'),
      h('p', { 'data-figure': 'stars-total' }, h('strong', {}, num(total, 0)), ' estrellas'),
      h('dl', { class: 'figures' }, ...Object.entries(STAR_LABELS).flatMap(([k, label]) => [h('dt', {}, label), h('dd', {}, num(Number(totals[k as keyof typeof totals] ?? 0), 0))])),
      h('section', { class: 'card' },
        h('h2', {}, 'Cómo se consiguen'),
        h('ul', {}, ...starRules(qr).map(([k, text]) => h('li', {}, h('strong', {}, `${STAR_LABELS[k] ?? k}. `), text))),
      ),
      h('p', { class: 'help' }, 'En la demo no se pueden canjear. En N0Loss se canjearán por premios, descuentos y mejoras en productos financieros de entidades socias.'),
      h('p', { class: 'help' }, STARS_NOTICE),
    );
  }

  /** The chain at the cap (params v2): waiting, choosing a turn, or this month's pot. */
  private chainCard(s: DemoState): HTMLElement | null {
    const c: ChainView | undefined = s.chain;
    const rules = s.rules.chain;
    if (!c || !rules || c.status === 'off' || c.status === 'none') return null;
    if (!this.wasSeen(`chain-${s.day}`)) {
      this.markSeen(`chain-${s.day}`);
      this.deps.events.track('chain_viewed', { day: s.day, status: c.status });
    }
    if (c.status === 'queued') {
      return h('section', { class: 'card chain' },
        h('h2', {}, 'Cadena del tope'),
        h('p', {}, `Tu Ahorro está en el tope. Esperas a que se forme tu cadena de ${rules.size}; mientras, sigues en la liga con la regla de mantenimiento.`),
        h('p', { class: 'help' }, chainNotice(rules)));
    }
    if (c.status !== 'member') return null;
    const taken = new Set(c.takenTurns);
    const turnButtons = c.choosing
      ? h('div', { class: 'shortcuts turns', role: 'group', 'aria-label': 'Elige tu turno' }, ...Array.from({ length: c.months }, (_, i) => i + 1).map(t =>
        this.button(c.chosenTurn === t ? `Mes ${t} (tu turno)` : `Mes ${t}`, `chain-turn-${t}`, () => void this.act(async () => {
          await this.deps.api.chainTurn(t);
          return `Has elegido cobrar en el mes ${t} de la cadena.`;
        }), c.chosenTurn === t ? 'primary' : 'secondary', taken.has(t))))
      : null;
    return h('section', { class: 'card chain' },
      h('h2', {}, `Cadena del tope · mes ${c.month} de ${c.months}`),
      c.choosing
        ? h('p', {}, `Elige el mes en que quieres cobrar el bote. Quien llegó antes al tope tiene preferencia; si no eliges, te toca el último turno libre. El mes 1 se cobra en el cierre de hoy.`)
        : h('p', {}, c.turn !== null ? `Tu turno: mes ${c.turn}.` : 'Tu turno se asigna en el cierre de hoy.'),
      turnButtons,
      h('dl', { class: 'figures' },
        h('dt', {}, 'Bote de este mes'), h('dd', { 'data-figure': 'chain-pot' }, nEUR(c.potTodayCents)),
        h('dt', {}, 'Lo cobra'), h('dd', {}, c.youCollectToday ? 'Tú' : (c.holderToday ?? 'Se decide en el cierre')),
      ),
      c.youCollectToday ? h('p', { class: 'ok' }, s.payrollClaimed && !s.withdrewToday
        ? 'Hoy es tu turno: cobras el bote en el cierre de esta noche.'
        : 'Hoy es tu turno: cobra la nómina y no retires nada para cobrar el bote en el cierre.') : null,
      h('table', { class: 'ranking chain-members' }, h('caption', {}, 'Miembros de tu cadena'),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Alias'), h('th', { scope: 'col' }, 'Turno'), h('th', { scope: 'col' }, 'Estado'))),
        h('tbody', {}, ...[...c.members].sort((a, b) => (a.turn ?? 99) - (b.turn ?? 99)).map(m => h('tr', { class: m.you ? 'you' : undefined },
          h('td', {}, m.you ? `${m.alias ?? ''} (tú)` : (m.alias ?? '')),
          h('td', {}, m.turn ?? '—'),
          h('td', {}, m.left ? 'Salió' : m.paid ? 'Ya cobró' : 'Pendiente'))))),
      h('p', { class: 'help' }, chainNotice(rules)),
    );
  }

  private eventCard(s: DemoState): HTMLElement | null {
    const e = s.event;
    if (!e) return null;
    if (e.type === 'bonus') {
      return h('section', { class: 'card event' }, h('h2', {}, e.label), h('p', {}, `Hoy cobras ${nEUR(e.cents ?? 0)} más con la nómina.`));
    }
    if (e.type === 'vault_loss') {
      return h('section', { class: 'card event' }, h('h2', {}, 'Aviso'), h('p', {}, 'Esta noche, al cierre del mes, verás cómo se comporta tu Ahorro ante una pérdida de la estrategia.'));
    }
    const cost = -(e.cents ?? 0);
    if (s.eventResolved) {
      return h('section', { class: 'card event' }, h('h2', {}, `Imprevisto: ${e.label}`), h('p', {}, 'Ya has pagado el imprevisto de hoy.'));
    }
    const fromSavings = h('input', { type: 'text', inputmode: 'decimal', name: 'from-savings', value: num(Math.max(0, cost - s.accountCents) / 100, 2), 'aria-label': 'Cuánto sacas del Ahorro (nEUR)' });
    return h('section', { class: 'card event', 'data-event': 'expense' },
      h('h2', {}, `Imprevisto: ${e.label}`),
      h('p', {}, `Tienes que pagar ${nEUR(cost)}. Sale de tu Cuenta; si no llega, elige cuánto sacar del Ahorro.`),
      h('label', { class: 'field' }, 'Del Ahorro (nEUR)', fromSavings),
      this.button('Pagar el imprevisto', 'shock', () => {
        const cents = parseNEUR(fromSavings.value);
        if (cents === null) {
          this.notice = { text: 'Escribe un importe válido (puede ser 0).', error: true };
          void this.refresh();
          return;
        }
        void this.act(async () => {
          await this.deps.api.resolveShock(cents);
          return 'Imprevisto pagado.';
        });
      }),
    );
  }

  /** Bote fundador: published amount, views and the participant's progress to qualify. */
  private founderPotCard(s: DemoState): HTMLElement | null {
    const pot = s.founderPot;
    if (!pot) return null;
    const progress = Math.min(1, pot.activeDays / pot.requiredActiveDays);
    return h('section', { class: 'card founder-pot', 'data-card': 'founder-pot' },
      h('h2', {}, 'Bote fundador'),
      h('dl', { class: 'figures' },
        h('dt', {}, 'Importe publicado'), h('dd', { 'data-figure': 'founder-pot' }, pot.amountCents === null ? 'Se publicará cuando cobremos a los anunciantes' : `${(pot.amountCents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € (a ${new Date(`${pot.asOf ?? ''}T12:00:00Z`).toLocaleDateString('es-ES')})`),
        h('dt', {}, 'Vídeos vistos en el reto'), h('dd', {}, num(pot.totalViews, 0)),
        h('dt', {}, 'Tus vídeos'), h('dd', {}, num(pot.myViews, 0)),
      ),
      pot.eligible
        ? h('p', { class: 'ok' }, 'Ya cumples el requisito: podrás unirte a la primera liga real, la del Bote fundador.')
        : h('p', {}, `Para optar, entra en el reto al menos ${pot.requiredActiveDays} días: llevas ${pot.activeDays}.`),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Días para optar al Bote fundador', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(progress * 100) },
        h('span', { style: `width:${Math.round(progress * 100)}%` })),
      h('p', { class: 'help' }, FOUNDER_POT_NOTICE, ' ', h('a', { href: '/bases#r15' }, 'Bases del Bote fundador'), '.'),
    );
  }

  private watchAd(): Promise<void> {
    return this.busy(() => this.playAd());
  }

  private async playAd(): Promise<void> {
    const s = this.requireState();
    const adId = `ad-${s.day}-${(s.rules.maxAdsPerDay - (s.adsRemaining ?? 0)) + 1}`;
    try {
      await this.deps.api.adStart(adId);
    } catch (err) {
      return this.act(async () => {
        throw err;
      });
    }
    const provider = s.rules.adProvider;
    if (provider) return this.playRealAd(adId, provider);
    const countdown = countdownRing(s.rules.adSeconds);
    this.show(this.frame('ad', false,
      h('h1', {}, 'Anuncio simulado'),
      h('div', { class: 'ad-box' },
        h('div', { class: 'ad-creative', 'aria-hidden': 'true' }, h('span', {}, 'Tu marca aquí')),
        h('p', {}, 'Aquí iría el anuncio de una marca colaboradora.'),
        countdown.el,
        h('p', { class: 'help' }, s.group === 'league' ? `Al terminar, suma ${nEUR(s.rules.adPoolCents)} a la bolsa de tu liga.` : 'Es un anuncio de prueba: todavía no recauda para el Bote fundador.'),
      ),
    ));
    for (let left = s.rules.adSeconds; left > 0; left -= 1) {
      countdown.set(left);
      await this.deps.wait(1000);
    }
    countdown.set(0);
    await this.act(async () => {
      const res = await this.deps.api.adComplete(adId);
      return res.poolCents > 0 ? `Has sumado ${nEUR(res.poolCents)} a la bolsa de tu liga.` : 'Vídeo completado.';
    });
  }

  /** A real rewarded ad (Ad Manager): it counts only when the network grants the reward. */
  private async playRealAd(adId: string, provider: { unitPath: string; cmpPublisherId: string | null }): Promise<void> {
    const player = (this.deps.adPlayer ?? adManagerPlayer)({ unitPath: provider.unitPath, cmpPublisherId: provider.cmpPublisherId });
    const outcome = await player.play();
    if (outcome !== 'granted') {
      this.notice = {
        text: outcome === 'closed' ? 'Has cerrado el vídeo antes de terminar: no cuenta.' : 'Ahora mismo no hay vídeos disponibles. Prueba más tarde.',
        error: outcome !== 'closed',
      };
      return this.refresh();
    }
    await this.act(async () => {
      const res = await this.deps.api.adComplete(adId);
      return res.poolCents > 0 ? `Gracias: tu vídeo aporta al Bote fundador y suma ${nEUR(res.poolCents)} a la bolsa de tu liga.` : 'Gracias: tu vídeo aporta al Bote fundador.';
    });
  }

  private async leagueTab(): Promise<HTMLElement> {
    const s = this.requireState();
    const fetched = await this.deps.api.league();
    if (fetched.sponsor) this.deps.events.track('sponsor_viewed');
    if ('model' in fetched && s.rules.quarterly) return this.quarterLeagueTab(s, fetched, s.rules.quarterly);
    const view = fetched as LeagueView;
    const row = (r: LeagueRow) => h('tr', { class: r.you ? 'you' : undefined }, h('td', {}, r.rank ?? '—'), h('td', {}, r.you ? `${r.alias} (tú)` : r.alias), h('td', {}, num(r.pointsTotal)));
    const table = (rows: LeagueRow[], caption: string) => h('table', { class: 'ranking' }, h('caption', {}, caption),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Puesto'), h('th', { scope: 'col' }, 'Alias'), h('th', { scope: 'col' }, 'Puntos'))),
      h('tbody', {}, ...rows.map(row)));
    const you = view.you;
    const atCapRule = s.chain?.status === 'member' || s.chain?.status === 'queued';
    return h('div', { class: 'league' },
      h('h1', {}, 'Tu liga'),
      h('p', { class: 'help' }, 'Clasificación provisional de hoy: cambia hasta el cierre del mes.'),
      atCapRule ? h('p', { class: 'card maintenance' }, MAINTENANCE_NOTICE) : null,
      you ? h('section', { class: 'card' },
        h('h2', {}, you.rank ? `Vas en el puesto ${you.rank}` : you.complied ? 'Cumples, pero aún no puedes clasificar' : 'Todavía no cumples tu objetivo de hoy'),
        h('dl', { class: 'figures' },
          h('dt', {}, 'Constancia'), h('dd', {}, num(you.points.constancy)),
          h('dt', {}, 'Mejora'), h('dd', {}, num(you.points.improvement)),
          h('dt', {}, 'Racha'), h('dd', {}, num(you.points.streak)),
          h('dt', {}, 'Total'), h('dd', {}, `${num(you.points.total)} de 100`),
        ),
        you.distanceToCut !== null && !you.prizeCents ? h('p', {}, `Te faltan ${num(you.distanceToCut)} puntos para entrar en los premios.`) : null,
        you.prizeCents > 0 ? h('p', {}, `Premio provisional: ${nEUR(you.prizeCents)}.`) : null,
        !you.eligible && you.complied ? h('p', { class: 'help' }, `Para cobrar necesitas al menos ${nEUR(s.rules.minBalanceForPrizeCents)} en el Ahorro.`) : null,
      ) : null,
      h('section', { class: 'card' },
        h('h2', {}, `Bolsa del mes: ${nEUR(view.pool.totalCents)}`),
        h('ul', {},
          h('li', {}, `Rendimiento (${pct(s.rules.split.poolBps)} de lo generado): ${nEUR(view.pool.yieldCents)}`),
          h('li', {}, `Anuncios: ${nEUR(view.pool.adsCents)}`),
          h('li', {}, `Patrocinio: ${nEUR(view.pool.sponsorCents)}`),
          view.pool.carryInCents ? h('li', {}, `Resto del mes anterior: ${nEUR(view.pool.carryInCents)}`) : null,
          view.pool.chainsCents ? h('li', {}, `A las cadenas del tope: −${nEUR(view.pool.chainsCents)}`) : null,
        ),
      ),
      view.sponsor ? h('section', { class: 'card sponsor' },
        h('h2', {}, view.sponsor.name),
        h('p', {}, 'Patrocina la bolsa de tu liga cada mes.'),
        this.button('Conocer al patrocinador', 'sponsor', () => {
          this.deps.events.track('sponsor_clicked');
          void this.act(async () => 'Gracias por tu interés. El patrocinador es de prueba en esta demo.');
        }, 'secondary'),
      ) : null,
      table(view.top, 'Los 20 primeros'),
      view.neighbours.length ? table(view.neighbours, 'A tu alrededor') : null,
      h('p', { class: 'help' }, PRIZES_NOTICE),
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
    );
  }

  private emblemsTab(): HTMLElement {
    const s = this.requireState();
    if (s.rules.quarterly) return this.starsTab(s, s.rules.quarterly);
    this.deps.events.track('emblems_viewed');
    const totals = s.emblems ?? {};
    const earned = new Set(s.achievements ?? []);
    return h('div', { class: 'emblems' },
      h('h1', {}, 'Tus emblemas'),
      h('p', { class: 'help' }, 'No canjeables en la demo.'),
      h('dl', { class: 'figures' }, ...Object.entries(EMBLEM_LABELS).flatMap(([k, label]) => [h('dt', {}, label), h('dd', {}, num(Number(totals[k as keyof typeof totals] ?? 0)))])),
      h('section', { class: 'card' },
        h('h2', {}, 'Logros'),
        h('ul', { class: 'achievements' }, ...Object.entries(ACHIEVEMENT_LABELS).map(([id, label]) =>
          h('li', { class: earned.has(id) ? 'earned' : 'pending' }, `${label}: ${earned.has(id) ? 'conseguido' : 'pendiente'}`))),
      ),
      h('p', { class: 'help' }, PRIZES_NOTICE),
    );
  }

  private async inviteTab(): Promise<HTMLElement> {
    const account = await this.deps.api.account().catch(() => null);
    const code = account?.ref_code ?? null;
    const link = code ? `${this.deps.origin}/?invita=${encodeURIComponent(code)}` : null;
    const counts = code ? await this.deps.api.referral(code).catch(() => null) : null;
    return h('div', { class: 'invite' },
      h('h1', {}, 'Invita a alguien'),
      h('p', {}, `Una invitación cuenta cuando la persona se registra con tu enlace, confirma su email y completa ${account?.challenge_days_required ?? 'varios'} días reales del reto.`),
      link ? h('p', { class: 'link', 'data-figure': 'invite-link' }, link) : h('p', { class: 'help' }, 'No hemos podido cargar tu enlace.'),
      link ? this.button('Copiar enlace', 'invite-copy', () => {
        this.deps.events.track('invite_sent');
        void navigator.clipboard?.writeText(link).catch(() => undefined);
        void this.act(async () => 'Enlace copiado.');
      }) : null,
      // Counts only (SPEC deviation accepted by the founder): listing each invitee would expose third parties.
      counts ? h('p', { 'data-figure': 'invites' }, `Invitaciones: ${counts.registered ?? counts.invited} registradas y ${counts.invited} válidas.`) : null,
    );
  }

  private howtoTab(): HTMLElement {
    const s = this.requireState();
    const r = s.rules;
    this.deps.events.track('howto_viewed');
    const verifyDay = s.day - 1;
    return h('div', { class: 'howto' },
      h('h1', {}, 'Cómo funciona'),
      h('ol', {},
        h('li', {}, `Cada día real es un mes. Al entrar cobras una nómina de prueba de ${nEUR(r.payrollCents)} en tu Cuenta.`),
        h('li', {}, `Pasas a tu Ahorro lo que quieras, hasta ${nEUR(r.capCents)}. Tu objetivo mínimo es de ${nEUR(r.minObjectiveCents)} al mes.`),
        h('li', {}, `Lo que genera el Ahorro se reparte así: ${pct(r.split.userBps)} para ti, ${pct(r.split.poolBps)} para la bolsa de la liga y ${pct(r.split.treasuryBps)} para N0Loss.`),
        ...(s.group === 'league' && r.quarterly ? quarterlyHowto(r.quarterly).map(text => h('li', {}, text)) : []),
        s.group === 'league' && !r.quarterly ? h('li', {}, `En la liga sumas puntos por constancia, mejora y racha. Cada mes cobra el mejor ${pct(r.cutBps ?? 0)}, según su puesto.`) : null,
        s.group === 'league' && !r.quarterly ? h('li', {}, 'Un mes sin cumplir por trimestre no rompe tu racha: solo la congela. Y si se rompe, volver a cumplir te da emblemas de regreso.') : null,
        s.group === 'league' && !r.quarterly ? h('li', {}, 'Si empatas a puntos con otras personas, os repartís a partes iguales el premio de los puestos que ocupáis: no importa a qué hora cumpliste.') : null,
        s.group === 'league' && r.chain ? h('li', {}, chainNotice(r.chain)) : null,
      ),
      h('p', {}, howItWorksNotice(r)),
      h('p', { class: 'yield-notice' }, yieldNotice(r)),
      s.group === 'league' ? h('p', { class: 'help' }, prizesNotice(r)) : null,
      this.deleteDataSection(),
      verifyDay >= 1 ? h('p', {}, 'Puedes comprobar cada reparto: ',
        h('a', { href: `/reto/verificar?cohorte=${s.cohortSeq}&dia=${verifyDay}`, 'data-action': 'verify' }, `verifica el cierre del día ${verifyDay}`), '.') : null,
      s.stellarAccount ? h('p', {}, 'Tu cuenta en Stellar testnet: ',
        h('a', { href: `https://stellar.expert/explorer/testnet/account/${s.stellarAccount}`, target: '_blank', rel: 'noopener', 'data-action': 'account-explorer', class: 'mono' }, s.stellarAccount)) : null,
    );
  }

  /** 'Borrar mis datos' (SPEC.md, "Privacidad"), with a second confirmation. */
  private deleteDataSection(): HTMLElement {
    const section = h('section', { class: 'card' },
      h('h2', {}, 'Tus datos'),
      h('p', {}, 'Puedes borrar tu perfil de la demo, tus métricas de uso y tus respuestas. Tus resultados se quedan en la liga sin ningún dato tuyo, para no alterar los repartos ya publicados.'),
    );
    const confirm = h('div', { class: 'confirm', hidden: true },
      h('p', { class: 'warn' }, 'Esta acción no se puede deshacer. Perderás tu progreso en el reto.'),
      this.button('Sí, borrar mis datos', 'delete-confirm', () => void this.act(async () => {
        await this.deps.api.deleteData();
        return 'Hemos borrado tus datos de la demo.';
      })),
    );
    section.append(this.button('Borrar mis datos', 'delete-data', () => { confirm.hidden = false; }, 'secondary'), confirm);
    return section;
  }
}

/**
 * Value of a fund with the same daily movements, at the annual rate of the rules with
 * monthly compounding (one month per day): the yield on the previous balance, then the
 * day's movement, as in the league engine and the reference simulation.
 */
export function fundValue(netByDay: number[], rules: Rules): number {
  const monthly = rules.annualYieldBps / BPS / 12;
  return netByDay.reduce((value, net) => value * (1 + monthly) + net, 0);
}
