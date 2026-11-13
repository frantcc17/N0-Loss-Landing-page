// Tiny DOM helpers. Text always goes through textContent, never innerHTML.

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | undefined | ((event: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function') el.addEventListener(key.replace(/^on/, '').toLowerCase(), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const euro = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

/** 1234 cents → "12,34 nEUR". */
export const nEUR = (cents: number): string => `${euro.format(cents / 100)} nEUR`;
/** 450 bps → "4,5 %". */
export const pct = (bps: number): string => `${plain.format(bps / 100)} %`;
export const num = (value: number, digits = 1): string => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value);

/** Parses "12,5" or "12.5" nEUR into cents; null if invalid. */
export function parseNEUR(text: string): number | null {
  const normalised = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return null;
  return Math.round(Number(normalised) * 100);
}
