/**
 * The fast track: the admin's own drill for desk and market talk (greeks, hedges, dealer
 * positioning, vol, decay, order flow). Built for speed: a one-minute brief per deck, then
 * rapid questions where an answer only counts as fluent when it is right and quick.
 *
 * The content never ships with the app: the Worker sends it to the admin account alone
 * (worker/fasttrack.ts). This file is the rules: what an answer does to an item's record,
 * and which items a round asks.
 */
import { addDays } from './dates';

export type FastKind = 'decode' | 'say' | 'reply' | 'misuse' | 'snap';

export interface FastItem {
  id: string;
  kind: FastKind;
  /** Who is speaking, for a reply. */
  who?: string;
  /** The desk line, the plain sentence, the question asked, or the quick call. */
  q: string;
  /** The right option first. Shuffled when asked. */
  options: string[];
  why: string;
}

export interface FastBrief {
  /** The term or idea, as said on the desk. */
  t: string;
  line: string;
  /** The glossary term to look up for more, by name. */
  name?: string;
}

export interface FastDeck {
  id: string;
  /** The heading it is listed under. Decks come in the order to learn them. */
  group: string;
  name: string;
  blurb: string;
  brief: FastBrief[];
  items: FastItem[];
}

/** One item's record. */
export interface FastState {
  /** Box 0 to TOP_BOX: how firmly it is held. */
  b: number;
  /** The day it next comes up. */
  due: string;
  /** When it was last answered (ms), so two devices keep the later answer. */
  at: number;
  /** Times answered, and times answered wrong. */
  n: number;
  miss: number;
}

export type FastRecord = Record<string, FastState>;

/** Days until an item in each box comes back. */
export const BOX_DAYS = [0, 1, 3, 7, 21];
export const TOP_BOX = BOX_DAYS.length - 1;
/** From this box up, an item counts as fluent: right and quick, more than once, days apart. */
export const FLUENT_BOX = 3;
export const ROUND_SIZE = 15;

/** How quick is quick (ms). A two-way call is a reflex; the others have four lines to read. */
export function fastMs(item: Pick<FastItem, 'kind'>): number {
  return item.kind === 'snap' ? 4000 : 10000;
}

/**
 * What an answer does. Wrong: back to the start, due today. Right and quick: up a box.
 * Right but slow: it stays where it is (never below box 1) and comes back tomorrow.
 */
export function answerFast(rec: FastRecord, item: FastItem, right: boolean, ms: number, today: string, now: number): FastRecord {
  const was = rec[item.id];
  const quick = ms <= fastMs(item);
  const b = !right ? 0 : quick ? Math.min(TOP_BOX, (was?.b ?? 0) + 1) : Math.max(1, was?.b ?? 0);
  const due = !right ? today : quick ? addDays(today, BOX_DAYS[b]) : addDays(today, 1);
  return { ...rec, [item.id]: { b, due, at: now, n: (was?.n ?? 0) + 1, miss: (was?.miss ?? 0) + (right ? 0 : 1) } };
}

export interface FastCounts {
  total: number;
  /** Answered at least once. */
  seen: number;
  fluent: number;
  /** Seen, and due today or earlier. */
  due: number;
}

export function fastCounts(items: FastItem[], rec: FastRecord, today: string): FastCounts {
  let seen = 0;
  let fluent = 0;
  let due = 0;
  for (const i of items) {
    const s = rec[i.id];
    if (!s) continue;
    seen++;
    if (s.b >= FLUENT_BOX) fluent++;
    if (s.due <= today) due++;
  }
  return { total: items.length, seen, fluent, due };
}

function shuffled<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The items for a round: what is due first (weakest first), then new ones, and only then
 * items not yet due (weakest first), so a round is never empty.
 */
export function pickFast(items: FastItem[], rec: FastRecord, today: string, rng: () => number, size = ROUND_SIZE): FastItem[] {
  const mixed = shuffled(items, rng);
  const box = (i: FastItem) => rec[i.id]?.b ?? 0;
  const due = mixed.filter((i) => rec[i.id] && rec[i.id].due <= today).sort((x, y) => box(x) - box(y));
  const fresh = mixed.filter((i) => !rec[i.id]);
  const later = mixed.filter((i) => rec[i.id] && rec[i.id].due > today).sort((x, y) => box(x) - box(y) || (rec[x.id].due < rec[y.id].due ? -1 : 1));
  // Asked in a mixed order, so the weak ones are not all at the front.
  return shuffled([...due, ...fresh, ...later].slice(0, size), rng);
}

/** Questions from each deck in a gap check. */
export const GAP_PER_DECK = 2;

/**
 * A gap check: a couple of questions from every deck, so one sitting shows which decks are weak.
 * From each deck it takes what has never been asked first, then what is held least firmly.
 */
export function pickGapCheck(decks: Pick<FastDeck, 'items'>[], rec: FastRecord, rng: () => number, per = GAP_PER_DECK): FastItem[] {
  const out: FastItem[] = [];
  for (const d of decks) {
    const mixed = shuffled(d.items, rng);
    const fresh = mixed.filter((i) => !rec[i.id]);
    const met = mixed.filter((i) => rec[i.id]).sort((x, y) => rec[x.id].b - rec[y.id].b);
    out.push(...[...fresh, ...met].slice(0, per));
  }
  return shuffled(out, rng);
}

/** Two devices' records: each item keeps its later answer. */
export function mergeFast(a: FastRecord | undefined, b: FastRecord | undefined): FastRecord {
  const out: FastRecord = { ...(a ?? {}) };
  for (const [id, s] of Object.entries(b ?? {})) if (!out[id] || s.at >= out[id].at) out[id] = s;
  return out;
}
