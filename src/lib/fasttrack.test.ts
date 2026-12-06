import { describe, expect, it } from 'vitest';
import data from '../data/fasttrack.json';
import { fastTrack, TALK_AREAS } from '../../worker/fasttrack';
import { addDays } from './dates';
import {
  answerFast,
  asksRecall,
  BOX_DAYS,
  fastCounts,
  fastMs,
  flagFast,
  flaggedIds,
  FLUENT_BOX,
  GAP_PER_DECK,
  mergeFast,
  mergeFastLog,
  nextDeck,
  noteAnswer,
  pickFast,
  pickGapCheck,
  pickMixed,
  rankGap,
  RECALL_BOX,
  ROUND_SIZE,
  TOP_BOX,
  type FastItem,
  type FastLog,
  type FastRecord,
} from './fasttrack';
import { seededRng } from './questions';
import { mergeProgress } from './sync';
import { newProgress } from './scheduler';
import { termById } from './content';
import './syllabus';

const today = '2026-12-05';
const snap: FastItem = { id: 'a', kind: 'snap', q: 'Up or down?', options: ['Up', 'Down'], why: 'Because.' };
const items: FastItem[] = Array.from({ length: 40 }, (_, i) => ({ ...snap, id: `i${i}` }));

describe('fast track: what an answer does', () => {
  it('moves a right and quick answer up a box, further out each time it comes due', () => {
    let rec: FastRecord = {};
    let day = today;
    for (let b = 1; b <= TOP_BOX + 1; b++) {
      rec = answerFast(rec, snap, true, 1500, day, b);
      const box = Math.min(b, TOP_BOX);
      expect(rec.a).toMatchObject({ b: box, due: addDays(day, BOX_DAYS[box]), n: b, miss: 0 });
      day = rec.a.due;
    }
  });

  it('gives no credit for a right answer before the question is due, but still counts a miss', () => {
    const held = { a: { b: 1, due: addDays(today, 1), at: 0, n: 1, miss: 0 } };
    // Asked again the same day: practice. The box and the day it is due stay as they were.
    expect(answerFast(held, snap, true, 500, today, 9).a).toEqual({ b: 1, due: addDays(today, 1), at: 9, n: 2, miss: 0 });
    expect(answerFast(held, snap, false, 500, today, 9).a).toEqual({ b: 0, due: today, at: 9, n: 2, miss: 1 });
    // So a deck drilled five times in one sitting gets no further than box 1.
    let rec: FastRecord = {};
    for (let i = 0; i < 5; i++) rec = answerFast(rec, snap, true, 500, today, i);
    expect(rec.a.b).toBe(1);
  });

  it('asks from memory, with no options, before a question can be fluent', () => {
    expect(RECALL_BOX).toBeLessThan(FLUENT_BOX);
    const at = (b: number) => ({ b, due: today, at: 0, n: b, miss: 0 });
    expect(asksRecall(snap, undefined)).toBe(false);
    expect(asksRecall(snap, at(RECALL_BOX - 1))).toBe(false);
    expect(asksRecall(snap, at(RECALL_BOX))).toBe(true);
    // A misuse item is nothing without its four lines.
    expect(asksRecall({ kind: 'misuse' }, at(TOP_BOX))).toBe(false);
  });

  it('allows reading time the first time, and time to work out a sum', () => {
    const decode: FastItem = { id: 'd', kind: 'decode', q: 'We are short gamma and collecting theta.', options: Array.from({ length: 4 }, (_, i) => `Option ${i} runs to about fifteen words so that reading all four of them takes a while to do`), why: 'Because it is so.' };
    expect(fastMs(decode)).toBe(10000);
    expect(fastMs(decode, { seen: false })).toBeGreaterThan(15000);
    expect(fastMs(decode, { seen: false })).toBeLessThanOrEqual(25000);
    expect(fastMs(snap, { seen: false })).toBeGreaterThan(fastMs(snap));
    expect(fastMs({ ...decode, kind: 'sum' })).toBeGreaterThan(fastMs(decode));
    // From memory there is only the line to read.
    expect(fastMs(decode, { recall: true })).toBeLessThan(fastMs(decode, { seen: false }));
    // A slow first answer to four lines is not marked slow for the reading.
    expect(answerFast({}, decode, true, 14000, today, 1).d.b).toBe(1);
    expect(answerFast({}, decode, true, 14000, today, 1).d.due).toBe(addDays(today, BOX_DAYS[1]));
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
    expect(fastMs(snap)).toBeLessThan(fastMs({ ...snap, kind: 'decode' }));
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

describe('fast track: a mixed round', () => {
  const decks = [0, 1, 2, 3].map((d) => ({ items: items.slice(d * 10, d * 10 + 10) }));

  it('takes new questions from the next deck in order, not from any deck', () => {
    const rec: FastRecord = {};
    // Deck 0 is all met and not due; deck 1 has four left unmet.
    for (const i of decks[0].items) rec[i.id] = { b: 2, due: addDays(today, 3), at: 0, n: 2, miss: 0 };
    for (const i of decks[1].items.slice(0, 6)) rec[i.id] = { b: 1, due: addDays(today, 1), at: 0, n: 1, miss: 0 };
    const round = pickMixed(decks, rec, today, seededRng(4));
    expect(round).toHaveLength(ROUND_SIZE);
    const fresh = round.filter((i) => !rec[i.id]);
    // The four left in deck 1, all ten of deck 2, and only then one from deck 3.
    for (const i of decks[1].items.slice(6)) expect(fresh).toContain(i);
    for (const i of decks[2].items) expect(fresh).toContain(i);
    expect(fresh.filter((i) => decks[3].items.includes(i))).toHaveLength(1);
    expect(nextDeck(decks, rec)).toBe(decks[1]);
  });

  it('asks what is due first, from whichever deck', () => {
    const rec: FastRecord = {};
    for (const d of decks) rec[d.items[9].id] = { b: 1, due: today, at: 0, n: 1, miss: 0 };
    const round = pickMixed(decks, rec, today, seededRng(2));
    for (const d of decks) expect(round).toContain(d.items[9]);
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

describe('fast track: the log', () => {
  it('counts the day’s answers and drops days older than two weeks', () => {
    let log: FastLog | undefined;
    log = noteAnswer(log, addDays(today, -20));
    log = noteAnswer(log, today);
    log = noteAnswer(log, today);
    expect(log.days).toEqual({ [today]: 2 });
  });

  it('lists what is flagged, latest first, and forgets a flag taken off', () => {
    let log = flagFast(undefined, 'x', true, 1);
    log = flagFast(log, 'y', true, 2);
    expect(flaggedIds(log)).toEqual(['y', 'x']);
    expect(flaggedIds(flagFast(log, 'y', false, 3))).toEqual(['x']);
  });

  it('ranks a gap check weakest first', () => {
    const rows = [
      { deck: 'solid', asked: 2, right: 2, quick: 2 },
      { deck: 'slow', asked: 2, right: 2, quick: 0 },
      { deck: 'gap', asked: 2, right: 0, quick: 0 },
      { deck: 'skipped', asked: 0, right: 0, quick: 0 },
    ];
    expect(rankGap(rows).map((r) => r.deck)).toEqual(['gap', 'slow', 'solid']);
  });

  it('merges two devices: the later gap check, each flag’s later state, each day’s higher count', () => {
    const a: FastLog = { gap: { at: 5, rows: [] }, flags: { x: { on: true, at: 1 }, y: { on: true, at: 9 } }, days: { [today]: 12 } };
    const b: FastLog = { gap: { at: 8, rows: [{ deck: 'd', asked: 2, right: 1, quick: 1 }] }, flags: { x: { on: false, at: 4 }, y: { on: false, at: 2 } }, days: { [today]: 7, [addDays(today, -1)]: 30 } };
    const want: FastLog = { gap: b.gap, flags: { x: { on: false, at: 4 }, y: { on: true, at: 9 } }, days: { [today]: 12, [addDays(today, -1)]: 30 } };
    expect(mergeFastLog(a, b)).toEqual(want);
    expect(mergeFastLog(b, a)).toEqual(want);
    expect(mergeProgress({ ...newProgress(), fastLog: a }, { ...newProgress(), fastLog: b }).fastLog).toEqual(want);
    expect(mergeProgress(newProgress(), newProgress())).not.toHaveProperty('fastLog');
  });
});

describe('fast track: the decks', () => {
  const decks = fastTrack().decks;
  const all = decks.flatMap((d) => d.items);

  it('has every deck with a brief and enough to drill', () => {
    expect(data.decks.length).toBeGreaterThanOrEqual(25);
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

  it('dates the decks whose facts go out of date', () => {
    const dated = (data.decks as { id: string; checked?: string }[]).filter((d) => d.checked);
    expect(dated.map((d) => d.id)).toEqual(expect.arrayContaining(['india', 'morning', 'calendar', 'players', 'sums']));
    for (const d of dated) expect(d.checked, d.id).toMatch(/^20\d\d-\d\d-\d\d$/);
    expect(decks.find((d) => d.id === 'india')?.checked).toBe(dated.find((d) => d.id === 'india')?.checked);
  });

  it('asks more than it lets you guess: under half the questions are two-way calls', () => {
    const raw = data.decks.flatMap((d) => d.items);
    expect(raw.filter((i) => i.kind === 'snap').length / raw.length).toBeLessThan(0.5);
    // Every sum offers numbers.
    for (const i of raw.filter((x) => x.kind === 'sum')) for (const o of i.options) expect(o, i.id).toMatch(/\d/);
  });

  it('does not give the right answer away by its length', () => {
    for (const i of data.decks.flatMap((d) => d.items)) {
      if (i.kind === 'snap' || i.kind === 'sum') continue;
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
