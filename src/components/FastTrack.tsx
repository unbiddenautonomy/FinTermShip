/**
 * The fast track: the admin's own drill for desk and market talk. A deck is a one-minute brief
 * and a set of rapid questions; a round asks fifteen, puts a missed one back three questions
 * later, and counts an answer as fluent only when it is right and quick (src/lib/fasttrack.ts).
 *
 * A question is first answered by picking from options. Once it has come back right twice it
 * is asked with no options: say the answer out loud, show it, and mark yourself. That is the
 * only way to fluent, because picking a line you recognise is not the same as saying it.
 *
 * Only the admin can open it, and the decks come from an admin-only route with their answers
 * (worker/fasttrack.ts), so every answer is marked here at once, with no wait on the server.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays } from '../lib/dates';
import { loadFastTrack } from '../lib/fasttrackApi';
import {
  answerFast,
  asksRecall,
  DAILY_TARGET,
  fastCounts,
  fastMs,
  flagFast,
  flaggedIds,
  FLUENT_BOX,
  GAP_PER_DECK,
  nextDeck,
  noteAnswer,
  pickFast,
  pickGapCheck,
  pickMixed,
  rankGap,
  ROUND_SIZE,
  STALE_DAYS,
  wasQuick,
  type FastDeck,
  type FastItem,
  type FastRecord,
  type GapRow,
} from '../lib/fasttrack';
import { buzz } from '../lib/motion';
import type { Progress } from '../lib/types';
import { ArrowLeft, Check, Cross } from './icons';
import { Button } from './ui';
import { isTyping } from './useKeys';

interface Props {
  progress: Progress;
  today: string;
  onProgress: (p: Progress) => void;
  onBack: () => void;
  /** Open the glossary on a term's name. */
  onLookUp: (name: string) => void;
}

/** One question in a round. */
interface Asked {
  item: FastItem;
  /** Its options in the order shown. */
  order: number[];
  /** How many times it has come back after a miss. */
  again: number;
  /** Asked from memory, with no options. */
  recall: boolean;
  /** New or due when the round began, so a right answer counts. Otherwise it is practice. */
  credit: boolean;
  /** Whether it had been asked before the round, which sets how long counts as quick. */
  seen: boolean;
}

interface Outcome {
  item: FastItem;
  right: boolean;
  quick: boolean;
  ms: number;
}

/** What a round draws on: one deck, every deck mixed, or a gap check (a couple from each deck). */
type Scope = FastDeck | 'mixed' | 'gap';
interface RunStage {
  name: 'run';
  scope: Scope;
  queue: Asked[];
  at: number;
  first: Outcome[];
}
type Stage = { name: 'decks' } | { name: 'brief'; deck: FastDeck } | RunStage | { name: 'done'; scope: Scope; first: Outcome[] };

const scopeName = (s: Scope) => (s === 'mixed' ? 'Mixed round' : s === 'gap' ? 'Gap check' : s.name);

/** A missed question comes back this many questions later, at most this many times. */
const BACK_AFTER = 3;
const MAX_AGAIN = 2;
/** A right answer moves on by itself after this long; a missed one waits to be read. */
const MOVE_ON_MS = 1300;

const KIND: Record<FastItem['kind'], { who: string; ask: string; say: string }> = {
  decode: { who: 'Desk', ask: 'What does it mean?', say: 'Say what it means.' },
  say: { who: 'In plain words', ask: 'Say it like the desk.', say: 'Say it like the desk.' },
  reply: { who: 'Asked', ask: 'Your reply.', say: 'Give your reply.' },
  misuse: { who: 'Spot the misuse', ask: 'Three of these are fine.', say: '' },
  snap: { who: 'Quick call', ask: '', say: 'Finish the line.' },
  sum: { who: 'Desk sum', ask: 'Work it out.', say: 'Work it out.' },
};

function shuffledOrder(n: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const two = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-12-06" as "6 December 2026". */
const longDay = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const shortDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
};
const isStale = (d: FastDeck, today: string) => !!d.checked && addDays(d.checked, STALE_DAYS) < today;

export function FastTrack({ progress, today, onProgress, onBack, onLookUp }: Props) {
  const [decks, setDecks] = useState<FastDeck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>({ name: 'decks' });
  const [copied, setCopied] = useState(false);
  const live = useRef(progress);
  live.current = progress;
  /** Save, and keep the saved record to hand: two saves in one click must build on each other. */
  const save = (p: Progress) => {
    live.current = p;
    onProgress(p);
  };
  const rec: FastRecord = useMemo(() => progress.fast ?? {}, [progress.fast]);
  const log = progress.fastLog;

  const load = useCallback(() => {
    setError(null);
    loadFastTrack().then(setDecks, (e: unknown) => setError(e instanceof Error && e.message ? e.message : 'The decks could not be loaded.'));
  }, []);
  useEffect(load, [load]);

  const all = useMemo(() => (decks ?? []).flatMap((d) => d.items), [decks]);
  const deckOf = useMemo(() => new Map((decks ?? []).flatMap((d) => d.items.map((i) => [i.id, d] as const))), [decks]);
  const byId = useMemo(() => new Map(all.map((i) => [i.id, i] as const)), [all]);

  const start = (scope: Scope) => {
    const mine = live.current.fast ?? {};
    const items = scope === 'gap' ? pickGapCheck(decks ?? [], mine, Math.random) : scope === 'mixed' ? pickMixed(decks ?? [], mine, today, Math.random) : pickFast(scope.items, mine, today, Math.random);
    if (!items.length) return;
    const queue = items.map((item): Asked => {
      const s = mine[item.id];
      return { item, order: shuffledOrder(item.options.length), again: 0, recall: asksRecall(item, s), credit: !s || s.due <= today, seen: !!s };
    });
    setStage({ name: 'run', scope, queue, at: 0, first: [] });
    window.scrollTo(0, 0);
  };
  const openBrief = (deck: FastDeck) => {
    setStage({ name: 'brief', deck });
    window.scrollTo(0, 0);
  };
  const setFlag = (id: string, on: boolean) => save({ ...live.current, fastLog: flagFast(live.current.fastLog, id, on, Date.now()) });

  /** A round's rows for a gap check: each deck's score. */
  const gapRows = (first: Outcome[]): GapRow[] =>
    (decks ?? []).map((d) => {
      const mine = first.filter((o) => deckOf.get(o.item.id) === d);
      return { deck: d.id, asked: mine.length, right: mine.filter((o) => o.right).length, quick: mine.filter((o) => o.right && o.quick).length };
    });
  /** The round is over. A gap check's result is kept, so the decks page can show it later. */
  const finish = (st: RunStage): Stage => {
    if (!st.first.length) return { name: 'decks' };
    if (st.scope === 'gap') save({ ...live.current, fastLog: { ...live.current.fastLog, gap: { at: Date.now(), rows: gapRows(st.first).filter((r) => r.asked > 0) } } });
    return { name: 'done', scope: st.scope, first: st.first };
  };
  /** Record an answer, and put a miss back in the queue. */
  const settle = (st: RunStage, right: boolean, ms: number): RunStage => {
    const asked = st.queue[st.at];
    const queue = [...st.queue];
    let first = st.first;
    if (asked.again === 0) {
      // Only the first try counts for the record: the repeat is there to fix it, not to score it.
      const was = (live.current.fast ?? {})[asked.item.id];
      first = [...first, { item: asked.item, right, quick: wasQuick(asked.item, was, ms, asked.recall), ms }];
      save({
        ...live.current,
        fast: answerFast(live.current.fast ?? {}, asked.item, right, ms, today, Date.now(), asked.recall),
        // Practice on a question that was not due does not count towards the day either.
        ...(asked.credit ? { fastLog: noteAnswer(live.current.fastLog, today) } : {}),
      });
    }
    // A gap check measures, so a miss there is not asked again: the deck's own drill does that.
    if (!right && st.scope !== 'gap' && asked.again < MAX_AGAIN) queue.splice(Math.min(queue.length, st.at + 1 + BACK_AFTER), 0, { ...asked, order: shuffledOrder(asked.item.options.length), again: asked.again + 1 });
    return { ...st, queue, first };
  };
  const advance = (st: RunStage): Stage => (st.at + 1 < st.queue.length ? { ...st, at: st.at + 1 } : finish(st));

  if (error) {
    return (
      <Frame onBack={onBack}>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="font-bold text-ink">{error}</p>
          <Button className="mt-3" onClick={load}>
            Try again
          </Button>
        </div>
      </Frame>
    );
  }
  if (!decks) {
    return (
      <Frame onBack={onBack}>
        <p className="py-16 text-center text-sm font-bold text-ink-3">Loading the decks…</p>
      </Frame>
    );
  }

  if (stage.name === 'run') {
    const asked = stage.queue[stage.at];
    return (
      <Run
        key={`${stage.at}:${asked.item.id}:${asked.again}`}
        asked={asked}
        at={stage.at}
        of={stage.queue.length}
        comesBack={stage.scope !== 'gap'}
        scope={deckOf.get(asked.item.id)?.name ?? scopeName(stage.scope)}
        flagged={!!log?.flags?.[asked.item.id]?.on}
        onFlag={(on) => setFlag(asked.item.id, on)}
        onQuit={() => setStage(finish(stage))}
        onAnswer={(right, ms, moveOn) => {
          const next = settle(stage, right, ms);
          setStage(moveOn ? advance(next) : next);
          if (moveOn) window.scrollTo(0, 0);
        }}
        onNext={() => {
          setStage(advance(stage));
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (stage.name === 'done') {
    const right = stage.first.filter((o) => o.right).length;
    const quick = stage.first.filter((o) => o.right && o.quick).length;
    const missed = stage.first.filter((o) => !o.right);
    const slow = stage.first.filter((o) => o.right && !o.quick);
    const secs = stage.first.reduce((s, o) => s + o.ms, 0) / 1000 / Math.max(1, stage.first.length);
    return (
      <Frame onBack={() => setStage({ name: 'decks' })} backLabel="Decks">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">{scopeName(stage.scope)} · round over</p>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Stat label="Right" value={`${right}/${stage.first.length}`} />
            <Stat label="Quick too" value={`${quick}`} tone="text-good-ink" />
            <Stat label="Each took" value={`${secs.toFixed(1)}s`} />
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => start(stage.scope)}>{stage.scope === 'gap' ? 'Check again' : 'Another round'}</Button>
            <Button variant="secondary" onClick={() => setStage({ name: 'decks' })}>
              Back to the decks
            </Button>
          </div>
        </div>
        {stage.scope === 'gap' && <Gaps title="Your decks, weakest first" decks={decks} rows={gapRows(stage.first)} onBrief={openBrief} onDrill={start} />}
        {missed.length > 0 && <Review title="Missed" tone="text-bad-ink" list={missed} deckOf={deckOf} onBrief={openBrief} />}
        {slow.length > 0 && <Review title="Right, but slow" tone="text-amber-ink" list={slow} deckOf={deckOf} onBrief={openBrief} />}
      </Frame>
    );
  }

  if (stage.name === 'brief') {
    const d = stage.deck;
    return (
      <Frame onBack={() => setStage({ name: 'decks' })} backLabel="Decks">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">The brief · about a minute</p>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">{d.name}</h2>
          {d.checked && (
            <p className={`mt-1 text-sm font-bold ${isStale(d, today) ? 'text-amber-ink' : 'text-ink-3'}`}>
              Rules, rates and timings here were checked on {longDay(d.checked)}.{isStale(d, today) && ' That is over six months ago: check them again before relying on them.'}
            </p>
          )}
        </div>
        <dl className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {d.brief.map((b) => (
            <div key={b.t} className="grid gap-1 px-4 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-mono text-[13px] font-bold uppercase tracking-wide text-violet-ink">
                {b.t}
                {b.name && (
                  <button type="button" onClick={() => onLookUp(b.name!)} className="ml-2 font-sans text-[11px] font-bold normal-case tracking-normal text-ink-3 underline decoration-line underline-offset-2 hover:text-ink sm:ml-0 sm:mt-1 sm:block">
                    Glossary
                  </button>
                )}
              </dt>
              <dd className="text-[15px] leading-relaxed text-ink">{b.line}</dd>
            </div>
          ))}
        </dl>
        <Button className="w-full sm:w-auto" onClick={() => start(d)}>
          Drill this deck
        </Button>
      </Frame>
    );
  }

  const total = fastCounts(all, rec, today);
  const groups = [...new Set(decks.map((d) => d.group))].map((g) => [g, decks.filter((d) => d.group === g)] as const);
  const next = nextDeck(decks, rec);
  const doneToday = log?.days?.[today] ?? 0;
  const flagged = flaggedIds(log).filter((id) => byId.has(id));
  const copyFlags = () => {
    const text = flagged.map((id) => `${id}: ${byId.get(id)!.q}`).join('\n');
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <Frame onBack={onBack}>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-card sm:grid-cols-4">
          <Stat label="Fluent" value={`${total.fluent}`} sub={`/${total.total}`} tone="text-good-ink" />
          <Stat label="Due now" value={`${total.due}`} tone={total.due ? 'text-amber-ink' : undefined} />
          <Stat label="Not met yet" value={`${total.total - total.seen}`} />
          <Stat label="Today" value={`${doneToday}`} sub={`/${DAILY_TARGET}`} tone={doneToday >= DAILY_TARGET ? 'text-good-ink' : undefined} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => start('gap')} className="group flex items-center gap-3 rounded-2xl bg-ink px-4 py-3.5 text-left text-bg shadow-card outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-semibold leading-tight">Gap check</span>
              <span className="block text-sm leading-snug opacity-75">
                {GAP_PER_DECK} from every deck, {decks.length * GAP_PER_DECK} in all, asked cold. Ranks your decks weakest first.
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-bg px-3 py-1.5 font-mono text-sm font-bold text-ink transition group-hover:bg-violet group-hover:text-white">Go</span>
          </button>
          <button type="button" onClick={() => start('mixed')} className="group flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left shadow-card outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand">
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-semibold leading-tight text-ink">Mixed round</span>
              <span className="block text-sm leading-snug text-ink-3">
                {ROUND_SIZE} questions: what is due first, then {next ? `new ones from ${next.name}, the next deck in order` : 'the ones held least firmly'}.
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 font-mono text-sm font-bold text-bg transition group-hover:bg-violet group-hover:text-white">Go</span>
          </button>
        </div>
      </div>

      {log?.gap && (
        <details className="group rounded-2xl border border-line bg-surface shadow-card">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-extrabold text-ink [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              Last gap check, {shortDate(log.gap.at)}
              <span className="block font-mono text-xs font-bold text-ink-3">
                {(() => {
                  const weak = rankGap(log.gap.rows)
                    .filter((r) => r.right < r.asked)
                    .map((r) => decks.find((d) => d.id === r.deck)?.name)
                    .filter(Boolean);
                  return weak.length ? `Gaps in ${weak.length}: ${weak.slice(0, 3).join(', ')}${weak.length > 3 ? '…' : ''}` : 'No gaps found';
                })()}
              </span>
            </span>
            <span className="shrink-0 text-xs font-bold text-ink-3 group-open:hidden">Show</span>
            <span className="hidden shrink-0 text-xs font-bold text-ink-3 group-open:inline">Hide</span>
          </summary>
          <div className="border-t border-line p-3">
            <Gaps decks={decks} rows={log.gap.rows} onBrief={openBrief} onDrill={start} />
          </div>
        </details>
      )}

      {groups.map(([group, list]) => (
        <section key={group}>
          <h2 className="mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">{group}</h2>
          <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {list.map((d) => {
              const i = decks.indexOf(d);
              const c = fastCounts(d.items, rec, today);
              const pct = (n: number) => `${(n / Math.max(1, c.total)) * 100}%`;
              return (
                <li key={d.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <span className="font-mono text-sm font-bold text-ink-3">{two(i + 1)}</span>
                  <div className="min-w-0">
                    <p className="font-extrabold text-ink">
                      {d.name}
                      {d === next && <span className="ml-2 rounded bg-violet-soft px-1.5 py-0.5 align-middle font-mono text-[10px] font-bold uppercase tracking-wider text-violet-ink">Next</span>}
                      {isStale(d, today) && <span className="ml-2 rounded bg-amber-soft px-1.5 py-0.5 align-middle font-mono text-[10px] font-bold uppercase tracking-wider text-amber-ink">Recheck facts</span>}
                    </p>
                    <p className="text-sm leading-snug text-ink-3">{d.blurb}</p>
                    <div className="mt-2 flex items-center gap-2.5">
                      <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${c.fluent} of ${c.total} fluent, ${c.seen} met`}>
                        <span className="h-full bg-good" style={{ width: pct(c.fluent) }} />
                        <span className="h-full bg-good/30" style={{ width: pct(c.seen - c.fluent) }} />
                      </span>
                      <span className="shrink-0 font-mono text-xs font-bold text-ink-2">
                        {c.fluent}/{c.total}
                        {c.due > 0 && <span className="text-amber-ink"> · {c.due} due</span>}
                      </span>
                    </div>
                  </div>
                  <div className="col-start-2 flex gap-2 sm:col-start-3">
                    {d.brief.length > 0 && (
                      <button type="button" onClick={() => openBrief(d)} className="rounded-xl border border-line px-3.5 py-2 text-sm font-extrabold text-ink-2 transition hover:bg-sunken hover:text-ink">
                        Brief
                      </button>
                    )}
                    <button type="button" onClick={() => start(d)} className="rounded-xl bg-brand px-3.5 py-2 text-sm font-extrabold text-white transition hover:brightness-110">
                      Drill
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {flagged.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">Flagged to fix · {flagged.length}</h2>
            <button type="button" onClick={copyFlags} className="text-xs font-extrabold text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
              {copied ? 'Copied' : 'Copy the list'}
            </button>
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {flagged.map((id) => (
              <li key={id} className="flex items-start gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{byId.get(id)!.q}</span>
                  <span className="block font-mono text-xs font-bold text-ink-3">
                    {deckOf.get(id)?.name} · {id}
                  </span>
                </span>
                <button type="button" onClick={() => setFlag(id, false)} className="shrink-0 rounded-xl border border-line px-3 py-1.5 text-sm font-extrabold text-ink-2 transition hover:bg-sunken hover:text-ink">
                  Unflag
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm leading-relaxed text-ink-3">
        The decks are in the order to learn them. Read a deck's brief, then drill it. A question starts with options to pick from. Once it has come back right twice it is asked <b className="text-ink-2">from memory</b>: say the answer, show it, and mark yourself. It is{' '}
        <b className="text-ink-2">fluent</b> after {FLUENT_BOX} right and quick answers on separate days (1, 3, 7, then 21 days apart), the last one from memory. A miss starts again. Answering a question before it is due is practice and earns nothing. None of this touches your Known, Due or
        Strength.
      </p>
    </Frame>
  );
}

function Frame({ onBack, backLabel = 'Back', children }: { onBack: () => void; backLabel?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 pb-32 pt-5 lg:max-w-4xl lg:px-8 lg:pb-12 lg:pt-8">
      <header className="flex items-end justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-xs font-extrabold text-ink-3 hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel}
          </button>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">Fast track</h1>
          <p className="text-sm text-ink-3">Desk and market talk, at speed.</p>
        </div>
        <span className="shrink-0 rounded bg-ink px-1.5 text-[10px] font-extrabold uppercase leading-5 tracking-wider text-bg">admin only</span>
      </header>
      {children}
    </div>
  );
}

function Stat({ label, value, sub, tone = 'text-ink' }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-3">{label}</p>
      <p className={`num font-mono text-2xl font-bold leading-tight ${tone}`}>
        {value}
        {sub && <span className="text-sm text-ink-3">{sub}</span>}
      </p>
    </div>
  );
}

/** The questions to look at again after a round, each with the way to its deck's brief. */
function Review({ title, tone, list, deckOf, onBrief }: { title: string; tone: string; list: Outcome[]; deckOf: Map<string, FastDeck>; onBrief: (d: FastDeck) => void }) {
  return (
    <section>
      <h2 className={`mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${tone}`}>
        {title} · {list.length}
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {list.map((o) => {
          const d = deckOf.get(o.item.id);
          return (
            <li key={o.item.id} className="px-4 py-3">
              <p className="text-sm text-ink-3">{o.item.q}</p>
              <p className="font-bold text-ink">{o.item.options[0]}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{o.item.why}</p>
              {d && d.brief.length > 0 && (
                <button type="button" onClick={() => onBrief(d)} className="mt-1.5 text-xs font-extrabold text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
                  Read the brief: {d.name}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A gap check's result: every deck asked, weakest first, with the way straight into its brief or drill. */
function Gaps({ title, decks, rows, onBrief, onDrill }: { title?: string; decks: FastDeck[]; rows: GapRow[]; onBrief: (d: FastDeck) => void; onDrill: (d: FastDeck) => void }) {
  const ranked = rankGap(rows).flatMap((r) => {
    const d = decks.find((x) => x.id === r.deck);
    return d ? [{ ...r, d }] : [];
  });
  return (
    <section>
      {title && <h2 className="mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">{title}</h2>}
      <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {ranked.map(({ d, asked, right, quick }) => {
          const verdict = right < asked ? 'Gap' : quick < asked ? 'Slow' : 'Solid';
          const tone = right < asked ? 'bg-bad-soft text-bad-ink' : quick < asked ? 'bg-amber-soft text-amber-ink' : 'bg-good-soft text-good-ink';
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <span className={`w-12 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-bold uppercase ${tone}`}>{verdict}</span>
              <span className="min-w-0 flex-1 basis-40">
                <span className="block font-extrabold text-ink">{d.name}</span>
                <span className="block font-mono text-xs font-bold text-ink-3">
                  {right}/{asked} right · {quick} quick
                </span>
              </span>
              {verdict !== 'Solid' && (
                <span className="flex w-full gap-2 pl-[3.75rem] sm:w-auto sm:pl-0">
                  {d.brief.length > 0 && (
                    <button type="button" onClick={() => onBrief(d)} className="rounded-xl border border-line px-3 py-1.5 text-sm font-extrabold text-ink-2 transition hover:bg-sunken hover:text-ink">
                      Brief
                    </button>
                  )}
                  <button type="button" onClick={() => onDrill(d)} className="rounded-xl bg-brand px-3 py-1.5 text-sm font-extrabold text-white transition hover:brightness-110">
                    Drill
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

interface RunProps {
  asked: Asked;
  at: number;
  of: number;
  scope: string;
  comesBack: boolean;
  flagged: boolean;
  onFlag: (on: boolean) => void;
  /** `moveOn`: go straight to the next question (the answer has already been read). */
  onAnswer: (right: boolean, ms: number, moveOn?: boolean) => void;
  onNext: () => void;
  onQuit: () => void;
}

/**
 * One question. With options: the line, the options (keys 1 to 4), then the answer and why.
 * From memory: the line alone; say the answer, show it (Space), then mark yourself (1 or 2).
 */
function Run({ asked, at, of, scope, comesBack, flagged, onFlag, onAnswer, onNext, onQuit }: RunProps) {
  const { item, order, recall } = asked;
  const [picked, setPicked] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const [took, setTook] = useState(0);
  const [hold, setHold] = useState(false);
  const began = useRef(performance.now());
  const limit = fastMs(item, { seen: asked.seen, recall });
  const right = picked !== null && order[picked] === 0;
  const snap = item.kind === 'snap';
  const kind = KIND[item.kind];
  const answered = recall ? shown : picked !== null;

  const pick = useCallback(
    (i: number) => {
      if (recall || picked !== null || i >= order.length) return;
      const ms = performance.now() - began.current;
      setPicked(i);
      setTook(ms);
      if (order[i] !== 0) buzz(30);
      onAnswer(order[i] === 0, ms);
    },
    [recall, picked, order, onAnswer],
  );
  const show = useCallback(() => {
    if (!recall || shown) return;
    setTook(performance.now() - began.current);
    setShown(true);
  }, [recall, shown]);
  const mark = useCallback(
    (had: boolean) => {
      if (!recall || !shown) return;
      if (!had) buzz(30);
      onAnswer(had, took, true);
    },
    [recall, shown, took, onAnswer],
  );
  const flag = useCallback(() => {
    setHold(true);
    onFlag(!flagged);
  }, [flagged, onFlag]);

  // Keys. With options: 1 to 4 answer, Enter or Space goes on. From memory: Space shows the
  // answer, then 1 is "had it" and 2 is "didn't". F flags the question; Escape leaves the round.
  const act = useRef({ pick, show, mark, flag, onNext, onQuit, picked, shown, recall, answered });
  act.current = { pick, show, mark, flag, onNext, onQuit, picked, shown, recall, answered };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
      const a = act.current;
      const go = e.key === 'Enter' || e.key === ' ';
      if (e.key === 'Escape') a.onQuit();
      else if ((e.key === 'f' || e.key === 'F') && a.answered) a.flag();
      else if (a.recall) {
        if (go && !a.shown) {
          e.preventDefault();
          a.show();
        } else if (a.shown && (e.key === '1' || e.key === '2')) {
          e.preventDefault();
          a.mark(e.key === '1');
        }
      } else if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        a.pick(Number(e.key) - 1);
      } else if (go && a.picked !== null) {
        e.preventDefault();
        a.onNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A right answer moves on by itself; a missed one stays up to be read, and so does one being flagged.
  useEffect(() => {
    if (!right || hold) return;
    const t = window.setTimeout(() => act.current.onNext(), MOVE_ON_MS);
    return () => window.clearTimeout(t);
  }, [right, hold]);

  const quick = took <= limit;
  const flagButton = (
    <button type="button" onClick={flag} aria-pressed={flagged} className={`ml-auto rounded-lg border px-2.5 py-1.5 text-xs font-extrabold transition ${flagged ? 'border-amber bg-amber-soft text-amber-ink' : 'border-line text-ink-3 hover:text-ink'}`}>
      {flagged ? 'Flagged to fix' : 'Flag: wrong or unclear'}
    </button>
  );
  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-4 lg:max-w-2xl lg:pb-10 lg:pt-10">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onQuit} className="rounded-full bg-sunken p-2 text-ink-2 hover:bg-line" aria-label="Leave the round">
          <Cross className="h-4 w-4" />
        </button>
        <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`Question ${at + 1} of ${of}`}>
          <span className="h-full rounded-full bg-ink transition-[width] duration-300" style={{ width: `${(at / of) * 100}%` }} />
        </span>
        <span className="num font-mono text-xs font-bold text-ink-2">
          {two(at + 1)}/{two(of)}
        </span>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        {/* The pace bar: it runs out when the answer stops counting as quick. */}
        <div className="h-1 bg-sunken" aria-hidden="true">
          {!answered ? (
            <div className="h-full origin-left animate-drain bg-violet" style={{ animationDuration: `${limit}ms` }} />
          ) : (
            <div className={`h-full origin-left ${recall ? (quick ? 'bg-violet' : 'bg-amber') : right && quick ? 'bg-good' : right ? 'bg-amber' : 'bg-bad'}`} style={{ transform: `scaleX(${Math.max(0, 1 - took / limit)})` }} />
          )}
        </div>
        <div className="px-4 pb-4 pt-3.5 sm:px-6 sm:pb-6 sm:pt-5">
          <p className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">
            <span className="shrink-0 whitespace-nowrap text-violet-ink">{item.kind === 'reply' && item.who ? `${item.who} asks` : kind.who}</span>
            <span aria-hidden="true">·</span>
            <span className="min-w-0 truncate">{scope}</span>
            <span className="ml-auto flex shrink-0 gap-1.5 normal-case tracking-normal">
              {recall && <span className="rounded bg-violet-soft px-1.5 text-violet-ink">from memory</span>}
              {asked.again > 0 ? <span className="rounded bg-amber-soft px-1.5 text-amber-ink">again</span> : !asked.credit && <span className="rounded bg-sunken px-1.5 text-ink-2">practice</span>}
            </span>
          </p>
          <p className={`mt-2 text-ink ${snap ? 'text-xl font-extrabold leading-snug' : item.kind === 'sum' ? 'text-xl font-bold leading-snug' : 'font-display text-[22px] font-semibold leading-snug sm:text-[26px]'}`}>{item.kind === 'decode' || item.kind === 'reply' ? `“${item.q}”` : item.q}</p>

          {recall ? (
            !shown ? (
              <div className="mt-4">
                <p className="text-sm font-bold text-ink-3">{kind.say} Out loud, with no options. Then show the answer.</p>
                <div className="mt-3 flex items-center gap-3">
                  <Button onClick={show} className="!py-2.5">
                    Show the answer
                  </Button>
                  <span className="hidden text-xs font-bold text-ink-3 lg:inline">Space</span>
                </div>
              </div>
            ) : (
              <div className="mt-4 animate-fade" role="status">
                <p className="rounded-xl border border-good bg-good-soft px-3.5 py-3 text-[15px] font-bold leading-snug text-good-ink">{item.options[0]}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{item.why}</p>
                <p className={`mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${quick ? 'text-ink-3' : 'text-amber-ink'}`}>
                  Did you have it? · {(took / 1000).toFixed(1)}s{!quick && ', slow'}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  <button type="button" onClick={() => mark(true)} className="flex items-center gap-2 rounded-xl bg-good px-4 py-2.5 text-[15px] font-extrabold text-white transition hover:brightness-110">
                    <kbd className="grid h-5 w-5 place-items-center rounded border border-white/60 font-mono text-[11px]">1</kbd>
                    Had it
                  </button>
                  <button type="button" onClick={() => mark(false)} className="flex items-center gap-2 rounded-xl border border-line bg-bg px-4 py-2.5 text-[15px] font-extrabold text-ink transition hover:border-ink-3">
                    <kbd className="grid h-5 w-5 place-items-center rounded border border-line font-mono text-[11px] text-ink-3">2</kbd>
                    Didn't
                  </button>
                  {flagButton}
                </div>
              </div>
            )
          ) : (
            <>
              {kind.ask && <p className="mt-1.5 text-sm font-bold text-ink-3">{kind.ask}</p>}
              <div className={`mt-4 grid gap-2.5 ${snap ? 'sm:grid-cols-2' : item.kind === 'sum' ? 'grid-cols-2' : ''}`}>
                {order.map((opt, i) => {
                  const isRight = opt === 0;
                  const state = picked === null ? 'open' : isRight ? 'right' : picked === i ? 'wrong' : 'rest';
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => pick(i)}
                      disabled={picked !== null}
                      className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-[15px] font-bold leading-snug transition ${
                        state === 'open'
                          ? 'border-line bg-bg text-ink hover:border-ink-3 active:translate-y-px'
                          : state === 'right'
                            ? 'border-good bg-good-soft text-good-ink'
                            : state === 'wrong'
                              ? 'animate-shake border-bad bg-bad-soft text-bad-ink'
                              : 'border-line bg-bg text-ink-3 opacity-60'
                      }`}
                    >
                      <kbd className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded border font-mono text-[11px] font-bold ${state === 'right' ? 'border-good text-good-ink' : state === 'wrong' ? 'border-bad text-bad-ink' : 'border-line text-ink-3'}`}>
                        {state === 'right' ? <Check className="h-3 w-3" /> : state === 'wrong' ? <Cross className="h-3 w-3" /> : i + 1}
                      </kbd>
                      <span className={`min-w-0 flex-1 ${item.kind === 'sum' ? 'num font-mono' : ''}`}>{item.options[opt]}</span>
                    </button>
                  );
                })}
              </div>

              {picked !== null && (
                <div className="mt-4 animate-fade" role="status">
                  <p className={`font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${right && quick ? 'text-good-ink' : right ? 'text-amber-ink' : 'text-bad-ink'}`}>
                    {right && !asked.credit && asked.again === 0 ? 'Right. Not due yet, so no credit' : right && quick ? 'Right and quick' : right ? 'Right, but slow' : comesBack ? 'Missed: back in three' : 'Missed'} · {(took / 1000).toFixed(1)}s
                  </p>
                  <p className="mt-1 text-[15px] leading-relaxed text-ink-2">{item.why}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Button onClick={onNext} className="!py-2.5">
                      {at + 1 < of ? 'Next' : 'Finish'}
                    </Button>
                    <span className="hidden text-xs font-bold text-ink-3 lg:inline">Enter or Space</span>
                    {flagButton}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <p className="mt-3 hidden text-center text-xs font-bold text-ink-3 lg:block">{recall ? 'Space shows the answer · then 1 or 2' : `Keys 1 to ${order.length} answer`} · F flags · Esc leaves</p>
    </div>
  );
}
