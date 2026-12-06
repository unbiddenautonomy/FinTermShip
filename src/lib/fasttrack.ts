/**
 * The fast track: the admin's own drill for desk and market talk (greeks, hedges, dealer
 * positioning, vol, decay, order flow). Built for speed: a one-minute brief per deck, then
 * rapid questions where an answer only counts as fluent when it is right and quick.
 *
 * Picking from options only proves you recognise a line, so it takes an item two boxes and
 * no further. From there it is asked with no options: say the answer, show it, and mark
 * yourself. Fluent therefore means it was produced from memory, on a day it was due.
 *
 * The content never ships with the app: the Worker sends it to the admin account alone
 * (worker/fasttrack.ts). This file is the rules: what an answer does to an item's record,
 * and which items a round asks.
 */
import { addDays } from './dates';

/** `sum` is a desk sum: four numbers to choose from, and time to work it out. */
export type FastKind = 'decode' | 'say' | 'reply' | 'misuse' | 'snap' | 'sum';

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
  /** The day its dated facts (rules, rates, timings) were last checked against current sources. */
  checked?: string;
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

/** From this box up an item is asked with no options: say it, show the answer, mark yourself. */
export const RECALL_BOX = 2;
/** First answers to give in a day. */
export const DAILY_TARGET = 30;
/** A deck's dated facts are due a fresh check after this many days. */
export const STALE_DAYS = 180;

/** Whether an item is asked from memory, with no options. A misuse item is its options, so never. */
export function asksRecall(item: Pick<FastItem, 'kind'>, state: FastState | undefined): boolean {
  return item.kind !== 'misuse' && (state?.b ?? 0) >= RECALL_BOX;
}

const words = (s: string) => s.trim().split(/\s+/).length;
/** Words a second allowed for reading. */
const READ_WPS = 3.5;
const readMs = (n: number) => Math.round(n / READ_WPS) * 1000;

/**
 * How quick is quick (ms). A two-way call is a reflex and four lines take ten seconds, once you
 * know the question. The first time, there is the line and every option to read, so the limit
 * allows for the reading. From memory there is only the line to read, then a beat to have the
 * answer. A sum always gets time to work out.
 */
export function fastMs(item: Pick<FastItem, 'kind' | 'q' | 'options'>, how: { seen?: boolean; recall?: boolean } = {}): number {
  const { seen = true, recall = false } = how;
  if (recall) return (item.kind === 'sum' ? 15000 : item.kind === 'snap' ? 3000 : 5000) + readMs(words(item.q));
  if (item.kind === 'sum') return seen ? 20000 : 25000;
  if (item.kind === 'snap') return seen ? 4000 : 6000;
  if (seen) return 10000;
  return Math.min(25000, Math.max(10000, 3000 + readMs(words(item.q) + item.options.reduce((n, o) => n + words(o), 0))));
}

/** Whether an answer that took `ms` was quick, for an item in this state, asked this way. */
export function wasQuick(item: FastItem, state: FastState | undefined, ms: number, recall = false): boolean {
  return ms <= fastMs(item, { seen: !!state, recall });
}

/**
 * What an answer does. Wrong: back to the start, due today. Right and quick: up a box.
 * Right but slow: it stays where it is (never below box 1) and comes back tomorrow.
 * Right on a question that was not due yet changes nothing but the count: asking it again
 * the same day is practice, and practice in one sitting must not look like memory.
 */
export function answerFast(rec: FastRecord, item: FastItem, right: boolean, ms: number, today: string, now: number, recall = false): FastRecord {
  const was = rec[item.id];
  const n = (was?.n ?? 0) + 1;
  if (right && was && was.due > today) return { ...rec, [item.id]: { ...was, at: now, n } };
  const quick = wasQuick(item, was, ms, recall);
  const b = !right ? 0 : quick ? Math.min(TOP_BOX, (was?.b ?? 0) + 1) : Math.max(1, was?.b ?? 0);
  const due = !right ? today : quick ? addDays(today, BOX_DAYS[b]) : addDays(today, 1);
  return { ...rec, [item.id]: { b, due, at: now, n, miss: (was?.miss ?? 0) + (right ? 0 : 1) } };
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

/**
 * A mixed round: what is due across every deck first (weakest first), then new questions in
 * learning order, from the first deck that still has any, so nothing new arrives from a deck
 * far ahead of where you have read. Only then, questions not yet due.
 */
export function pickMixed(decks: Pick<FastDeck, 'items'>[], rec: FastRecord, today: string, rng: () => number, size = ROUND_SIZE): FastItem[] {
  const box = (i: FastItem) => rec[i.id]?.b ?? 0;
  const all = shuffled(
    decks.flatMap((d) => d.items),
    rng,
  );
  const due = all.filter((i) => rec[i.id] && rec[i.id].due <= today).sort((x, y) => box(x) - box(y));
  const fresh = decks.flatMap((d) =>
    shuffled(
      d.items.filter((i) => !rec[i.id]),
      rng,
    ),
  );
  const later = all.filter((i) => rec[i.id] && rec[i.id].due > today).sort((x, y) => box(x) - box(y) || (rec[x.id].due < rec[y.id].due ? -1 : 1));
  return shuffled([...due, ...fresh, ...later].slice(0, size), rng);
}

/** The first deck, in learning order, with a question never asked: where new questions come from next. */
export function nextDeck<D extends Pick<FastDeck, 'items'>>(decks: D[], rec: FastRecord): D | undefined {
  return decks.find((d) => d.items.some((i) => !rec[i.id]));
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

/** One deck's score in a gap check. */
export interface GapRow {
  deck: string;
  asked: number;
  right: number;
  quick: number;
}

/** What the fast track keeps besides each item's record. */
export interface FastLog {
  /** The last gap check: when it was taken and each deck's score. */
  gap?: { at: number; rows: GapRow[] };
  /** Questions flagged as wrong or unclear, to be fixed in the content. `on: false` is a flag taken off. */
  flags?: Record<string, { on: boolean; at: number }>;
  /** First answers given, by day, for the daily target. The last two weeks are kept. */
  days?: Record<string, number>;
}

const KEEP_DAYS = 14;

/** Count one more first answer today. */
export function noteAnswer(log: FastLog | undefined, today: string): FastLog {
  const from = addDays(today, -KEEP_DAYS);
  const days = Object.fromEntries(Object.entries(log?.days ?? {}).filter(([d]) => d > from));
  days[today] = (days[today] ?? 0) + 1;
  return { ...log, days };
}

export function flagFast(log: FastLog | undefined, id: string, on: boolean, now: number): FastLog {
  return { ...log, flags: { ...log?.flags, [id]: { on, at: now } } };
}

export function flaggedIds(log: FastLog | undefined): string[] {
  return Object.entries(log?.flags ?? {})
    .filter(([, f]) => f.on)
    .sort((x, y) => y[1].at - x[1].at)
    .map(([id]) => id);
}

/** A gap check's rows, weakest deck first: fewest right, then fewest quick. */
export function rankGap(rows: GapRow[]): GapRow[] {
  return rows.filter((r) => r.asked > 0).sort((x, y) => x.right / x.asked - y.right / y.asked || x.quick / x.asked - y.quick / y.asked);
}

/** Two devices' logs: the later gap check, each flag's later state, and each day's higher count. */
export function mergeFastLog(a: FastLog | undefined, b: FastLog | undefined): FastLog {
  const out: FastLog = {};
  const gap = (a?.gap?.at ?? -1) >= (b?.gap?.at ?? -1) ? a?.gap : b?.gap;
  if (gap) out.gap = gap;
  if (a?.flags || b?.flags) {
    out.flags = { ...a?.flags };
    for (const [id, f] of Object.entries(b?.flags ?? {})) if (!out.flags[id] || f.at >= out.flags[id].at) out.flags[id] = f;
  }
  if (a?.days || b?.days) {
    out.days = { ...a?.days };
    for (const [d, n] of Object.entries(b?.days ?? {})) out.days[d] = Math.max(out.days[d] ?? 0, n);
  }
  return out;
}
