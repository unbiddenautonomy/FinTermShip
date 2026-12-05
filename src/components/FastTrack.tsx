/**
 * The fast track: the admin's own drill for desk and market talk. A deck is a one-minute brief
 * and a set of rapid questions; a round asks fifteen, puts a missed one back three questions
 * later, and counts an answer as fluent only when it is right and quick (src/lib/fasttrack.ts).
 *
 * Only the admin can open it, and the decks come from an admin-only route with their answers
 * (worker/fasttrack.ts), so every answer is marked here at once, with no wait on the server.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadFastTrack } from '../lib/fasttrackApi';
import { answerFast, fastCounts, fastMs, FLUENT_BOX, GAP_PER_DECK, pickFast, pickGapCheck, ROUND_SIZE, type FastDeck, type FastItem, type FastRecord } from '../lib/fasttrack';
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

/** One question in a round: the item, its options in the order shown, and how many times it has come back. */
interface Asked {
  item: FastItem;
  order: number[];
  again: number;
}

interface Outcome {
  item: FastItem;
  right: boolean;
  quick: boolean;
  ms: number;
}

/** What a round draws on: one deck, every deck mixed, or a gap check (a couple from each deck). */
type Scope = FastDeck | 'mixed' | 'gap';
type Stage = { name: 'decks' } | { name: 'brief'; deck: FastDeck } | { name: 'run'; scope: Scope; queue: Asked[]; at: number; first: Outcome[] } | { name: 'done'; scope: Scope; first: Outcome[] };

const scopeName = (s: Scope) => (s === 'mixed' ? 'Mixed round' : s === 'gap' ? 'Gap check' : s.name);

/** A missed question comes back this many questions later, at most this many times. */
const BACK_AFTER = 3;
const MAX_AGAIN = 2;
/** A right answer moves on by itself after this long; a missed one waits to be read. */
const MOVE_ON_MS = 1300;

const KIND: Record<FastItem['kind'], { who: string; ask: string }> = {
  decode: { who: 'Desk', ask: 'What does it mean?' },
  say: { who: 'In plain words', ask: 'Say it like the desk.' },
  reply: { who: 'Asked', ask: 'Your reply.' },
  misuse: { who: 'Spot the misuse', ask: 'Three of these are fine.' },
  snap: { who: 'Quick call', ask: '' },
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

export function FastTrack({ progress, today, onProgress, onBack, onLookUp }: Props) {
  const [decks, setDecks] = useState<FastDeck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>({ name: 'decks' });
  const live = useRef(progress);
  live.current = progress;
  const rec: FastRecord = useMemo(() => progress.fast ?? {}, [progress.fast]);

  const load = useCallback(() => {
    setError(null);
    loadFastTrack().then(setDecks, (e: unknown) => setError(e instanceof Error && e.message ? e.message : 'The decks could not be loaded.'));
  }, []);
  useEffect(load, [load]);

  const all = useMemo(() => (decks ?? []).flatMap((d) => d.items), [decks]);
  const deckOf = useMemo(() => new Map((decks ?? []).flatMap((d) => d.items.map((i) => [i.id, d] as const))), [decks]);

  const start = (scope: Scope) => {
    const mine = live.current.fast ?? {};
    const items = scope === 'gap' ? pickGapCheck(decks ?? [], mine, Math.random) : pickFast(scope === 'mixed' ? all : scope.items, mine, today, Math.random);
    if (!items.length) return;
    setStage({ name: 'run', scope, queue: items.map((item) => ({ item, order: shuffledOrder(item.options.length), again: 0 })), at: 0, first: [] });
    window.scrollTo(0, 0);
  };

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
    return (
      <Run
        key={`${stage.at}:${stage.queue[stage.at].item.id}:${stage.queue[stage.at].again}`}
        asked={stage.queue[stage.at]}
        at={stage.at}
        of={stage.queue.length}
        comesBack={stage.scope !== 'gap'}
        scope={deckOf.get(stage.queue[stage.at].item.id)?.name ?? scopeName(stage.scope)}
        onQuit={() => setStage(stage.first.length ? { name: 'done', scope: stage.scope, first: stage.first } : { name: 'decks' })}
        onAnswer={(right, ms) => {
          const asked = stage.queue[stage.at];
          const queue = [...stage.queue];
          let first = stage.first;
          if (asked.again === 0) {
            // Only the first try counts for the record: the repeat is there to fix it, not to score it.
            first = [...first, { item: asked.item, right, quick: ms <= fastMs(asked.item), ms }];
            onProgress({ ...live.current, fast: answerFast(live.current.fast ?? {}, asked.item, right, ms, today, Date.now()) });
          }
          // A gap check measures, so a miss there is not asked again: the deck's own drill does that.
          if (!right && stage.scope !== 'gap' && asked.again < MAX_AGAIN) queue.splice(Math.min(queue.length, stage.at + 1 + BACK_AFTER), 0, { item: asked.item, order: shuffledOrder(asked.item.options.length), again: asked.again + 1 });
          setStage({ ...stage, queue, first });
        }}
        onNext={() => {
          if (stage.at + 1 < stage.queue.length) setStage({ ...stage, at: stage.at + 1 });
          else setStage({ name: 'done', scope: stage.scope, first: stage.first });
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
        {stage.scope === 'gap' && (
          <Gaps
            decks={decks}
            deckOf={deckOf}
            first={stage.first}
            onBrief={(d) => {
              setStage({ name: 'brief', deck: d });
              window.scrollTo(0, 0);
            }}
            onDrill={start}
          />
        )}
        {missed.length > 0 && <Review title="Missed" tone="text-bad-ink" list={missed} />}
        {slow.length > 0 && <Review title="Right, but slow" tone="text-amber-ink" list={slow} />}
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
  return (
    <Frame onBack={onBack}>
      <div className="grid gap-3">
        <div className="grid grid-cols-3 gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-card">
          <Stat label="Fluent" value={`${total.fluent}`} sub={`/${total.total}`} tone="text-good-ink" />
          <Stat label="Due now" value={`${total.due}`} tone={total.due ? 'text-amber-ink' : undefined} />
          <Stat label="Not met yet" value={`${total.total - total.seen}`} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => start('gap')} className="group flex items-center gap-3 rounded-2xl bg-ink px-4 py-3.5 text-left text-bg shadow-card outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-semibold leading-tight">Gap check</span>
              <span className="block text-sm leading-snug opacity-75">
                {GAP_PER_DECK} from every deck, {decks.length * GAP_PER_DECK} in all. Ranks your decks weakest first.
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-bg px-3 py-1.5 font-mono text-sm font-bold text-ink transition group-hover:bg-violet group-hover:text-white">Go</span>
          </button>
          <button type="button" onClick={() => start('mixed')} className="group flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left shadow-card outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand">
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-semibold leading-tight text-ink">Mixed round</span>
              <span className="block text-sm leading-snug text-ink-3">{ROUND_SIZE} across every deck: what is due first, then what you haven't met.</span>
            </span>
            <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 font-mono text-sm font-bold text-bg transition group-hover:bg-violet group-hover:text-white">Go</span>
          </button>
        </div>
      </div>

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
                <p className="font-extrabold text-ink">{d.name}</p>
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
                  <button type="button" onClick={() => { setStage({ name: 'brief', deck: d }); window.scrollTo(0, 0); }} className="rounded-xl border border-line px-3.5 py-2 text-sm font-extrabold text-ink-2 transition hover:bg-sunken hover:text-ink">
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

      <p className="text-sm leading-relaxed text-ink-3">
        The decks are in the order to learn them. Read a deck's brief, then drill it. An answer counts towards <b className="text-ink-2">fluent</b> only when it is right and quick: 4 seconds for a two-way call, 10 for the rest. Each quick one sends the question further out (1, 3, 7, then 21 days), and it is fluent once it has
        come back right {FLUENT_BOX} times. A miss comes back three questions later and starts again. None of this touches your Known, Due or Strength.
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

function Review({ title, tone, list }: { title: string; tone: string; list: Outcome[] }) {
  return (
    <section>
      <h2 className={`mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${tone}`}>
        {title} · {list.length}
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {list.map((o) => (
          <li key={o.item.id} className="px-4 py-3">
            <p className="text-sm text-ink-3">{o.item.q}</p>
            <p className="font-bold text-ink">{o.item.options[0]}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{o.item.why}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A gap check's result: every deck, weakest first, with the way straight into its brief or drill. */
function Gaps({ decks, deckOf, first, onBrief, onDrill }: { decks: FastDeck[]; deckOf: Map<string, FastDeck>; first: Outcome[]; onBrief: (d: FastDeck) => void; onDrill: (d: FastDeck) => void }) {
  const rows = decks
    .map((d) => {
      const mine = first.filter((o) => deckOf.get(o.item.id) === d);
      return { d, asked: mine.length, right: mine.filter((o) => o.right).length, quick: mine.filter((o) => o.right && o.quick).length };
    })
    .filter((r) => r.asked > 0)
    .sort((x, y) => x.right / x.asked - y.right / y.asked || x.quick / x.asked - y.quick / y.asked);
  return (
    <section>
      <h2 className="mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">Your decks, weakest first</h2>
      <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {rows.map(({ d, asked, right, quick }) => {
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

/** One question: the line, the options (keys 1 to 4), then the answer and why. */
function Run({ asked, at, of, scope, comesBack, onAnswer, onNext, onQuit }: { asked: Asked; at: number; of: number; scope: string; comesBack: boolean; onAnswer: (right: boolean, ms: number) => void; onNext: () => void; onQuit: () => void }) {
  const { item, order } = asked;
  const [picked, setPicked] = useState<number | null>(null);
  const [took, setTook] = useState(0);
  const began = useRef(performance.now());
  const limit = fastMs(item);
  const right = picked !== null && order[picked] === 0;
  const snap = item.kind === 'snap';
  const kind = KIND[item.kind];

  const pick = useCallback(
    (i: number) => {
      if (picked !== null || i >= order.length) return;
      const ms = performance.now() - began.current;
      setPicked(i);
      setTook(ms);
      if (order[i] !== 0) buzz(30);
      onAnswer(order[i] === 0, ms);
    },
    [picked, order, onAnswer],
  );

  // Keys: 1 to 4 answer, Enter or Space goes on, Escape leaves the round.
  const act = useRef({ pick, onNext, onQuit, picked });
  act.current = { pick, onNext, onQuit, picked };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
      const a = act.current;
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        a.pick(Number(e.key) - 1);
      } else if ((e.key === 'Enter' || e.key === ' ') && a.picked !== null) {
        e.preventDefault();
        a.onNext();
      } else if (e.key === 'Escape') a.onQuit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A right answer moves on by itself; a missed one stays up to be read.
  useEffect(() => {
    if (!right) return;
    const t = window.setTimeout(() => act.current.onNext(), MOVE_ON_MS);
    return () => window.clearTimeout(t);
  }, [right]);

  const quick = took <= limit;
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
          {picked === null ? <div className="h-full origin-left animate-drain bg-violet" style={{ animationDuration: `${limit}ms` }} /> : <div className={`h-full origin-left ${right && quick ? 'bg-good' : right ? 'bg-amber' : 'bg-bad'}`} style={{ transform: `scaleX(${Math.max(0, 1 - took / limit)})` }} />}
        </div>
        <div className="px-4 pb-4 pt-3.5 sm:px-6 sm:pb-6 sm:pt-5">
          <p className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-3">
            <span className="shrink-0 whitespace-nowrap text-violet-ink">{item.kind === 'reply' && item.who ? `${item.who} asks` : kind.who}</span>
            <span aria-hidden="true">·</span>
            <span className="min-w-0 truncate">{scope}</span>
            {asked.again > 0 && <span className="ml-auto shrink-0 rounded bg-amber-soft px-1.5 normal-case tracking-normal text-amber-ink">again</span>}
          </p>
          <p className={`mt-2 text-ink ${snap ? 'text-xl font-extrabold leading-snug' : 'font-display text-[22px] font-semibold leading-snug sm:text-[26px]'}`}>{item.kind === 'decode' || item.kind === 'reply' ? `“${item.q}”` : item.q}</p>
          {kind.ask && <p className="mt-1.5 text-sm font-bold text-ink-3">{kind.ask}</p>}

          <div className={`mt-4 grid gap-2.5 ${snap ? 'sm:grid-cols-2' : ''}`}>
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
                  <span className="min-w-0 flex-1">{item.options[opt]}</span>
                </button>
              );
            })}
          </div>

          {picked !== null && (
            <div className="mt-4 animate-fade" role="status">
              <p className={`font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${right && quick ? 'text-good-ink' : right ? 'text-amber-ink' : 'text-bad-ink'}`}>
                {right && quick ? 'Right and quick' : right ? 'Right, but slow' : comesBack ? 'Missed: back in three' : 'Missed'} · {(took / 1000).toFixed(1)}s
              </p>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-2">{item.why}</p>
              <div className="mt-3 flex items-center gap-3">
                <Button onClick={onNext} className="!py-2.5">
                  {at + 1 < of ? 'Next' : 'Finish'}
                </Button>
                <span className="hidden text-xs font-bold text-ink-3 lg:inline">Enter or Space</span>
              </div>
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 hidden text-center text-xs font-bold text-ink-3 lg:block">Keys 1 to {order.length} answer · Esc leaves</p>
    </div>
  );
}
