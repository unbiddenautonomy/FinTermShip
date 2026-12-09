/**
 * What this tab was doing, kept so a reload picks up where the learner was: a lesson, and a run of
 * a drill, a desk case or a mock round.
 *
 * A lesson is dealt by the server from a seed and each answer is marked against a one-off token,
 * so there is nothing in the address to bring one back (src/components/route.ts). What the page
 * holds is kept here instead: the dealt questions, where the learner had got to, and what they
 * had scored. The sealed tokens stay valid, so a resumed lesson is still marked by the server.
 *
 * It goes in `sessionStorage`, which belongs to the one tab and goes when the tab does. That is
 * on purpose: cards are never kept on this device between visits (src/lib/cards.ts), and a
 * lesson's questions are no more exposed here than they already are on the screen. It is written
 * only while a lesson is open, and cleared the moment one ends.
 */
import type { DealtPlan, DealtQuestion } from '../../worker/session';
import type { ModeId } from './modes/ids';

const KEY = 'fintermship-lesson';
/** The shape below. A saved lesson from an older version of the app is dropped rather than read. */
const VERSION = 2;

export interface SavedLesson {
  v: number;
  plan: DealtPlan;
  /** The questions as asked, including any retry queued at the end. */
  items: { q: DealtQuestion; retry: boolean }[];
  index: number;
  stats: { firstTryCorrect: number; firstTryTotal: number; reviewsCorrect: number; run: number; bestRun: number };
  missed: string[];
  /** An area test's terms answered right, scored when the test ends. */
  right: string[];
  mode?: Exclude<ModeId, 'path'>;
  /** The day it was started: a lesson left overnight is not resumed, because the schedule has moved on. */
  day: string;
  /** Who it belongs to, so signing in as someone else never lands in their lesson. */
  who: string;
}

export function saveLesson(s: SavedLesson): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private browsing, or the tab's storage is full: resuming is a convenience, so let it go.
  }
}

/** The lesson this tab was in, if it is this learner's and from today. */
export function savedLesson(who: string, day: string): SavedLesson | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SavedLesson;
    if (s?.v !== VERSION || s.who !== who || s.day !== day) return null;
    if (!s.plan || !Array.isArray(s.items) || !s.items.length) return null;
    if (typeof s.index !== 'number' || s.index < 0 || s.index >= s.items.length) return null;
    return s;
  } catch {
    return null;
  }
}

export function clearLesson(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}

export const LESSON_VERSION = VERSION;

const RUN_KEY = 'fintermship-run';
const RUN_VERSION = 1;

/** The screens that keep a run: a drill and a desk case have no address, a mock round has its own. */
export type RunKind = 'drill' | 'case' | 'mock';

/**
 * A run in flight. Nothing in a drill, a case or a mock round is recorded until it ends, so a
 * reload used to throw away everything the learner had done. Each screen says what it needs to
 * carry on in `state`, and reads it back when it opens again.
 */
export interface SavedRun<T = unknown> {
  v: number;
  kind: RunKind;
  /** The unit, or the mock round's name: a run is never restored into a different one. */
  at: string;
  /** The seed it was dealt from, so a drill rebuilds the same questions. */
  seed: number;
  state: T;
  day: string;
  who: string;
}

export function saveRun<T>(r: Omit<SavedRun<T>, 'v'>): void {
  try {
    sessionStorage.setItem(RUN_KEY, JSON.stringify({ ...r, v: RUN_VERSION }));
  } catch {
    // Private browsing, or the tab's storage is full: resuming is a convenience, so let it go.
  }
}

/** The run this tab was in, if it is this learner's, from today, and the one being asked about. */
export function savedRun<T>(kind: RunKind, who: string, day: string, at?: string): SavedRun<T> | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(RUN_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as SavedRun<T>;
    if (r?.v !== RUN_VERSION || r.kind !== kind || r.who !== who || r.day !== day) return null;
    if (at !== undefined && r.at !== at) return null;
    if (typeof r.at !== 'string' || !r.at || typeof r.seed !== 'number' || !r.state) return null;
    return r;
  } catch {
    return null;
  }
}

/** Any run this tab was in, whichever screen it belongs to: what the app needs to reopen one. */
export function savedAnyRun(who: string, day: string): SavedRun | null {
  for (const kind of ['drill', 'case', 'mock'] as RunKind[]) {
    const r = savedRun(kind, who, day);
    if (r) return r;
  }
  return null;
}

export function clearRun(): void {
  try {
    sessionStorage.removeItem(RUN_KEY);
  } catch {
    // Nothing was stored.
  }
}

export const RUN_SAVE_VERSION = RUN_VERSION;
