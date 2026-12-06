/**
 * The admin's fast track (src/lib/fasttrack.ts): desk and market talk at speed. Its decks live
 * here and go to the admin account alone (GET /api/admin/fasttrack), whole and with their
 * answers: the admin can already look up any term, and marking each answer in the page keeps
 * the drill instant. Nothing here ships with the app (scripts/check-bundle.mjs).
 *
 * The last deck is the syllabus's own talk items for the trading-floor areas, so the lines
 * learners practise are in the admin's drill too.
 */
import data from '../src/data/fasttrack.json';
import talk from '../src/data/talk.json';
import { fullCategories } from '../src/lib/cardData';
import type { FastDeck, FastItem, FastKind } from '../src/lib/fasttrack';
import type { TalkItem } from '../src/lib/types';

/** Areas whose talk items join the drill: options, strategies, the order book, execution, the desk, market conditions and orders. */
export const TALK_AREAS = ['options', 'strategies', 'micro', 'execution', 'desk', 'conditions', 'trading'];

interface RawBrief {
  t: string;
  line: string;
  /** A term's id, for the glossary. */
  g?: string;
}

const built = (() => {
  const names = new Map<string, string>();
  const areaOf = new Map<string, string>();
  for (const c of fullCategories)
    for (const t of c.terms) {
      names.set(t.id, t.term);
      areaOf.set(t.id, c.id);
    }
  const decks: FastDeck[] = (data.decks as (Omit<FastDeck, 'brief' | 'items'> & { brief: RawBrief[]; items: (Omit<FastItem, 'kind'> & { kind: string })[] })[]).map((d) => ({
    id: d.id,
    group: d.group,
    name: d.name,
    blurb: d.blurb,
    ...(d.checked ? { checked: d.checked } : {}),
    brief: d.brief.map((b) => ({ t: b.t, line: b.line, ...(b.g && names.has(b.g) ? { name: names.get(b.g)! } : {}) })),
    items: d.items.map((i) => ({ ...i, kind: i.kind as FastKind })),
  }));
  const fromSyllabus: FastItem[] = (talk as TalkItem[])
    .filter((i) => TALK_AREAS.includes(areaOf.get(i.term) ?? ''))
    .map((i) => ({
      id: `talk:${i.id}`,
      kind: i.format,
      ...(i.who ? { who: i.who } : {}),
      q: i.prompt ?? `Which line misuses “${names.get(i.term) ?? i.term}”?`,
      options: i.options,
      why: i.why,
    }));
  if (fromSyllabus.length) decks.push({ id: 'syllabus', group: 'From the lessons', name: 'From the syllabus', blurb: 'The desk-talk lines learners meet in lessons, for the trading-floor areas.', brief: [], items: fromSyllabus });
  return { decks };
})();

export function fastTrack(): { decks: FastDeck[] } {
  return built;
}
