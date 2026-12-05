import { describe, expect, it } from 'vitest';
import data from '../data/fasttrack.json';
import { fastTrack, TALK_AREAS } from '../../worker/fasttrack';
import { addDays } from './dates';
import { answerFast, BOX_DAYS, fastCounts, fastMs, FLUENT_BOX, GAP_PER_DECK, mergeFast, pickFast, pickGapCheck, ROUND_SIZE, TOP_BOX, type FastItem, type FastRecord } from './fasttrack';
import { seededRng } from './questions';
import { mergeProgress } from './sync';
import { newProgress } from './scheduler';
import { termById } from './content';
import './syllabus';

const today = '2026-12-05';
const snap: FastItem = { id: 'a', kind: 'snap', q: 'Up or down?', options: ['Up', 'Down'], why: 'Because.' };
const items: FastItem[] = Array.from({ length: 40 }, (_, i) => ({ ...snap, id: `i${i}` }));

describe('fast track: what an answer does', () => {
  it('moves a right and quick answer up a box, further out each time', () => {
    let rec: FastRecord = {};
    for (let b = 1; b <= TOP_BOX + 1; b++) {
      rec = answerFast(rec, snap, true, 1500, today, b);
      const box = Math.min(b, TOP_BOX);
      expect(rec.a).toMatchObject({ b: box, due: addDays(today, BOX_DAYS[box]), n: b, miss: 0 });
    }
  });

  it('holds a right but slow answer where it is, due tomorrow', () => {
    const slow = fastMs(snap) + 1;
    expect(answerFast({}, snap, true, slow, today, 1).a).toMatchObject({ b: 1, due: addDays(today, 1) });
    const at3 = { a: { b: 3, due: today, at: 0, n: 3, miss: 0 } };
    expect(answerFast(at3, snap, true, slow, today, 1).a).toMatchObject({ b: 3, due: addDays(today, 1) });
  });

  it('sends a miss back to the start, due today', () => {
    const at3 = { a: { b: 3, due: today, at: 0, n: 3, miss: 0 } };
    expect(answerFast(at3, snap, false, 500, today, 1).a).toEqual({ b: 0, due: today, at: 1, n: 4, miss: 1 });
  });

  it('gives a two-way call less time than four lines to read', () => {
    expect(fastMs({ kind: 'snap' })).toBeLessThan(fastMs({ kind: 'decode' }));
  });

  it('counts fluent, met and due', () => {
    const rec: FastRecord = {
      i0: { b: FLUENT_BOX, due: addDays(today, 7), at: 0, n: 3, miss: 0 },
      i1: { b: 1, due: today, at: 0, n: 1, miss: 0 },
      i2: { b: 0, due: addDays(today, -2), at: 0, n: 2, miss: 2 },
    };
    expect(fastCounts(items, rec, today)).toEqual({ total: 40, seen: 3, fluent: 1, due: 2 });
  });
});

describe('fast track: which items a round asks', () => {
  it('asks what is due before anything new, and new before what is not due', () => {
    const rec: FastRecord = {};
    for (let i = 0; i < 5; i++) rec[`i${i}`] = { b: 1, due: today, at: 0, n: 1, miss: 0 };
    for (let i = 5; i < 30; i++) rec[`i${i}`] = { b: 2, due: addDays(today, 3), at: 0, n: 2, miss: 0 };
    const round = pickFast(items, rec, today, seededRng(7)).map((i) => i.id);
    expect(round).toHaveLength(ROUND_SIZE);
    for (let i = 0; i < 5; i++) expect(round).toContain(`i${i}`);
    // The other ten are the ten never asked.
    expect(round.filter((id) => !rec[id])).toHaveLength(10);
  });

  it('still fills a round when nothing is due or new, weakest first', () => {
    const rec: FastRecord = {};
    items.forEach((it, i) => (rec[it.id] = { b: i < 15 ? 1 : 3, due: addDays(today, 5), at: 0, n: 1, miss: 0 }));
    const round = pickFast(items, rec, today, seededRng(3));
    expect(round).toHaveLength(ROUND_SIZE);
    expect(round.every((i) => rec[i.id].b === 1)).toBe(true);
  });

  it('asks a short deck once each', () => {
    const round = pickFast(items.slice(0, 6), {}, today, seededRng(1));
    expect(new Set(round.map((i) => i.id)).size).toBe(6);
  });
});

describe('fast track: the gap check', () => {
  const decks = [0, 1, 2].map((d) => ({ items: items.slice(d * 10, d * 10 + 10) }));

  it('asks the same few from every deck', () => {
    const round = pickGapCheck(decks, {}, seededRng(5));
    expect(round).toHaveLength(decks.length * GAP_PER_DECK);
    for (const d of decks) expect(round.filter((i) => d.items.includes(i))).toHaveLength(GAP_PER_DECK);
  });

  it('asks what has never been asked first, then what is held least firmly', () => {
    const rec: FastRecord = {};
    // Deck 0: all but one met. Deck 1: all met, two of them weak.
    for (const i of decks[0].items.slice(1)) rec[i.id] = { b: 3, due: today, at: 0, n: 3, miss: 0 };
    decks[1].items.forEach((i, n) => (rec[i.id] = { b: n < 2 ? 0 : 4, due: today, at: 0, n: 3, miss: 0 }));
    const ids = pickGapCheck(decks, rec, seededRng(9)).map((i) => i.id);
    expect(ids).toContain(decks[0].items[0].id);
    expect(ids).toContain(decks[1].items[0].id);
    expect(ids).toContain(decks[1].items[1].id);
  });
});

describe('fast track: sync', () => {
  it('keeps each item’s later answer from two devices, whichever order they merge in', () => {
    const a: FastRecord = { x: { b: 2, due: today, at: 10, n: 2, miss: 0 }, y: { b: 0, due: today, at: 5, n: 1, miss: 1 } };
    const b: FastRecord = { x: { b: 0, due: today, at: 20, n: 3, miss: 1 }, z: { b: 1, due: today, at: 1, n: 1, miss: 0 } };
    expect(mergeFast(a, b)).toEqual({ x: b.x, y: a.y, z: b.z });
    expect(mergeFast(b, a)).toEqual(mergeFast(a, b));
    const pa = { ...newProgress(), fast: a };
    const pb = { ...newProgress(), fast: b };
    expect(mergeProgress(pa, pb).fast).toEqual(mergeFast(a, b));
    expect(mergeProgress(newProgress(), newProgress())).not.toHaveProperty('fast');
  });
});

describe('fast track: the decks', () => {
  const decks = fastTrack().decks;
  const all = decks.flatMap((d) => d.items);

  it('has every deck with a brief and enough to drill', () => {
    expect(data.decks.length).toBeGreaterThanOrEqual(17);
    // Listed under their group, each group in one run.
    const groups = decks.map((d) => d.group);
    expect(groups.filter((g, i) => g !== groups[i - 1]).length).toBe(new Set(groups).size);
    expect(groups.every(Boolean)).toBe(true);
    for (const d of data.decks) {
      expect(d.brief.length, d.id).toBeGreaterThanOrEqual(5);
      expect(d.items.length, d.id).toBeGreaterThanOrEqual(ROUND_SIZE);
    }
  });

  it('gives every item its own id, a line, a reason and options that differ', () => {
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
    for (const i of all) {
      expect(i.q.trim(), i.id).not.toBe('');
      expect(i.why.trim().length, i.id).toBeGreaterThan(20);
      expect(i.options.length, i.id).toBe(i.kind === 'snap' ? 2 : 4);
      expect(new Set(i.options.map((o) => o.trim().toLowerCase())).size, i.id).toBe(i.options.length);
      if (i.kind === 'reply') expect(i.who, i.id).toBeTruthy();
    }
  });

  it('does not give the right answer away by its length', () => {
    for (const i of data.decks.flatMap((d) => d.items)) {
      if (i.kind === 'snap') continue;
      const [right, ...wrong] = i.options.map((o) => o.length);
      expect(right, i.id).toBeLessThanOrEqual(Math.max(...wrong) * 1.5);
    }
  });

  it('points each brief line at a real glossary term', () => {
    for (const d of data.decks) for (const b of d.brief as { t: string; g?: string }[]) if (b.g) expect(termById.has(b.g), `${d.id}: ${b.g}`).toBe(true);
    expect(decks[0].brief.some((b) => b.name)).toBe(true);
  });

  it('adds the syllabus’s own talk items for the trading-floor areas', () => {
    const deck = decks.find((d) => d.id === 'syllabus');
    expect(deck && deck.items.length).toBeGreaterThan(10);
    expect(TALK_AREAS).toContain('options');
    for (const i of deck!.items) expect(i.id.startsWith('talk:')).toBe(true);
  });
});
