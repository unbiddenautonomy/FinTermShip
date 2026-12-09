/**
 * Term cards from the server. The app ships with no term names (src/data/skeleton.json); a
 * term's meaning, examples and questions arrive on its card. The app asks for a
 * card only when the learner does something that shows it: starts a lesson,
 * opens a term, deals a round (worker/cards.ts). There is no download of
 * everything given so far, and nothing is kept on the device: cards live in
 * memory for this session and go when the page closes or someone else signs in.
 * Desk cases, games and modes never come whole: the server deals one round
 * at a time without its answers (src/lib/modes/roundApi.ts).
 */
import { applyCards, clearTerms, hasCard, termById } from './content';
import { loadTerms, resetTermAsks } from './terms';
import { resetRoundStatus } from './modes/roundApi';
import { resetFastTrack } from './fasttrackApi';
import type { Card } from './types';

// ---------- Talking to the server ----------
class CardsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface CardsReply {
  version: string;
  at: number;
  cards: Record<string, Card>;
  /** Asked-for terms the server would not give (yet), and why. */
  refused?: string[];
  reason?: string;
}

/** As in roundApi: a request that never answers must not leave the screen waiting for ever. */
const WAIT_MS = 15_000;

async function call(method: 'POST', path: string, body?: unknown): Promise<CardsReply> {
  let res: Response;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    res = await fetch(`/api/${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: stop.signal,
    });
  } catch {
    throw new CardsError(0, stop.signal.aborted ? 'The server took too long to answer. Check your connection and try again.' : 'You seem to be offline. Try again when you are back online.');
  } finally {
    clearTimeout(timer);
  }
  if (!(res.headers.get('content-type') ?? '').includes('application/json')) throw new CardsError(503, 'The term cards are not available here.');
  const data = (await res.json()) as CardsReply & { error?: string };
  if (!res.ok) throw new CardsError(res.status, data.error ?? 'Something went wrong.');
  return data;
}

let account: string | null = null;

/** Put what the server sent where the app reads it. */
function apply(from: { cards: Record<string, Card> }) {
  applyCards(from.cards);
}

export type CardsStatus = 'loading' | 'ready' | 'offline' | 'signed-out' | 'error';

/**
 * Start a signed-in session: fetch the names of the terms this account has reached (the path
 * and its counts need them), and nothing else until the learner does something. Signing in as
 * someone else drops the last account's terms and cards from memory, and any cards an older
 * version of the app kept on this device are deleted.
 */
export async function startCards(email: string): Promise<CardsStatus> {
  if (account !== email) {
    if (account) clearTerms();
    tried.clear();
    resetTermAsks();
    resetRoundStatus();
    resetFastTrack();
    account = email;
  }
  forgetStoredCards();
  const failed = await loadTerms();
  if (!failed) return 'ready';
  return /offline/i.test(failed) ? 'offline' : 'error';
}

/** Delete what earlier versions of the app kept on the device (IndexedDB and the last account's email). */
let forgotten = false;
function forgetStoredCards() {
  if (forgotten) return;
  forgotten = true;
  try {
    indexedDB.deleteDatabase('fintermship-cards');
  } catch {
    // No IndexedDB here: nothing was stored.
  }
  try {
    localStorage.removeItem('fintermship-cards-account');
  } catch {
    // Private browsing.
  }
}

/** Every card at once, for `npm run dev`, which has no server. Never part of the production build. */
export async function loadAllCardsForDev(): Promise<CardsStatus> {
  if (import.meta.env.DEV) {
    await import('./syllabus');
    const { buildCards } = await import('./cardData');
    applyCards(Object.fromEntries(buildCards()));
    return 'ready';
  }
  return 'error';
}

/**
 * Get the cards for these terms, just before a screen shows them. Resolves to
 * null when every card is here, or to a sentence saying why not.
 */
export async function ensureCards(ids: string[]): Promise<string | null> {
  const need = [...new Set(ids)].filter((id) => termById.has(id) && !hasCard(id));
  if (!need.length) return null;
  if (import.meta.env.DEV) return loadAllCardsForDev().then(() => null);
  try {
    let reason: string | undefined;
    // The server takes a screen's worth (MAX_IDS in worker/cards.ts) at a time.
    for (let i = 0; i < need.length; i += 80) {
      const reply = await call('POST', 'cards', { ids: need.slice(i, i + 80) });
      apply(reply);
      reason ??= reply.reason;
    }
    if (need.some((id) => !hasCard(id))) return reason ?? 'Some of these terms could not be loaded. Try again in a moment.';
    return null;
  } catch (e) {
    if (e instanceof CardsError && e.status === 401) return 'Your session has ended. Reload the page to sign in again.';
    return e instanceof Error ? e.message : 'Something went wrong.';
  }
}

const tried = new Set<string>();

/**
 * Fetch these cards in the background, for a screen that shows terms the
 * learner has met (a term sheet, a unit's list). Each term is asked for once a
 * session, so a screen that redraws doesn't ask again; one that failed can be
 * asked for again after a short wait.
 */
export function wantCards(ids: string[]): void {
  const need = [...new Set(ids)].filter((id) => termById.has(id) && !hasCard(id) && !tried.has(id));
  if (!need.length) return;
  for (const id of need) tried.add(id);
  void ensureCards(need).then((failed) => {
    if (failed) setTimeout(() => need.forEach((id) => tried.delete(id)), 30_000);
  });
}
