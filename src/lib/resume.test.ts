import { beforeEach, describe, expect, it } from 'vitest';
import { clearLesson, clearRun, LESSON_VERSION, saveLesson, savedAnyRun, savedLesson, saveRun, savedRun, type SavedLesson } from './resume';

const store = new Map<string, string>();
// jsdom isn't set up here, so the one thing this module touches stands in for the tab's storage.
(globalThis as { sessionStorage?: unknown }).sessionStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

const lesson = (over: Partial<SavedLesson> = {}): SavedLesson => ({
  v: LESSON_VERSION,
  plan: { kind: 'lesson', newIds: ['a'], questions: [] } as unknown as SavedLesson['plan'],
  items: [{ q: { kind: 'intro', termId: 'a' } as never, retry: false }, { q: { kind: 'tf', termId: 'a' } as never, retry: false }],
  index: 1,
  stats: { firstTryCorrect: 1, firstTryTotal: 1, reviewsCorrect: 0, run: 1, bestRun: 1 },
  missed: [],
  right: ['a'],
  day: '2026-12-09',
  who: 'learner@example.test',
  ...over,
});

describe('the lesson a tab was in', () => {
  beforeEach(() => store.clear());

  it('comes back for the same learner on the same day', () => {
    saveLesson(lesson());
    const back = savedLesson('learner@example.test', '2026-12-09');
    expect(back?.index).toBe(1);
    expect(back?.stats.firstTryCorrect).toBe(1);
    expect(back?.right).toEqual(['a']);
  });

  it('is not handed to someone else, or to another day', () => {
    saveLesson(lesson());
    // Signing in as someone else on this device must never land in their lesson.
    expect(savedLesson('other@example.test', '2026-12-09')).toBeNull();
    // Left overnight: the schedule has moved on, so the lesson is not picked up.
    expect(savedLesson('learner@example.test', '2026-12-10')).toBeNull();
  });

  it('is dropped when it was written by an older version of the app', () => {
    saveLesson(lesson({ v: LESSON_VERSION - 1 }));
    expect(savedLesson('learner@example.test', '2026-12-09')).toBeNull();
  });

  it('is dropped when it makes no sense, rather than opening a broken lesson', () => {
    for (const bad of [{ items: [] }, { index: -1 }, { index: 9 }, { plan: null as never }]) {
      store.clear();
      saveLesson(lesson(bad));
      expect(savedLesson('learner@example.test', '2026-12-09'), JSON.stringify(bad)).toBeNull();
    }
    store.clear();
    store.set('fintermship-lesson', 'not json');
    expect(savedLesson('learner@example.test', '2026-12-09')).toBeNull();
  });

  it('is gone once the lesson ends', () => {
    saveLesson(lesson());
    clearLesson();
    expect(savedLesson('learner@example.test', '2026-12-09')).toBeNull();
  });
});

describe('the run a tab was in', () => {
  beforeEach(() => store.clear());

  const run = { kind: 'drill' as const, at: 'k1', seed: 42, day: '2026-12-09', who: 'learner@example.test', state: { index: 3, right: 2 } };

  it('comes back for the same learner, day, screen and seed', () => {
    saveRun(run);
    const back = savedRun<{ index: number; right: number }>('drill', 'learner@example.test', '2026-12-09', 'k1');
    expect(back?.seed).toBe(42);
    expect(back?.state.index).toBe(3);
  });

  it('is not handed to someone else, another day, another screen or another unit', () => {
    saveRun(run);
    expect(savedRun('drill', 'other@example.test', '2026-12-09', 'k1')).toBeNull();
    expect(savedRun('drill', 'learner@example.test', '2026-12-10', 'k1')).toBeNull();
    // A case must never be opened with a drill's run in it.
    expect(savedRun('case', 'learner@example.test', '2026-12-09')).toBeNull();
    // Nor one unit's run into another's.
    expect(savedRun('drill', 'learner@example.test', '2026-12-09', 'k2')).toBeNull();
  });

  it('is found without naming the screen, which is how the app knows which to open', () => {
    saveRun({ ...run, kind: 'case', at: 'u3' });
    const any = savedAnyRun('learner@example.test', '2026-12-09');
    expect(any?.kind).toBe('case');
    expect(any?.at).toBe('u3');
  });

  it('is dropped when it is nonsense, and gone once the run ends', () => {
    store.set('fintermship-run', '{oh dear');
    expect(savedRun('drill', 'learner@example.test', '2026-12-09')).toBeNull();
    saveRun({ ...run, state: null as never });
    expect(savedRun('drill', 'learner@example.test', '2026-12-09')).toBeNull();
    saveRun(run);
    clearRun();
    expect(savedAnyRun('learner@example.test', '2026-12-09')).toBeNull();
  });

  it('keeps one slot, so the screen a learner is on is the one that comes back', () => {
    saveRun(run);
    saveRun({ ...run, kind: 'mock', at: 'Mental maths', seed: 7, state: { index: 1, right: 0 } });
    expect(savedRun('drill', 'learner@example.test', '2026-12-09')).toBeNull();
    expect(savedAnyRun('learner@example.test', '2026-12-09')?.at).toBe('Mental maths');
  });
});
