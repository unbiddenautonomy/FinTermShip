/**
 * The fast track's decks, asked for once a visit. Only the admin's account is given them
 * (worker/fasttrack.ts). `npm run dev` has no server, so there the same decks are read in the
 * page, never in the production build.
 */
import { adminFastTrack } from './account';
import type { FastDeck } from './fasttrack';

let asked: Promise<FastDeck[]> | null = null;

export function loadFastTrack(): Promise<FastDeck[]> {
  asked ??= (async () => {
    if (import.meta.env.DEV) return (await import('../../worker/fasttrack')).fastTrack().decks;
    return (await adminFastTrack()).decks;
  })().catch((e: unknown) => {
    // Ask again next time.
    asked = null;
    throw e;
  });
  return asked;
}

/** Forget the decks (signing in as someone else on this device). */
export function resetFastTrack(): void {
  asked = null;
}
