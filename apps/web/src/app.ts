// Demo web app (SPEC.md, "Pantallas de la web"): picks the screen from the API state and
// renders it. Every figure comes from the API; the control group never sees the league.

import { ApiError } from './api.js';
import type { Api, Badges, ChainView, DayResult, DemoState, LeagueRow, LeagueView, Movement, MovementsView, QuarterLeagueView, QuarterlyRules, Rules } from './api.js';
import { mountCoach } from './coach.js';
import type { CoachStep } from './coach.js';
import { h, nEUR, num, parseNEUR, pct } from './dom.js';
import type { EventQueue } from './events.js';
import { actionCard, adDots, cero, confetti, countdownRing, icon, meter, monthDial, monthDots, rungLadder, shareCardSvg, shareSentence } from './widgets.js';
import type { ActionCard } from './widgets.js';
import { adManagerPlayer } from './ads.js';
import type { AdPlayer } from './ads.js';
import {
  ACHIEVEMENT_LABELS, BADGES, BADGES_NOTICE, EMBLEM_LABELS, FOUNDER_POT_NOTICE, MAINTENANCE_NOTICE, MONEY_HEADER, PRIZES_NOTICE, SAVER_TIPS, SAVER_TYPES, SLOGAN, STAR_IMAGES, STAR_LABELS, STARS_NOTICE, SURVEY_QUESTIONS,
  badgeRules, chainNotice, howItWorksNotice, prizesNotice, quarterlyHowto, starKeys, starRules, yieldNotice,
} from './texts.js';
import type { BadgeKey } from './texts.js';

export interface AppDeps {
  api: Api;
  events: EventQueue;
  /** Waits `ms` milliseconds (tests replace it to run the whole reto quickly). */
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

type Tab = 'today' | 'league' | 'moves' | 'emblems' | 'invite' | 'howto';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const BPS = 10_000;
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "1 de enero" from 2027-01-01. */
const spanishDay = (date: string): string => {
  const [, m, d] = date.split('-').map(Number);
  return `${d ?? 1} de ${MONTHS[(m ?? 1) - 1] ?? ''}`;
};

/** Today's date in Madrid (YYYY-MM-DD). */
const madridDate = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

/** Midnight of a date in Madrid, as epoch milliseconds (the offset comes from the browser's own rules). */
function madridMidnight(date: string): number {
  const utc = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(utc)) return Date.now();
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(utc));
  const get = (t: string): number => Number(parts.find(p => p.type === t)?.value ?? 0);
  return utc - (get('hour') * 60 + get('minute')) * 60_000;
}

/** Draws the share card to a 1080×1350 PNG. */
function svgToPng(markup: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('No canvas'));
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No PNG'))), 'image/png');
    };
    img.onerror = () => reject(new Error('SVG not drawn'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}
const TAB_ICONS: Record<Tab, string> = { today: 'today', league: 'league', moves: 'moves', emblems: 'star', invite: 'invite', howto: 'help' };

export class DemoApp {
  private state: DemoState | null = null;
  private tab: Tab = 'today';
  private notice: { text: string; error: boolean; card?: ActionCard } | null = null;
  /** Which form of the money card is open: save or withdraw. */
  private moneyMode: 'deposit' | 'withdraw' = 'deposit';
  /** The folded blocks of Hoy, as the participant left them. */
  private moneyOpen = false;
  private moreOpen = false;
  /** The payroll has just arrived and Hoy has not shown it yet. */
  private payrollArrived = false;
  /** Date in Madrid of the last load, to notice a new day when the page comes back. */
  private loadedOn = '';
  /** Last value shown of each figure, so a changed one can pulse. */
  private readonly lastFigures = new Map<string, string>();
  private readonly seen = new Set<string>();
  private sessionTracked = false;
  private inflight = 0;
  /** Current step of the tutorial, or null when it is not running. */
  private coachStep: number | null = null;
  private closeCoach: (() => void) | null = null;
  /** Answers of the first survey, to show the saver type once. */
  private profileAnswers: Record<string, string> | null = null;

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

  /** The page is visible again: on a new day it reloads, so the month and the payroll are today's. */
  resume(): Promise<void> {
    return this.state && this.loadedOn !== madridDate() ? this.refresh() : Promise.resolve();
  }

  private async load(): Promise<void> {
    this.loadedOn = madridDate();
    try {
      this.state = await this.receivePayroll(await this.deps.api.state());
    } catch (err) {
      this.state = null;
      if (err instanceof ApiError && err.status === 401) return this.show(this.loginScreen());
      if (err instanceof ApiError && err.code === 'no_demo') return this.show(this.welcomeScreen());
      if (err instanceof ApiError && err.code === 'closing') return this.show(this.closingScreen());
      return this.show(this.errorScreen(err));
    }
    const s = this.state;
    if (s.reserved) return this.show(await this.reservedScreen(s));
    if (!this.sessionTracked) {
      this.sessionTracked = true;
      this.deps.events.track('session_started', { day: s.day });
    }
    const lossDay = s.rules.shocks.find(x => x.type === 'vault_loss')?.day ?? 0;
    if (s.pendingSurveys.includes(1) && !this.wasSeen('survey-1-skipped')) return this.show(this.startSurveyScreen());
    if (this.profileAnswers) return this.show(this.profileScreen(this.profileAnswers));
    if (s.pendingSurveys.includes(lossDay)) return this.show(await this.lossScreen(lossDay));
    if (s.finished) return this.show(await this.finalScreen());
    const lastClosed = s.day - 1;
    if (s.group === 'league' && lastClosed >= 1 && !this.wasSeen(`result-${lastClosed}`)) return this.show(await this.resultScreen(lastClosed));
    this.show(await this.mainScreen());
    this.startCoach(s);
  }

  /** Entering is what pays the payroll: the first visit of each day receives it. */
  private async receivePayroll(s: DemoState): Promise<DemoState> {
    if (s.reserved || s.finished || s.payrollClaimed) return s;
    try {
      await this.deps.api.payroll();
      this.payrollArrived = true;
    } catch (err) {
      // Another tab got it first: the new state already has it. Otherwise Hoy offers to try again.
      if (!(err instanceof ApiError && err.code === 'payroll_claimed')) return s;
    }
    return this.deps.api.state();
  }

  // ------------------------------------------------------------------ plumbing

  private show(screen: HTMLElement): void {
    this.closeCoach?.();
    this.closeCoach = null;
    const before = this.root.querySelector('[data-screen]')?.getAttribute('data-screen');
    this.root.replaceChildren(screen);
    // A different screen starts at its top, so nothing that comes first (an expense to pay) stays out of sight.
    if (before !== undefined && before !== screen.dataset.screen) document.documentElement.scrollTop = 0;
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
  private act(operation: () => Promise<string | ActionCard | null>): Promise<void> {
    return this.busy(() => this.runOperation(operation));
  }

  private async runOperation(operation: () => Promise<string | ActionCard | null>): Promise<void> {
    try {
      const done = await operation();
      if (done === null) this.notice = null;
      else this.notice = typeof done === 'string' ? { text: done, error: false } : { text: done.text, error: false, card: done };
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
      notice?.card ? actionCard(notice.card)
        : notice ? h('p', { class: notice.error ? 'notice notice-error' : 'notice', role: 'status' }, notice.text) : null,
      ...content.filter((c): c is Node => Boolean(c)),
      // The main screen has it in its header; login has no session to leave.
      ['login', 'today', 'league', 'moves', 'emblems', 'invite', 'howto'].includes(screenId) ? null : this.exitButton('btn-text exit'),
      h('p', { class: 'slogan' }, SLOGAN),
    );
  }

  private button(label: string, action: string, onClick: () => void, kind: 'primary' | 'secondary' = 'primary', disabled = false): HTMLButtonElement {
    return h('button', { type: 'button', class: `btn btn-${kind}`, 'data-action': action, disabled, onclick: () => onClick() }, label);
  }

  private exitButton(cls: string): HTMLButtonElement {
    return h('button', { type: 'button', class: cls, 'data-action': 'exit', onclick: () => void this.exit() }, 'Salir');
  }

  /** Closes the session. The progress stays in the account; the months keep closing every night. */
  private exit(): Promise<void> {
    return this.busy(async () => {
      try {
        await this.deps.events.flush();
        await this.deps.api.logout();
      } catch {
        this.notice = { text: 'No se ha podido cerrar la sesión. Inténtalo de nuevo.', error: true };
        return this.load();
      }
      // Nothing of this session stays in memory for the next person on the device.
      this.state = null;
      this.tab = 'today';
      this.moneyMode = 'deposit';
      this.moneyOpen = false;
      this.moreOpen = false;
      this.payrollArrived = false;
      this.notice = null;
      this.sessionTracked = false;
      this.coachStep = null;
      this.profileAnswers = null;
      this.lastFigures.clear();
      this.seen.clear();
      this.show(this.exitedScreen());
    });
  }

  private exitedScreen(): HTMLElement {
    return this.frame('login', false,
      h('h1', {}, 'Has salido del reto'),
      h('p', {}, 'Tu progreso está guardado. Los meses se siguen cerrando cada noche: vuelve mañana para recibir tu nómina y mantener la racha.'),
      h('a', { class: 'btn btn-primary', href: this.deps.loginUrl, 'data-action': 'login' }, 'Volver a entrar'),
      h('a', { class: 'btn btn-secondary', href: '/', 'data-action': 'home' }, 'Ir a la página de inicio'),
    );
  }

  private monthLabel(day: number): string {
    return MONTHS[(day - 1) % MONTHS.length] ?? '';
  }

  // ------------------------------------------------------------------ simple screens

  private loginScreen(): HTMLElement {
    return this.frame('login', false,
      h('h1', {}, 'El reto de 21 días'),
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

  /** Guided start: three short steps about the challenge, then the objective. */
  private welcomeScreen(): HTMLElement {
    const objective = h('input', { type: 'text', inputmode: 'decimal', name: 'objective', value: '30', 'aria-describedby': 'objective-help' });
    const consent = h('input', { type: 'checkbox', name: 'consent' });
    const emails = h('input', { type: 'checkbox', name: 'emails' });
    const steps: [string, string, Node][] = [
      ['Cada día real es un mes', 'En 21 días vives 21 meses de ahorro: siete trimestres. Entra una vez al día: con un minuto basta.',
        monthDial({ day: 1, days: 21, monthsPerQuarter: null, history: [], progress: 0.62, center: '21', caption: 'meses' })],
      ['Tu día, en un toque', 'Así se cumple un mes:',
        h('ol', { class: 'gestures' },
          h('li', {}, h('span', {}, h('strong', {}, 'Entra. '), 'Tu nómina llega sola a tu Cuenta.')),
          h('li', {}, h('span', {}, h('strong', {}, 'Pulsa «Ahorrar». '), 'Tu objetivo pasa al Ahorro y cumples el mes.')),
          h('li', {}, h('span', {}, h('strong', {}, 'Vuelve mañana. '), 'Cada noche se cierra un mes y empieza el siguiente.')))],
      ['Como en la vida real', 'Habrá un gasto inesperado, una paga extra y un día en que la estrategia del Ahorro pierde valor. El reto entrena a reaccionar sin romper el hábito.',
        h('p', { class: 'safe-note' }, 'Usamos dinero de prueba (nEUR): no tiene valor y no hay dinero real en juego.')],
    ];
    const total = steps.length + 1;
    const panels: HTMLElement[] = [];
    const dots = h('div', { class: 'stepper-dots', 'aria-hidden': 'true' }, ...Array.from({ length: total }, () => h('span', {})));
    const counter = h('p', { class: 'stepper-count', 'aria-live': 'polite' });
    const go = (i: number): void => {
      panels.forEach((p, j) => { p.hidden = j !== i; });
      [...dots.children].forEach((d, j) => d.classList.toggle('on', j <= i));
      counter.textContent = `Paso ${i + 1} de ${total}`;
    };
    steps.forEach(([title, text, visual], i) => {
      panels.push(h('section', { class: 'step-panel', 'data-step': i + 1 },
        h('div', { class: 'step-visual' }, visual),
        h('h1', {}, title),
        h('p', { class: 'lede' }, text),
        h('div', { class: 'step-nav' },
          i > 0 ? this.button('Atrás', `step-back-${i + 1}`, () => go(i - 1), 'secondary') : null,
          this.button(i === steps.length - 1 ? 'Elegir mi objetivo' : 'Siguiente', `step-next-${i + 1}`, () => go(i + 1)))));
    });
    panels.push(h('section', { class: 'step-panel', 'data-step': total },
      h('h1', {}, 'Elige tu objetivo'),
      h('p', { class: 'lede' }, 'Cuánto quieres ahorrar cada mes del reto. Mejor uno que puedas mantener que uno que impresione.'),
      h('label', { class: 'field field-big' }, 'Tu objetivo de ahorro al mes (nEUR)', objective),
      h('p', { id: 'objective-help', class: 'help' }, 'Puedes subirlo cuando quieras. Si lo bajas, el cambio cuenta desde el día siguiente.'),
      h('label', { class: 'check' }, emails, ' Avísame por correo los días que aún no haya ahorrado y mándame mi resultado al terminar. Puedo dejarlo cuando quiera.'),
      h('label', { class: 'check' }, consent, ' Acepto que se registren métricas de uso anónimas para mejorar N0Loss. El reto funciona igual si no lo aceptas.'),
      h('div', { class: 'step-nav' },
        this.button('Atrás', `step-back-${total}`, () => go(total - 2), 'secondary'),
        this.button('Empezar el reto', 'start', () => {
          const cents = parseNEUR(objective.value);
          if (cents === null) {
            this.notice = { text: 'Escribe un objetivo válido, por ejemplo 30.', error: true };
            void this.refresh();
            return;
          }
          void this.act(async () => {
            const res = await this.deps.api.start(cents, consent.checked, this.deps.utm, emails.checked);
            return res.reserved && res.startsOn ? `Plaza reservada. Tu reto empieza el ${spanishDay(res.startsOn)}.` : '¡Empieza el reto! Hoy es tu mes de enero.';
          });
        })),
    ));
    const screen = this.frame('welcome', true,
      h('div', { class: 'stepper' }, h('div', { class: 'stepper-head' }, dots, counter), ...panels));
    go(0);
    return screen;
  }

  /** The first survey: one question at a time, with the options as cards. */
  private startSurveyScreen(): HTMLElement {
    const ids = this.state?.surveyQuestions?.['1'] ?? [];
    const questions = ids.map(id => SURVEY_QUESTIONS[id]).filter((q): q is NonNullable<typeof q> => q !== undefined);
    const counter = h('p', { class: 'stepper-count', 'aria-live': 'polite' });
    const guide = h('div', { class: 'survey-cero' });
    let at = 0;
    const go = (i: number): void => {
      at = Math.max(0, Math.min(panels.length - 1, i));
      panels.forEach((p, j) => { p.hidden = j !== at; });
      counter.textContent = `Pregunta ${at + 1} de ${panels.length}`;
      guide.replaceChildren(cero(((at + 1) / panels.length) * 21, 21));
      back.hidden = at === 0;
      submit.hidden = at < panels.length - 1;
      next.hidden = at === panels.length - 1;
    };
    const panels = questions.map(q => h('fieldset', { class: 'option-cards', 'data-question': q.id },
      h('legend', {}, q.label),
      ...(q.options ?? []).map(([value, label]) => h('label', { class: 'option-card' },
        h('input', { type: 'radio', name: q.id, value }), h('span', {}, label)))));
    const back = this.button('Atrás', 'survey-back', () => go(at - 1), 'secondary');
    const next = this.button('Siguiente', 'survey-next', () => go(at + 1));
    const submit = this.button('Ver mi perfil', 'survey-submit', () => {
      const answers: Record<string, string> = {};
      for (const input of screen.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')) answers[input.name] = input.value;
      if (Object.keys(answers).length === 0) return this.skipStartSurvey();
      void this.act(async () => {
        await this.deps.api.survey(1, answers);
        this.profileAnswers = answers;
        return null;
      });
    });
    const screen = this.frame('survey-1', false,
      h('div', { class: 'survey-head' }, guide, h('div', {}, h('h1', {}, '¿Cómo ahorras tú?'), counter)),
      ...panels,
      h('div', { class: 'step-nav' }, back, next, submit),
      h('p', { class: 'help' }, 'Es voluntario. Usamos las respuestas para darte un consejo y para saber a quién ayuda más el reto. No cambian tus premios.'),
      h('button', { type: 'button', class: 'btn-text', 'data-action': 'survey-skip', onclick: () => this.skipStartSurvey() }, 'Ahora no'));
    go(0);
    return screen;
  }

  private skipStartSurvey(): void {
    this.markSeen('survey-1-skipped');
    this.deps.events.track('survey_skipped', { surveyDay: 1 });
    void this.refresh();
  }

  private profileScreen(answers: Record<string, string>): HTMLElement {
    const type = SAVER_TYPES[answers.saving_style ?? ''];
    const tip = SAVER_TIPS[answers.saving_obstacle ?? ''];
    return this.frame('profile', false,
      h('section', { class: 'card profile-card', 'data-card': 'profile' },
        cero(21, 21, 'happy'),
        h('p', { class: 'profile-kicker' }, type ? 'Tu forma de ahorrar' : 'Gracias por tus respuestas'),
        h('h1', {}, type?.name ?? 'Todo listo'),
        type ? h('p', {}, type.text) : null),
      tip ? h('section', { class: 'card' }, h('h2', {}, 'Un consejo para ti'), h('p', {}, tip)) : null,
      h('p', { class: 'help' }, 'Es solo una orientación a partir de tus respuestas. No cambia tu reto ni tus premios.'),
      this.button('Empezar', 'profile-continue', () => {
        this.profileAnswers = null;
        void this.refresh();
      }));
  }

  // ------------------------------------------------------------------ tutorial

  /** Runs on the first days, once; it can be repeated from «Cómo funciona». */
  private startCoach(s: DemoState): void {
    if (this.tab !== 'today') return;
    if (this.coachStep === null) {
      if (s.day > 3 || this.wasSeen('tutorial')) return;
      this.coachStep = 0;
      this.deps.events.track('tutorial_started', { day: s.day });
    }
    const screen = this.root.querySelector<HTMLElement>('[data-screen]');
    if (!screen) return;
    const finish = (): void => {
      this.coachStep = null;
      this.markSeen('tutorial');
      void this.deps.events.flush();
    };
    const steps = this.coachSteps(s);
    this.closeCoach = mountCoach(screen, steps, this.coachStep, {
      onStep: i => {
        if (i !== this.coachStep || i === 0) this.deps.events.track('tutorial_step', { step: steps[i]?.id ?? '' });
        this.coachStep = i;
      },
      onSkip: step => {
        this.deps.events.track('tutorial_skipped', { step: step.id });
        finish();
      },
      onEnd: () => {
        this.deps.events.track('tutorial_completed');
        finish();
      },
    });
  }

  private coachSteps(s: DemoState): CoachStep[] {
    const saved = s.netTodayCents >= s.objectiveCents;
    return [
      { id: 'hello', title: '¡Hola! Soy Cero', text: 'Soy el 0 de N0Loss: aquí la idea es no perder ni un mes. Te enseño a jugar en un minuto.' },
      { id: 'dial', target: '.month-dots', title: 'Tus meses', text: `Cada punto es un mes: tienes ${num(s.rules.days, 0)}. Hoy juegas ${this.monthLabel(s.day)}. Cuando ahorras tu objetivo, su punto se enciende en verde.` },
      { id: 'payroll', target: '.payroll-done', title: 'Tu nómina ya está aquí', text: 'Llega sola la primera vez que entras cada día. Si un día no entras, ese mes no la recibes.' },
      { id: 'deposit', target: '[data-action="save-goal"]', press: true, done: saved, title: 'Ahora, ahorra', text: 'Pulsa el botón iluminado: tu objetivo pasa de tu Cuenta a tu Ahorro y cumples el mes.' },
      { id: 'wallet', target: '.tiles', title: 'Tus cifras', text: 'Arriba, lo que has ahorrado. «Para ti» es lo que genera, simulado. Abajo, lo que queda en tu Cuenta para el día a día.' },
      { id: 'tabs', target: 'nav.tabs', title: 'Aquí tienes lo demás', text: s.group === 'league' ? 'En Liga ves cómo vas y si optas al premio. En Movimientos, todo lo que has hecho.' : 'En Movimientos tienes todo lo que has hecho.' },
      { id: 'tomorrow', title: 'Y mañana, otro mes', text: 'Esta noche se cierra el mes. Vuelve mañana y ahorra: con un toque al día basta.' },
    ];
  }

  private surveyScreen(day: number): HTMLElement {
    const ids = this.state?.surveyQuestions?.[String(day)] ?? [];
    const questions = ids.map(id => SURVEY_QUESTIONS[id]).filter((q): q is NonNullable<typeof q> => q !== undefined);
    const fields = new Map<string, HTMLSelectElement | HTMLTextAreaElement>();
    const items = questions.map(q => {
      const control = q.text
        ? h('textarea', { name: q.id, rows: 3 })
        : h('select', { name: q.id }, h('option', { value: '' }, 'Elige una respuesta'), ...(q.options ?? []).map(([value, label]) => h('option', { value }, label)));
      fields.set(q.id, control);
      return h('label', { class: 'field' }, q.label, control);
    });
    return this.frame(`survey-${day}`, false,
      h('h1', {}, 'Una pregunta rápida'),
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
    // The close also counts what was saved or withdrawn that day: shown apart, so the loss is not hidden by it.
    const from = Math.floor(before.savingsCents);
    const to = Math.floor(after.savingsCents);
    const strategy = to - from - after.netCents;
    const signed = (cents: number): string => `${cents > 0 ? '+' : ''}${nEUR(cents)}`;
    return this.frame('loss', true,
      h('h1', {}, 'La estrategia ha perdido valor'),
      h('p', {}, `Al cierre del día ${lossDay}, la estrategia donde está el Ahorro de tu grupo ha perdido un ${pct(lossBps)} de su valor. En ella está el ${pct(s.rules.investedBps)} de tu Ahorro. Es una pérdida simulada para que veas cómo funciona el riesgo.`),
      h('dl', { class: 'figures' },
        h('dt', {}, 'Tu Ahorro antes'), h('dd', {}, nEUR(from)),
        after.netCents !== 0 ? h('dt', {}, after.netCents > 0 ? 'Lo que ahorraste ese día' : 'Lo que sacaste ese día') : null,
        after.netCents !== 0 ? h('dd', {}, signed(after.netCents)) : null,
        h('dt', {}, 'Resultado de la estrategia'), h('dd', { class: 'loss-figure', 'data-figure': 'loss' }, signed(strategy)),
        h('dt', {}, 'Tu Ahorro ahora'), h('dd', {}, nEUR(to)),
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

  /** What the closed month left you: the yield of your savings, the prize and the stars. */
  private gainsCard(day: number, r: DayResult, stars: number): HTMLElement {
    const yieldCents = Math.round(r.earnedCents ?? 0) || 0;
    const prize = r.prizeCents ?? 0;
    const tile = (id: string, name: string, label: string, value: string, on: boolean): HTMLElement =>
      h('li', { class: on ? 'gain on' : 'gain', 'data-gain': id }, icon(name), h('span', {}, label), h('strong', {}, value));
    return h('section', { class: 'card gains', 'data-card': 'gains' },
      h('h2', {}, `Lo que te deja ${this.monthLabel(day)}`),
      h('ul', { class: 'gain-list' },
        tile('yield', 'deposit', 'Rendimiento simulado', `${yieldCents > 0 ? '+' : ''}${nEUR(yieldCents)}`, yieldCents > 0),
        tile('prize', 'prize', 'Premio', prize > 0 ? `+${nEUR(prize)}` : '—', prize > 0),
        tile('stars', 'star', 'Estrellas', stars > 0 ? `+${num(stars, 0)}` : '—', stars > 0)));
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
          return { kind: 'prize', text: `Has cobrado ${nEUR(res.amountCents)} en tu Cuenta.`, cents: res.amountCents, from: 'Premio', to: 'Cuenta' };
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
    const isHabit = qr.stars.scheme === 'habit';
    let closeText: HTMLElement | null = null;
    if (q?.close) {
      const won = (r.prizeCents ?? 0) > 0;
      closeText = h('section', { class: won ? 'card prize-hero quarter-close' : 'card quarter-close', 'data-card': 'quarter-close' },
        won ? confetti() : null,
        won ? icon('prize') : null,
        h('h2', {}, `Cierre del trimestre ${q.quarter}`),
        won
          ? h('p', { class: 'prize-win' }, '¡Tu constancia tiene premio! ', h('strong', {}, nEUR(r.prizeCents ?? 0)))
          : q.aspirant
            ? h('p', {}, `Eras aspirante y esta vez no te ha tocado: subes en el turno de tu escalón (${q.quartersWithoutPrize + 1 === 1 ? '1 trimestre' : `${num(q.quartersWithoutPrize + 1, 0)} trimestres`} sin premio). ${isHabit ? 'Sumas tus estrellas de Paciencia.' : 'Te llevas tus estrellas de Órbita.'}`)
            : s.teamAccount
              ? h('p', {}, 'Las cuentas del equipo de N0Loss no optan a premios: tu racha y tus estrellas se calculan igual, pero no ocupas plaza.')
              : h('p', {}, `Este trimestre no has sido aspirante: hace falta cumplir los ${num(qr.monthsPerQuarter, 0)} meses, llevar racha de al menos ${num(qr.rungs[0]?.fromMonths ?? 0, 0)} y tener ${nEUR(s.rules.minBalanceForPrizeCents)} en el Ahorro.`),
        qp ? h('p', { class: 'help' }, `${num(qp.aspirants, 0)} aspirantes; han cobrado ${num(qp.winners, 0)}: ${num(qp.baseSlots, 0)} plazas de la liga${qp.extraSlots ? ` y ${num(qp.extraSlots, 0)} que ha comprado el patrocinador` : ''}.`) : null,
      );
    }
    return this.frame('result', true,
      h('section', { class: r.complied ? 'result-head ok' : 'result-head' },
        h('span', { class: 'result-badge', 'aria-hidden': 'true' }, r.complied ? '✓' : '–'),
        h('div', {},
          h('h1', {}, `Resultado de ${this.monthLabel(day)} (día ${day})`),
          h('p', {}, r.complied ? 'Cumpliste tu objetivo.' : 'Este mes no llegaste a tu objetivo.'))),
      (r.prizeCents ?? 0) > 0 ? closeText : null,
      (r.prizeCents ?? 0) > 0 ? this.claimSection(day, r, s.rules) : null,
      this.gainsCard(day, r, total),
      closeText ? ((r.prizeCents ?? 0) > 0 ? null : closeText) : (q ? h('p', { class: 'help' }, q.compliedMonths === q.month
        ? `Vas cumpliendo todos los meses del trimestre. La bolsa se reparte en el cierre del día ${closeDay}.`
        : `Este trimestre ya no puedes aspirar al premio, pero tu racha y tus estrellas siguen contando. La bolsa se reparte en el cierre del día ${closeDay}.`) : null),
      (r.prizeCents ?? 0) > 0 ? null : this.claimSection(day, r, s.rules),
      this.button('Continuar', 'result-continue', () => {
        this.markSeen(`result-${day}`);
        void this.refresh();
      }),
      h('details', { class: 'card fold', 'data-fold': 'result' },
        h('summary', {}, 'Ver detalle'),
        q ? h('dl', { class: 'figures result-figures' },
          h('dt', {}, 'Trimestre'), h('dd', {}, `${num(q.quarter, 0)} · mes ${num(q.month, 0)} de ${num(qr.monthsPerQuarter, 0)}`),
          h('dt', {}, 'Meses cumplidos del trimestre'), h('dd', {}, `${num(q.compliedMonths, 0)} de ${num(q.month, 0)}`),
          h('dt', {}, 'Escalón de racha'), h('dd', {}, q.rung > 0 ? `${num(q.rung, 0)} de ${num(qr.rungs.length, 0)}` : 'Aún sin escalón'),
          h('dt', {}, 'Ahorro nuevo que cuenta'), h('dd', {}, nEUR(q.countedCents)),
          q.recycledCents > 0 ? h('dt', {}, 'Pendiente de devolver') : null, q.recycledCents > 0 ? h('dd', {}, nEUR(q.recycledCents)) : null,
        ) : null,
        stars.length ? h('section', { class: 'fold-body' },
          h('h2', {}, 'Estrellas de este cierre'),
          h('ul', {}, ...stars.map(([k, v]) => h('li', {}, `${STAR_LABELS[k] ?? k}: ${num(Number(v), 0)}`))),
        ) : null,
        r.pool ? h('p', { class: 'help' }, r.pool.adsCents > 0
          ? `Bolsa del trimestre hasta hoy: ${nEUR(r.pool.totalCents)} (rendimiento del mes ${nEUR(r.pool.yieldCents)}, anuncios ${nEUR(r.pool.adsCents)}, patrocinio ${nEUR(r.pool.sponsorCents)}).`
          : `Bolsa del trimestre hasta hoy: ${nEUR(r.pool.totalCents)} (rendimiento del mes ${nEUR(r.pool.yieldCents)}, patrocinio ${nEUR(r.pool.sponsorCents)}).`) : null),
      r.complied ? this.shareSection(s, q?.close && q.compliedMonths === qr.monthsPerQuarter ? `Trimestre ${num(q.quarter, 0)} cumplido` : null) : null,
      h('p', { class: 'yield-notice' }, yieldNotice(s.rules)),
      h('p', { class: 'help' }, STARS_NOTICE),
    );
  }

  // ------------------------------------------------------------------ final (last day)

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
    const league = s.group === 'league';
    const primary: [Tab, string][] = league
      ? [['today', 'Hoy'], ['league', 'Liga'], ['moves', 'Movimientos'], ['emblems', s.rules.model === 'quarterly' ? 'Estrellas' : 'Emblemas']]
      : [['today', 'Hoy'], ['moves', 'Movimientos']];
    const secondary: [Tab, string][] = [['invite', 'Invitar'], ['howto', 'Cómo funciona']];
    if (![...primary, ...secondary].some(([t]) => t === this.tab)) this.tab = 'today';
    this.markSeen(`tab-${this.tab}`);
    const tabButton = ([t, label]: [Tab, string], cls: string): HTMLButtonElement =>
      h('button', { type: 'button', class: t === this.tab ? `${cls} active` : cls, 'data-tab': t, 'aria-current': t === this.tab ? 'page' : undefined, onclick: () => {
        this.tab = t;
        void this.refresh();
      } }, cls === 'tab' ? icon(TAB_ICONS[t]) : null, h('span', {}, label));
    const head = h('header', { class: 'app-head' },
      // Hoy says who and which month in its own card.
      this.tab === 'today' ? null : h('div', { class: 'app-who' },
        h('span', { class: 'app-alias' }, s.alias),
        h('span', { class: 'app-day' }, `${capitalize(this.monthLabel(s.day))}, mes ${num(s.day, 0)} de ${num(s.rules.days, 0)}`)),
      h('nav', { class: 'app-links', 'aria-label': 'Más' }, ...secondary.map(t => tabButton(t, 'link-tab')), this.exitButton('link-tab')));
    const nav = h('nav', { class: 'tabs', 'aria-label': 'Secciones' }, ...primary.map(t => tabButton(t, 'tab')));
    const content = this.tab === 'league' ? await this.leagueTab()
      : this.tab === 'moves' ? await this.movementsTab()
        : this.tab === 'emblems' ? this.emblemsTab()
          : this.tab === 'invite' ? await this.inviteTab()
            : this.tab === 'howto' ? this.howtoTab()
              : this.todayTab();
    // Every tab shows amounts in nEUR, so all of them carry the money header.
    const screen = this.frame(this.tab, true, head, content, nav);
    screen.classList.add('with-tabs');
    return screen;
  }

  /** A figure that pulses when its value changed since the last render. */
  private figure(name: string, text: string, tag: 'dd' | 'strong' = 'dd'): HTMLElement {
    const before = this.lastFigures.get(name);
    this.lastFigures.set(name, text);
    return h(tag, { 'data-figure': name, class: before !== undefined && before !== text ? 'figure bump' : 'figure' }, text);
  }

  /** An amount with its unit in small, so the figure leads. */
  private money(name: string, cents: number): HTMLElement {
    const el = this.figure(name, num(cents / 100, 2), 'strong');
    el.append(h('small', {}, ' nEUR'));
    return el;
  }

  /** The card of figures of the Hoy screen: months, savings and what they have given so far. */
  private board(s: DemoState, reached: boolean): HTMLElement {
    const qr = s.group === 'league' ? s.rules.quarterly : null;
    const history = s.history ?? [];
    const complied = history.filter(x => x.complied).length + (reached ? 1 : 0);
    const tile = (cls: string, label: string, ...value: Node[]): HTMLElement => h('div', { class: `tile ${cls}`.trim() }, h('span', { class: 'tile-label' }, label), ...value);
    const months = (s.streak ?? 0) + (reached ? 1 : 0);
    const weight = qr?.rungs.filter(x => months > 0 && x.fromMonths <= months).at(-1)?.weight ?? null;
    const stars = Object.values(s.stars ?? {}).reduce((sum, v) => sum + Number(v ?? 0), 0);
    const earned = Math.round(s.totals?.earnedCents ?? 0) || 0;
    return h('div', { class: 'board' },
      h('div', { class: 'board-head' },
        h('img', { src: '/favicon.svg', alt: '', width: 28, height: 28 }),
        h('strong', { class: 'board-name' }, s.alias),
        h('span', {}, `${num(s.day, 0)} de ${num(s.rules.days, 0)}`)),
      monthDots({ day: s.day, days: s.rules.days, group: 3, history, reached }),
      h('div', { class: 'tiles' },
        tile('tile-wide', 'Has ahorrado', this.money('savings', s.savings.valueCents)),
        qr ? tile('tile-dark', 'Escalón', this.figure('rung', weight === null ? '–' : `×${num(weight, 0)}`, 'strong'))
          : tile('tile-dark', 'Cumplidos', this.figure('complied', num(complied, 0), 'strong')),
        tile(earned < 0 ? 'tile-loss' : 'tile-yield', 'Para ti', this.money('earned', earned)),
        qr ? tile('', 'Premios', this.money('prizes', s.totals?.prizeCents ?? 0)) : null,
        qr ? tile('tile-stars', 'Estrellas', h('span', { class: 'tile-star' }, icon('star'), this.figure('stars', num(stars, 0), 'strong')))
          : tile('tile-goal', 'Objetivo', this.money('objective', s.objectiveCents)),
        h('div', { class: 'tile tile-account' }, this.money('account', s.accountCents), h('span', {}, 'en tu Cuenta'))),
    );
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
        if (cents !== null) void deposit(cents);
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
          this.moneyOpen = false;
          return { kind: 'withdrawal', text: 'Has retirado.', cents, from: 'Ahorro', to: 'Cuenta' };
        });
      }, 'secondary'),
    );
    setMode(this.moneyMode);

    // One tap complies the month: what is missing, or what still fits if the Cuenta or the cap fall short.
    const quick = Math.min(toGoal, room);
    const month = this.monthLabel(s.day);
    const short = (cents: number): string => `${num(cents / 100, 2)} nEUR`;
    const title = reached ? '¡Cumples!' : toGoal === s.objectiveCents && quick === toGoal ? `Ahorra ${short(toGoal)} y cumples ${month}` : `Te faltan ${short(toGoal)} para cumplir ${month}`;
    const deposit = (cents: number): Promise<void> => this.act(async () => {
      const res = await this.deps.api.deposit(cents);
      this.moneyOpen = false;
      return { kind: 'deposit', text: res.objectiveReached ? '¡Objetivo cumplido!' : 'Has ahorrado.', cents, from: 'Cuenta', to: 'Ahorro' };
    });
    const stage = h('section', { class: reached ? 'stage reached' : 'stage', 'data-card': 'today-goal' },
      celebrate ? confetti() : null,
      h('span', { class: 'stage-pill' }, `${capitalize(month)} · mes ${num(s.day, 0)}`),
      h('h1', {}, title),
      h('div', { class: 'stage-goal' },
        h('p', {}, this.figure('net-today', nEUR(s.netTodayCents), 'strong'), ` de ${nEUR(s.objectiveCents)}`),
        h('div', { class: 'stage-bar', role: 'progressbar', 'aria-label': 'Progreso de tu objetivo de hoy', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(progress * 100) },
          h('span', { style: `width: ${progress * 100}%` }))),
      reached
        ? h('p', { class: 'stage-note' }, s.day === r.days ? 'Esta noche se cierra el último mes. Vuelve mañana a ver tu resultado.' : 'Esta noche se cierra el mes. Vuelve mañana.')
        : quick > 0 ? h('div', { class: 'stage-save' },
          this.button(`Ahorrar ${short(quick)}`, 'save-goal', () => void deposit(quick)),
          h('p', { class: 'stage-note' }, `Tu Cuenta quedará en ${short(s.accountCents - quick)}.`)) : null,
      s.objectiveNextCents !== null ? h('p', { class: 'stage-note' }, `Desde mañana tu objetivo será ${nEUR(s.objectiveNextCents)}.`) : null,
      this.board(s, reached),
      league && r.quarterly ? this.quarterStrip(s, r.quarterly) : null,
    );
    // An expense to pay goes before saving: it uses the same money.
    const event = s.event ? this.eventCard(s) : null;
    const eventFirst = s.event?.type === 'expense' && !s.eventResolved;

    return h('div', { class: 'today' },
      this.leagueNews(s),
      this.payrollRow(s),
      eventFirst ? event : null,
      stage,
      this.guideCard(s, reached),
      league && !r.quarterly && s.calendarChallenge ? h('p', { class: 'challenge' },
        `Reto de ${month}: ${s.calendarChallenge}. Cumple tu objetivo hoy sin retirar nada y suma ${r.calendarChallengeEmblems} emblemas.`,
        r.doubleEmblemDays.includes(s.day) ? ' Hoy los emblemas valen el doble.' : '') : null,
      league ? this.chainCard(s) : null,
      eventFirst ? null : event,
      this.emailOffer(s, reached),
      this.fold('money', 'Otro importe o retirar',
        h('section', { class: 'fold-body money', 'data-guide': 'save' },
          h('div', { class: 'segmented', role: 'group', 'aria-label': 'Ahorrar o retirar' }, depositTab, withdrawTab),
          h('label', { class: 'field field-big' }, 'Importe (nEUR)', amount),
          h('div', { class: 'shortcuts chips' },
            quick > 0 ? this.button(`Mi objetivo (${nEUR(quick)})`, 'fill-goal', () => { amount.value = num(quick / 100, 2); }, 'secondary') : null,
            room > 0 ? this.button(`Todo (${nEUR(room)})`, 'fill-all', () => { amount.value = num(room / 100, 2); }, 'secondary') : null,
          ),
          depositPanel,
          withdrawPanel)),
      this.fold('more', s.founderPot ? 'Más: vídeos, Premio fundador y objetivo' : 'Más: vídeos y objetivo',
        h('section', { class: 'fold-body ads' },
          h('div', { class: 'ads-head' },
            h('span', { class: 'ad-icon', 'aria-hidden': 'true' }, '▶'),
            h('div', {}, h('h2', {}, 'Vídeos de anunciantes'), h('p', { class: 'help' }, league && r.adPoolCents > 0
              ? `Hasta ${r.maxAdsPerDay} al día, si quieres. En el reto, cada vídeo suma ${nEUR(r.adPoolCents)} a la bolsa de prueba de tu liga. ${r.quarterly ? 'No da estrellas.' : 'No da puntos.'}`
              : `Hasta ${r.maxAdsPerDay} al día, si quieres. No suman a la bolsa, no dan ${r.quarterly ? 'estrellas ni emblemas' : 'puntos'} y no cuentan para el Premio fundador.`)),
          ),
          adDots(r.maxAdsPerDay - (s.adsRemaining ?? 0), r.maxAdsPerDay),
          (s.adsRemaining ?? 0) > 0
            ? this.button(`Ver un vídeo (quedan ${s.adsRemaining ?? 0})`, 'ad', () => void this.watchAd(), 'secondary')
            : h('p', { class: 'help' }, 'Ya has visto los vídeos de hoy.')),
        this.founderPotCard(s),
        h('section', { class: 'fold-body objective-change' },
          h('h2', {}, 'Cambiar el objetivo'),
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
          }, 'secondary'))),
      h('p', { class: 'yield-notice' }, yieldNotice(r)),
    );
  }

  /** For whoever started without a league: what has changed, until they close it. */
  private leagueNews(s: DemoState): HTMLElement | null {
    if (s.group !== 'league' || !s.leagueFromDay || this.wasSeen('league-news')) return null;
    const close = (): void => {
      this.markSeen('league-news');
      void this.refresh();
    };
    return h('section', { class: 'card league-news' },
      h('h2', {}, 'Ahora juegas en la liga'),
      h('p', {}, 'Conservas tu ahorro y los meses que has cumplido. Desde ahora ganas estrellas' + (s.teamAccount
        ? ' y ves la liga entera. Las cuentas del equipo no optan a premios.'
        : ' y, si cumples todo el trimestre, puedes optar a los premios.')),
      h('div', { class: 'card-actions' },
        this.button('Ver mi liga', 'league-news-open', () => {
          this.tab = 'league';
          close();
        }),
        this.button('Entendido', 'league-news-close', close, 'secondary')));
  }

  /** Once today is done, offers the emails to whoever does not have them; closing it is for good. */
  private emailOffer(s: DemoState, reached: boolean): HTMLElement | null {
    if (!reached || s.emailUpdates !== false || s.day >= s.rules.days || this.wasSeen('email-offer')) return null;
    return h('section', { class: 'card email-offer' },
      h('h2', {}, '¿Te avisamos si un día se te pasa?'),
      h('p', {}, 'Un correo por la tarde, solo los días que aún no hayas ahorrado, y tu resultado al terminar.'),
      h('div', { class: 'card-actions' },
        this.button('Sí, avisadme', 'emails-on', () => void this.setEmails(true)),
        this.button('No, gracias', 'emails-no', () => {
          this.markSeen('email-offer');
          void this.refresh();
        }, 'secondary')));
  }

  private async setEmails(enabled: boolean): Promise<void> {
    await this.act(async () => {
      await this.deps.api.emails(enabled);
      return enabled ? 'Te avisaremos por correo. Puedes quitarlo en «Cómo funciona».' : 'No te enviaremos más correos del reto.';
    });
  }

  /** The payroll of the day, received on entering. The button only shows if it could not arrive. */
  private payrollRow(s: DemoState): HTMLElement {
    const month = this.monthLabel(s.day);
    if (!s.payrollClaimed) {
      return h('section', { class: 'card payroll', 'data-guide': 'payroll' },
        h('span', { class: 'coin', 'aria-hidden': 'true' }),
        h('div', {}, h('h2', {}, 'Tu nómina no ha llegado'), h('p', { class: 'help' }, 'No hemos podido ingresarla. Prueba otra vez.')),
        this.button('Volver a intentarlo', 'payroll', () => void this.refresh()));
    }
    const bonus = s.event?.type === 'bonus' ? s.event.cents ?? 0 : 0;
    const fresh = this.payrollArrived;
    this.payrollArrived = false;
    return h('p', { class: fresh ? 'payroll-done coin-drop' : 'payroll-done', role: fresh ? 'status' : undefined },
      h('span', { class: 'coin', 'aria-hidden': 'true' }),
      h('span', {}, bonus > 0 ? `Nómina de ${month} y paga extra` : `Nómina de ${month}`),
      h('strong', {}, `+${num((s.rules.payrollCents + bonus) / 100, 2)} nEUR`));
  }

  /** A block closed by default that stays as the participant left it when the screen reloads. */
  private fold(name: 'money' | 'more', label: string, ...content: (Node | null)[]): HTMLElement {
    const details = h('details', { class: 'card fold', 'data-fold': name }, h('summary', {}, label), ...content);
    details.open = name === 'money' ? this.moneyOpen : this.moreOpen;
    details.addEventListener('toggle', () => {
      if (!details.isConnected) return;
      if (name === 'money') this.moneyOpen = details.open;
      else this.moreOpen = details.open;
    });
    return details;
  }

  /**
   * The guided first days: a checklist of the day's gestures and of the tabs to discover.
   * It shows on the first days until every step is done or the participant hides it.
   */
  private guideCard(s: DemoState, reached: boolean): HTMLElement | null {
    if (this.wasSeen('guide-hidden') || s.day > 3) return null;
    const league = s.group === 'league';
    const steps: { id: string; done: boolean; title: string; text: string; tab?: Tab }[] = [
      { id: 'save', done: reached, title: 'Pasa tu objetivo al Ahorro', text: 'Pulsa el botón grande de «Ahorrar».' },
      { id: 'moves', done: this.wasSeen('tab-moves'), title: 'Mira tus movimientos', text: 'Cada nómina y cada ahorro, con su registro.', tab: 'moves' },
      ...(league ? [{ id: 'league', done: this.wasSeen('tab-league'), title: 'Descubre tu liga', text: 'Cómo va tu trimestre y cuántas plazas hay.', tab: 'league' as Tab }] : []),
    ];
    const done = steps.filter(x => x.done).length;
    const next = steps.find(x => !x.done) ?? null;
    if (!next && this.wasSeen('guide-complete')) return null;
    if (!next) this.markSeen('guide-complete');
    return h('section', { class: 'card guide', 'data-card': 'guide' },
      h('div', { class: 'guide-head' },
        h('h2', {}, next ? 'Tus primeros pasos' : '¡Ya sabes cómo va!'),
        h('span', { class: 'guide-count' }, `${num(done, 0)} de ${num(steps.length, 0)}`)),
      meter(done / steps.length, 'Pasos completados'),
      h('ol', { class: 'guide-steps' }, ...steps.map(x => h('li', { class: x.done ? 'done' : x === next ? 'next' : undefined },
        h('span', { class: 'guide-mark', 'aria-hidden': 'true' }, x.done ? '✓' : ''),
        h('div', {},
          h('strong', {}, x.title, x.done ? h('span', { class: 'sr-only' }, ' (hecho)') : null),
          h('p', { class: 'help' }, x.text)),
        !x.done && x.tab ? h('button', { type: 'button', class: 'btn btn-ghost', 'data-action': `guide-${x.id}`, onclick: () => {
          this.tab = x.tab ?? 'today';
          void this.refresh();
        } }, 'Ver') : null))),
      h('button', { type: 'button', class: 'btn-text', 'data-action': 'guide-hide', onclick: () => {
        this.markSeen('guide-hidden');
        void this.refresh();
      } }, next ? 'Ocultar la guía' : 'Cerrar'),
    );
  }

  /** v3: where today stands in the quarter, on the Hoy tab. */
  private quarterStrip(s: DemoState, qr: QuarterlyRules): HTMLElement {
    const q = s.provisional?.quarter ?? null;
    const month = ((s.day - 1) % qr.monthsPerQuarter) + 1;
    const quarter = Math.floor((s.day - 1) / qr.monthsPerQuarter) + 1;
    const closeDay = quarter * qr.monthsPerQuarter;
    // The provisional close counts today as failed until the objective is reached: today is pending,
    // so what matters is whether every earlier month of the quarter was complied.
    const compliedToday = s.provisional?.complied === true;
    const doneBefore = (q?.compliedMonths ?? 0) - (compliedToday ? 1 : 0);
    const last = month === qr.monthsPerQuarter;
    let text: string;
    if (doneBefore < month - 1) text = `Este trimestre ya no aspiras al premio, pero tu racha y tus estrellas siguen contando hasta el día ${closeDay}.`;
    else if (compliedToday) text = last ? 'Has cumplido: aspiras al premio de esta noche.' : `Vas cumpliendo todos los meses: la bolsa se reparte el día ${closeDay}.`;
    else if (month === 1) text = 'Cumple tu objetivo hoy para empezar bien el trimestre.';
    else text = last ? 'Si cumples hoy, aspiras al premio de esta noche.' : `Vas cumpliendo todos los meses: cumple hoy para seguir. La bolsa se reparte el día ${closeDay}.`;
    return h('p', { class: 'challenge quarter-strip', 'data-card': 'quarter' },
      `Trimestre ${num(quarter, 0)}, mes ${num(month, 0)} de ${num(qr.monthsPerQuarter, 0)}. `,
      text,
    );
  }

  /** v3: the league tab, the quarter as it stands with today's provisional close. */
  private quarterLeagueTab(s: DemoState, view: QuarterLeagueView, qr: QuarterlyRules): HTMLElement {
    const you = view.you;
    const monthsText = (n: number): string => (n === 1 ? '1 mes' : `${num(n, 0)} meses`);
    let headline = s.teamAccount ? 'Las cuentas del equipo no optan a premios' : 'Este trimestre ya no puedes aspirar';
    if (you?.winner) headline = `Cobras en este cierre: ${nEUR(you.prizeCents)} (provisional)`;
    else if (you?.onTrack && you.positionInRung !== null && you.projectedRungSlots !== null) {
      const standing = you.positionInRung <= you.projectedRungSlots ? 'vas en plaza de premio' : 'vas como aspirante';
      headline = you.todayPending ? `Si cumples hoy, ${standing}` : standing.charAt(0).toUpperCase() + standing.slice(1);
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
        you.onTrack && you.positionInRung !== null && you.projectedRungSlots !== null
          ? meter(you.positionInRung <= you.projectedRungSlots ? 1 : you.projectedRungSlots / you.positionInRung, 'Cerca de una plaza de premio')
          : null,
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
        rungLadder(qr.rungs, you?.rungAtClose ?? you?.rung ?? 0),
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
    const rules = new Map(starRules(qr));
    return h('div', { class: 'emblems stars' },
      h('h1', {}, 'Tus estrellas'),
      h('p', { class: 'stars-total', 'data-figure': 'stars-total' }, h('strong', {}, num(total, 0)), ' estrellas'),
      h('ul', { class: 'star-grid' }, ...starKeys(qr).map(k => {
        const label = STAR_LABELS[k] ?? k;
        const n = Number(totals[k as keyof typeof totals] ?? 0);
        return h('li', { class: n > 0 ? 'star-tile earned' : 'star-tile' },
          STAR_IMAGES[k] ? h('img', { class: 'star-art', src: STAR_IMAGES[k], alt: '', width: 64, height: 64 }) : icon('star'),
          h('strong', {}, label),
          h('span', { class: 'star-count' }, n > 0 ? `${num(n, 0)} ${n === 1 ? 'estrella' : 'estrellas'}` : 'Aún no'),
          h('p', { class: 'help' }, rules.get(k) ?? ''));
      })),
      h('p', { class: 'help' }, 'Las estrellas son lo único que se canjea. En el reto aún no se pueden canjear. En N0Loss se canjearán por premios, descuentos y mejoras en productos financieros de entidades socias.'),
      qr.badges ? this.badgesSection(s, qr) : null,
      h('p', { class: 'help' }, STARS_NOTICE),
    );
  }

  /** params v4: the emblems, kept in your savings record and never redeemed. */
  private badgesSection(s: DemoState, qr: QuarterlyRules): HTMLElement {
    const badges: Badges = s.badges ?? { fundador: false, embajador: 0 };
    const achievements = new Set(s.achievements ?? []);
    const complied = (s.history ?? []).filter(m => m.complied).length;
    const earnedOf = (key: BadgeKey): boolean =>
      key === 'fundador' ? badges.fundador : key === 'embajador' ? badges.embajador > 0 : achievements.has(key);
    return h('section', { class: 'badges', 'data-card': 'badges' },
      h('h2', {}, 'Tus emblemas'),
      h('p', { 'data-figure': 'record' }, `Tu historial: ${complied === 1 ? '1 mes cumplido' : `${num(complied, 0)} meses cumplidos`} y ${s.streak === 1 ? '1 mes' : `${num(s.streak ?? 0, 0)} meses`} de racha.`),
      h('ul', { class: 'badge-grid' }, ...badgeRules(qr).map(([key, rule]) => {
        const earned = earnedOf(key);
        const art = BADGES[key];
        const count = !earned ? 'Aún no' : key !== 'embajador' ? 'Lo tienes' : badges.embajador === 1 ? '1 persona' : `${num(badges.embajador, 0)} personas`;
        return h('li', { class: earned ? 'badge-tile earned' : 'badge-tile', 'data-badge': key },
          h('img', { class: 'badge-art', src: `/emblemas/${earned ? art.image : art.locked}.svg`, alt: '', width: 64, height: 64 }),
          h('strong', {}, art.label),
          h('span', { class: 'star-count' }, count),
          h('p', { class: 'help' }, rule));
      })),
      h('p', { class: 'help' }, BADGES_NOTICE));
  }

  /** params v4: a card with your streak and stars (no amounts) to share or download. */
  private shareSection(s: DemoState, milestone: string | null): HTMLElement | null {
    if (s.rules.quarterly?.stars.scheme !== 'habit') return null;
    const streak = s.streak ?? 0;
    if (streak <= 0) return null;
    const stars = Object.values(s.stars ?? {}).reduce((sum, v) => sum + Number(v ?? 0), 0);
    const markup = shareCardSvg({ streak, stars, milestone });
    const preview = h('img', { class: 'share-preview', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`, alt: `${shareSentence(streak)}. ${num(stars, 0)} estrellas.` });
    const text = `${shareSentence(streak)}. Reto de ahorro de 21 días:`;
    const url = `${this.deps.origin}/reto`;
    return h('section', { class: 'card share', 'data-card': 'share' },
      h('h2', {}, 'Compártelo'),
      preview,
      h('p', { class: 'help' }, 'La tarjeta enseña tu racha y tus estrellas. Ninguna cantidad.'),
      h('div', { class: 'share-actions' },
        this.button('Compartir', 'share-card', () => void this.shareCard(markup, text, url)),
        this.button('Descargar imagen', 'share-download', () => void this.downloadCard(markup), 'secondary')),
    );
  }

  private async shareCard(markup: string, text: string, url: string): Promise<void> {
    this.deps.events.track('card_shared', { via: 'share' });
    const png = await svgToPng(markup).catch(() => null);
    const file = png ? new File([png], 'n0loss-racha.png', { type: 'image/png' }) : null;
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text, url });
      else if (typeof navigator.share === 'function') await navigator.share({ text, url });
      else await this.downloadCard(markup);
    } catch {
      // Closing the share sheet is not an error.
    }
  }

  private async downloadCard(markup: string): Promise<void> {
    this.deps.events.track('card_shared', { via: 'download' });
    const png = await svgToPng(markup).catch(() => null);
    const blob = png ?? new Blob([markup], { type: 'image/svg+xml' });
    const link = h('a', { href: URL.createObjectURL(blob), download: png ? 'n0loss-racha.png' : 'n0loss-racha.svg' });
    document.body.append(link);
    link.click();
    link.remove();
  }

  /** params v4: a place reserved for the joint start, with the countdown to it. */
  private async reservedScreen(s: DemoState): Promise<HTMLElement> {
    const account = await this.deps.api.account().catch(() => null);
    const startsOn = s.startsOn ?? '';
    const target = madridMidnight(startsOn);
    const daysEl = h('strong', { 'data-figure': 'days-left' });
    const hoursEl = h('strong', { 'data-figure': 'hours-left' });
    const tick = (): void => {
      const left = Math.max(0, target - Date.now());
      daysEl.textContent = String(Math.floor(left / 86_400_000));
      hoursEl.textContent = String(Math.floor((left % 86_400_000) / 3_600_000));
      if (left === 0 && timer !== null) {
        clearInterval(timer);
        void this.refresh();
      }
    };
    const timer: ReturnType<typeof setInterval> | null = typeof setInterval === 'function' ? setInterval(() => { if (!daysEl.isConnected) { if (timer !== null) clearInterval(timer); return; } tick(); }, 60_000) : null;
    tick();
    return this.frame('reserved', true,
      h('section', { class: 'reserved-hero' },
        h('p', { class: 'reserved-kicker' }, 'Plaza reservada'),
        h('h1', {}, `Tu reto empieza el ${spanishDay(startsOn)}`),
        h('div', { class: 'reserved-count', role: 'timer', 'aria-label': 'Tiempo hasta el inicio' },
          h('div', {}, daysEl, h('span', {}, 'días')),
          h('div', {}, hoursEl, h('span', {}, 'horas'))),
        h('p', { class: 'lede' }, `Empiezas a la vez que el resto de tu cohorte. Ese día te escribimos y, al entrar, recibes tu primera nómina de prueba.`)),
      h('section', { class: 'card' },
        h('h2', {}, 'Lo que ya tienes'),
        h('ul', { class: 'reserved-list' },
          h('li', {}, `Tu objetivo: ${nEUR(s.objectiveCents)} al mes.`),
          h('li', {}, `${num(s.rules.days, 0)} días, uno por mes, con la nómina de prueba de ${nEUR(s.rules.payrollCents)}.`),
          h('li', {}, 'Ya estás en la lista de espera de N0Loss.'))),
      h('section', { class: 'card' },
        h('h2', {}, 'Mientras tanto'),
        h('p', {}, 'Invita a alguien con tu enlace. Si cumple tres meses del reto, ganas el emblema Embajador.'),
        this.inviteLink(this.refLink(account?.ref_code ?? null), `El ${spanishDay(startsOn)} empiezo un reto de ahorro de 21 días, gratis y con dinero de prueba. ¿Lo hacemos juntos?`)),
      h('p', { class: 'help' }, MONEY_HEADER),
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
        : 'Hoy es tu turno: entra y no retires nada para cobrar el bote en el cierre.') : null,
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
      return h('section', { class: 'card event' }, h('h2', {}, e.label), h('p', {}, `Hoy recibes ${nEUR(e.cents ?? 0)} más con la nómina.`));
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
          return { kind: 'expense', text: 'Imprevisto pagado.', cents: cost, from: cents >= cost ? 'Ahorro' : cents > 0 ? 'Cuenta y Ahorro' : 'Cuenta', to: 'Imprevisto' };
        });
      }),
    );
  }

  /** Premio fundador (founderPot): the amount N0Loss announces and the participant's progress to qualify. */
  private founderPotCard(s: DemoState): HTMLElement | null {
    const pot = s.founderPot;
    if (!pot) return null;
    const progress = Math.min(1, pot.activeDays / pot.requiredActiveDays);
    return h('section', { class: 'fold-body founder-pot', 'data-card': 'founder-pot' },
      h('h2', {}, 'Premio fundador'),
      h('div', { class: 'founder-amount' },
        h('span', { class: 'help' }, 'Próximo premio'), h('strong', { 'data-figure': 'founder-pot' }, pot.amountCents === null ? 'N0Loss lo anunciará antes del reparto' : `${(pot.amountCents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € (anunciado el ${new Date(`${pot.asOf ?? ''}T12:00:00Z`).toLocaleDateString('es-ES')})`),
      ),
      pot.eligible
        ? h('p', { class: 'ok' }, 'Ya cumples el requisito para optar al Premio fundador.')
        : h('p', {}, `Para optar, ahorra en el reto al menos ${pot.requiredActiveDays} días distintos (recibir la nómina o ver vídeos no cuenta): llevas ${pot.activeDays}.`),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Días para optar al Premio fundador', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(progress * 100) },
        h('span', { style: `width:${Math.round(progress * 100)}%` })),
      h('p', { class: 'help' }, FOUNDER_POT_NOTICE, ' ', h('a', { href: '/bases#r15' }, 'Bases del Premio fundador'), '.'),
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
        h('p', { class: 'help' }, s.group === 'league' && s.rules.adPoolCents > 0 ? `Al terminar, suma ${nEUR(s.rules.adPoolCents)} a la bolsa de tu liga.` : 'Es un anuncio de prueba y no suma a la bolsa.'),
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
      return res.poolCents > 0 ? `Tu vídeo suma ${nEUR(res.poolCents)} a la bolsa de prueba de tu liga.` : 'Vídeo completado.';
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

  /** Movimientos: your own movements, newest first, each with its testnet transaction. */
  private async movementsTab(): Promise<HTMLElement> {
    const view: MovementsView = await this.deps.api.movements();
    const moves = view.movements;
    const sum = (kinds: Movement['kind'][]): number => moves.filter(m => kinds.includes(m.kind)).reduce((t, m) => t + m.cents, 0);
    const income = sum(['payroll', 'bonus', 'prize']);
    const saved = sum(['deposit']) - sum(['withdrawal']);
    const spent = sum(['expense']);
    const byDay = new Map<number, Movement[]>();
    for (const m of moves) byDay.set(m.day, [...(byDay.get(m.day) ?? []), m]);
    const explorer = 'https://stellar.expert/explorer/testnet';
    const onChain = moves.filter(m => m.txHash).length;
    return h('div', { class: 'moves' },
      h('h1', {}, 'Movimientos'),
      h('dl', { class: 'totals' },
        h('div', {}, h('dt', {}, 'Ha entrado'), h('dd', { 'data-figure': 'moves-income' }, nEUR(income))),
        h('div', {}, h('dt', {}, 'Ahorrado (neto)'), h('dd', { 'data-figure': 'moves-saved' }, nEUR(saved))),
        h('div', {}, h('dt', {}, 'Imprevistos'), h('dd', {}, nEUR(spent)))),
      h('section', { class: view.testnet ? 'card chain-status on' : 'card chain-status', 'data-card': 'testnet' },
        h('h2', {}, view.testnet ? 'Registrado en Stellar testnet' : 'Registro en testnet en pausa'),
        view.testnet
          ? h('p', {}, `${num(onChain, 0)} de ${num(moves.length, 0)} movimientos ya tienen su transacción en Stellar testnet, la red de pruebas de Stellar. Los demás se están enviando.`)
          : h('p', {}, 'Ahora mismo la demo guarda tus movimientos solo en N0Loss. Cuando el registro en Stellar testnet esté activo, cada uno tendrá aquí el enlace a su transacción.'),
        view.stellarAccount ? h('a', { class: 'btn btn-ghost', href: `${explorer}/account/${view.stellarAccount}`, target: '_blank', rel: 'noopener', 'data-action': 'account-explorer' },
          icon('link'), ' Ver mi cuenta en testnet') : null),
      moves.length === 0
        ? h('section', { class: 'card empty' },
          h('h2', {}, 'Aún no hay movimientos'),
          h('p', {}, 'Tu nómina de hoy aparecerá aquí cuando llegue.'),
          this.button('Ir a Hoy', 'moves-today', () => {
            this.tab = 'today';
            void this.refresh();
          }))
        : h('div', { class: 'move-days' }, ...[...byDay.entries()].map(([day, list]) => h('section', { class: 'move-day' },
          h('h2', {}, `${capitalize(this.monthLabel(day))}, mes ${num(day, 0)}`),
          h('ul', { class: 'move-list' }, ...list.map(m => this.movementRow(m, view.testnet, explorer)))))),
      h('p', { class: 'help' }, 'Las cantidades son nEUR de prueba. El rendimiento del Ahorro no aparece como movimiento: se ve en el valor de tu Ahorro.'),
    );
  }

  private movementRow(m: Movement, testnet: boolean, explorer: string): HTMLElement {
    const kinds: Record<Movement['kind'], [string, string, '+' | '−' | '']> = {
      payroll: ['Nómina', 'A tu Cuenta', '+'],
      bonus: ['Paga extra', 'A tu Cuenta', '+'],
      prize: ['Premio cobrado', 'A tu Cuenta', '+'],
      deposit: ['Ahorro', 'De Cuenta a Ahorro', ''],
      withdrawal: ['Retirada', 'De Ahorro a Cuenta', ''],
      expense: ['Imprevisto', 'Sale de tu Cuenta', '−'],
    };
    const [title, flow, sign] = kinds[m.kind] ?? ['Movimiento', '', ''];
    const time = new Date(m.occurredAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
    return h('li', { class: `move move-${m.kind}`, 'data-kind': m.kind },
      icon(m.kind),
      h('div', { class: 'move-main' },
        h('strong', {}, m.reason && m.kind !== 'prize' ? `${title}: ${m.reason}` : title),
        h('span', { class: 'help' }, `${flow} · ${time}`)),
      h('div', { class: 'move-side' },
        h('span', { class: 'move-amount' }, `${sign}${nEUR(m.cents)}`),
        m.txHash
          ? h('a', { class: 'tx-chip', href: `${explorer}/tx/${m.txHash}`, target: '_blank', rel: 'noopener', 'data-action': 'move-tx', title: m.txHash }, 'Ver en testnet')
          : testnet ? h('span', { class: 'tx-chip pending' }, 'Enviando') : null),
    );
  }

  private refLink(code: string | null): string | null {
    return code ? `${this.deps.origin}/?invita=${encodeURIComponent(code)}` : null;
  }

  /** The personal link with its two ways to share it, or how to get it if it did not load. */
  private inviteLink(link: string | null, message: string): HTMLElement {
    if (!link) {
      return h('div', { class: 'invite-link' },
        h('p', { class: 'help' }, 'No hemos podido cargar tu enlace.'),
        this.button('Volver a intentarlo', 'invite-retry', () => void this.refresh(), 'secondary'));
    }
    return h('div', { class: 'invite-link' },
      h('p', { class: 'link', 'data-figure': 'invite-link' }, link),
      this.button('Copiar enlace', 'invite-copy', () => {
        this.deps.events.track('invite_sent', { via: 'copy' });
        const copied = navigator.clipboard ? navigator.clipboard.writeText(link).then(() => true, () => false) : Promise.resolve(false);
        void this.act(async () => (await copied ? 'Enlace copiado.' : 'No se ha podido copiar: mantén pulsado el enlace para copiarlo.'));
      }),
      h('a', { class: 'btn btn-secondary', 'data-action': 'invite-whatsapp', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(`${message} ${link}`)}`,
        onclick: () => this.deps.events.track('invite_sent', { via: 'whatsapp' }) }, 'Enviar por WhatsApp'));
  }

  private async inviteTab(): Promise<HTMLElement> {
    const account = await this.deps.api.account().catch(() => null);
    const code = account?.ref_code ?? null;
    const link = this.refLink(code);
    const counts = code ? await this.deps.api.referral(code).catch(() => null) : null;
    return h('div', { class: 'invite' },
      h('h1', {}, 'Invita a alguien'),
      h('p', {}, `Una invitación cuenta cuando la persona se registra con tu enlace, confirma su email y completa ${account?.challenge_days_required ?? 'varios'} días reales del reto.`),
      this.inviteLink(link, 'Estoy en un reto de ahorro de 21 días, gratis y con dinero de prueba. ¿Te apuntas?'),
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
        h('li', {}, `Cada día real es un mes. La primera vez que entras cada día recibes una nómina de prueba de ${nEUR(r.payrollCents)} en tu Cuenta. Si no entras, no la recibes.`),
        h('li', {}, `Pasas a tu Ahorro lo que quieras, hasta ${nEUR(r.capCents)}. Tu objetivo mínimo es de ${nEUR(r.minObjectiveCents)} al mes.`),
        h('li', {}, `Lo que genera el Ahorro se reparte así: ${pct(r.split.userBps)} para ti, ${pct(r.split.poolBps)} para la bolsa de la liga y ${pct(r.split.treasuryBps)} para N0Loss.`),
        ...(s.group === 'league' && r.quarterly ? quarterlyHowto(r.quarterly).map(text => h('li', {}, text)) : []),
        s.group === 'league' && !r.quarterly ? h('li', {}, `En la liga sumas puntos por constancia, mejora y racha. Cada mes cobra el mejor ${pct(r.cutBps ?? 0)}, según su puesto.`) : null,
        s.group === 'league' && !r.quarterly ? h('li', {}, 'Un mes sin cumplir por trimestre no rompe tu racha: solo la congela. Y si se rompe, volver a cumplir te da emblemas de regreso.') : null,
        s.group === 'league' && !r.quarterly ? h('li', {}, 'Si empatas a puntos con otras personas, os repartís a partes iguales el premio de los puestos que ocupáis: no importa a qué hora cumpliste.') : null,
        s.group === 'league' && r.chain ? h('li', {}, chainNotice(r.chain)) : null,
      ),
      this.button('Repetir el tutorial', 'tutorial-again', () => {
        this.coachStep = 0;
        this.deps.events.track('tutorial_started', { day: s.day, again: true });
        this.tab = 'today';
        void this.refresh();
      }, 'secondary'),
      h('p', {}, howItWorksNotice(r)),
      h('p', { class: 'yield-notice' }, yieldNotice(r)),
      s.group === 'league' ? h('p', { class: 'help' }, prizesNotice(r)) : null,
      h('section', { class: 'card' },
        h('h2', {}, 'Correos del reto'),
        h('p', {}, s.emailUpdates ? 'Te escribimos los días que aún no has ahorrado y al terminar el reto.' : 'Podemos escribirte los días que aún no hayas ahorrado y mandarte tu resultado al terminar.'),
        s.emailUpdates
          ? this.button('Dejar de recibirlos', 'emails-off', () => void this.setEmails(false), 'secondary')
          : this.button('Activar los correos', 'emails-on', () => void this.setEmails(true), 'secondary')),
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
