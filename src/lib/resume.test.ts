import { beforeEach, describe, expect, it } from 'vitest';
import { clearLesson, LESSON_VERSION, saveLesson, savedLesson, type SavedLesson } from './resume';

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
