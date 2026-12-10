/**
 * A learner's worth of progress for the journeys: terms met across the path, spread over the
 * ladder, with plenty due today so a lesson has reviews in it. Built with the app's own scheduler,
 * so it is the shape the app really writes.
 */
import '../../src/lib/syllabus';
import { path } from '../../src/lib/content';
import { introduce, newProgress, review } from '../../src/lib/scheduler';
import type { Progress } from '../../src/lib/types';

const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

export function seeded(terms = 360): Progress {
  let p: Progress = newProgress();
  const ids = path.flatMap((u) => u.terms.map((t) => t.id)).slice(0, terms);
  ids.forEach((id, n) => {
    p = introduce(p, id, day(20 - (n % 20)));
    for (let i = 0; i < n % 6; i++) p = review(p, id, (n + i) % 7 !== 0, day(Math.max(0, 18 - i * 3 - (n % 3))), false);
  });
  return p;
}
