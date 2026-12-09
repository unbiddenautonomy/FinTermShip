/**
 * The lesson in flight, kept so a reload picks up where the learner was.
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
