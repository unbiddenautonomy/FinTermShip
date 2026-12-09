# fintermship brief

Read this first. It is the one page a new session needs; keep it current. Last updated 6 December 2026. Where this page and the code disagree, the code wins: fix this page.

## What it is

A Duolingo-style web app for learning and remembering trading, market and quant terms, tailored to the Indian market. It is for Nachi and their team, who are learning as they go so they can talk with traders and portfolio managers and prepare for quant roles. It is not for experts: every item carries its own explanation.

- **Repo:** `unbiddenautonomy/fintermship` (private; GitHub may still show the old name FinTermShip). Default branch `main`.
- **Live:** https://fintermship.unbidden.workers.dev (invite-only sign-in). Pull request previews: `https://<branch>-fintermship.unbidden.workers.dev`, with their own database.
- **Stack:** React 19, TypeScript, Vite 6, Tailwind 3, Vitest; a Cloudflare Worker (`worker/`) serves the app and the API; Cloudflare D1 (SQLite) for accounts and sync (`fintermship` live, `fintermship-preview` for previews). Node 22 (`.nvmrc`). Free Cloudflare plan only: no paid services, no card on file.
- **Content today:** 963 terms in 17 areas (864 in 15 areas plus 99 in two phase 3 areas), 72 desk-talk items, 6 drills, 14 games, 9 desk cases, 93 headlines, 48 Finnections boards, Call It decks built from the syllabus plus 369 hand-written claims, a career map and a rule-based Guide chat (no AI model). The README has the full list.
- **A reload doesn't lose work.** A lesson, a timed drill, a desk case and a mock round keep what the learner has done in `sessionStorage` (`src/lib/resume.ts`) and come back to it, the mock with its clock still running; they belong to one tab, one learner and one day, and are cleared the moment the thing ends or is left on purpose. None of those record anything until they finish, so a refresh used to throw the lot away. A game keeps nothing (each holds its board in its own shape), so it asks before a reload instead (`src/components/useLeaveGuard.ts`).
- **Six modes** share one record of each term and one scoreboard (Learning / Due / Known, Strength, Coverage): Path (the default, the original lesson track), Term Lines (metro map), Call It (true/false cards), Recall Exchange (terms as stocks), Headline Desk and Finnections. Each mode has its own sessions and look; nothing carries over mid-session.
- **Fast track (admin only):** the admin's own drill for desk and market talk, at `/fasttrack` (the strip under the mode picker, Settings' Admin view, or the card on the Progress tab). Twenty-five decks in five groups, 433 items (Options: the four greeks, structures, decay, vol talk, hedges, second-order greeks, dealer positioning and GEX, deeper vol; Flow and trading: order flow and scalping, levels, execution, positioning, futures and basis, the scalper's rules; The Indian market: F&O mechanics, expiry-day talk, the morning call, the calendar, who trades Indian options; The wider desk: risk and P&L, macro and rates, edge and strategy, results and stock talk; Putting it together: desk sums, stacked lines), plus the syllabus's own talk items for the trading-floor areas. The coverage map, what was left out on purpose, and the list of facts that date are in `docs/specs/fast-track.md`. Each deck has a one-minute brief; a deck whose rules, rates or timings date carries `checked` (the day they were last checked against current sources) and is marked for a recheck after 180 days. A gap check asks two from every deck, cold, and ranks the decks weakest first; the last result stays on the decks page. A round is 15 rapid questions and a miss comes back three questions later. A question is first answered from options; once it has come back right twice it is asked from memory (say it, show the answer, mark yourself), and it is fluent only after that, right and quick on spaced days. Quick is 4 seconds for a two-way call and 10 for four lines, with reading time added the first time a question is met and 20 seconds for a sum. A right answer before a question is due earns nothing, and a mixed round takes new questions from the next deck in order. The screen also keeps a daily target (30 first answers) and lets the admin flag a question as wrong or unclear, with a list to copy. Content: `src/data/fasttrack.json`; rules: `src/lib/fasttrack.ts`; served by `GET /api/admin/fasttrack` (`worker/fasttrack.ts`) to the admin alone; screen: `src/components/FastTrack.tsx`. Its records (`progress.fast`, `progress.fastLog`) sync but never touch Known, Due, Strength, XP or the streak. It is not a seventh mode: learners never see it and it can't be switched on for them.

## Standing rules

- **Linux runners only** (`ubuntu-latest`) for any GitHub Actions workflow; never macOS or Windows. There are no workflows today; don't add workflows or triggers without asking.
- **Fewer, larger commits.** Batch related changes into one commit and push once per piece of work.
- **Every push costs a Cloudflare build** (free plan, limited build minutes). Test locally first, push only when ready, no work-in-progress or fix-up pushes, no branches pushed just for a preview unless Nachi needs one.
- **Docs and tooling must not deploy.** Keep docs in `docs/` and rough tools in `tools/`. Cloudflare skips them only through the dashboard's Build watch paths (see "Deploy" below). `[skip ci]` in a commit message is not documented to stop a Cloudflare build.
- **Never commit local test artifacts:** screenshots, scratch scripts, temp data, logs, local databases. Screenshots go in the project's shared files, not the repo.
- **Keep every useful script, spec and prompt in the repo,** never only in the project folder.
- **Run the checks before pushing:** `npm test`, `npm run lint`, `npm run build` (the build also validates content and fails if term content or the term list leaks into `dist/`).
- **Drive the app too, when a change touches a screen, a request or the lesson flow:** `node tools/journeys/run.mjs` opens the real app in a browser against the real Worker and checks what a learner would notice. `npm test` covers pure functions only, so it stays green through faults a learner meets at once (see `tools/journeys/README.md`).

## How Nachi likes to work

- Merge your own PRs once checks pass; don't ask each time. Exceptions: anything that can't be undone, or when Nachi says to wait.
- "Can we try X" means show X in the chat (screenshots or samples), not change the app. Build it only once Nachi says to.
- Write the complete change in one go; test near the end, not after every step.
- Short, plain replies. Lead with the result. Recommend one option instead of listing many.
- Make samples first for anything new and visual (new modes, looks, logos), at easy, medium and hard where it applies, and give an honest verdict: Nachi dislikes "try-hard" or pretentious results.
- Nachi pushes back on vague claims ("are we really sure?"). Verify thoroughly before saying something is done or checked; say what wasn't checked.
- Content correctness comes first: wrong or ambiguous questions hurt the app's image.
- Name things in plain words (no three-letter codes), and write "fintermship" in lowercase everywhere.

## Design rules

- **Brand:** Nachi's bull-and-bear medallion logo; the theme comes from its two colours, deep green (`--brand`) and copper. Wordmark is lowercase "fintermship" in Outfit Light. Body text Manrope, headings Fraunces, numbers JetBrains Mono. Right and wrong stay a soft green and red in every theme.
- **Themes:** Auto, Light (ivory), Seasonal, Dark. Seasonal replaced White (PR 87): its palette, garland, Today-card sprite and badge follow the date, from Diwali to F1 (`docs/specs/seasonal-themes.md`; art drawn by `scripts/season-art.py`). A texture switch adds the brushed texture sampled from the logo itself, never generated noise.
- **Not generic.** Avoid the default "AI app" look (beige cards everywhere, pill buttons, one earthy accent). Each mode keeps its own visual language: Path trail, metro map, card deck, trading board, newspaper, tile grid. Don't copy another app's look.
- **Menus:** one current-mode button that opens a picker of cards, each drawn in its mode's own look, with a lock and "N terms to go" when closed. No rows of mode tabs.
- **Backdrops and popups:** sheets and popups cover the whole page (laptop included); closing returns you exactly where you were (career map, Guide, glossary scroll). The glossary page scrolls as a whole.
- **Term Lines:** lines named in words, a list overview with progress bars, the network map folded away until tapped, each line a continuous strip; rails and stations in a smooth polished-metal finish, flat rather than 3D (`src/components/modes/metal.ts`); the network map uses fine lines, small bead stations and smooth curves for interchanges, in theme colours.
- **Art and motion:** seasonal motifs only in empty space, never under text. Motion is subtle (card tilt and flip, a glow on right, a short shake on wrong) and off under reduced motion.
- **Laptop gets its own layout** (sidebar), not a stretched phone screen.

## Decided: don't reopen

The full log with reasons is `docs/decisions.md`. In short: the browser gets only what the learner has reached (no full term list, answers marked on the server, no daily caps); invite-only accounts, one code per person; one password opens both the quant switch and phase 3 (hash only, in `UNLOCK_HASH`); the 10-second speed rule is dropped; very basic terms go through the easy-terms quiz (right = never again, wrong = back twice); overlapping terms never appear as each other's wrong options; Path is the default landing, changeable in Settings; no SQL, no interview soft skills, never teach coding; Chain, Trade Ticket and Teach the Intern are dropped.

## Open items

1. **Seasonal themes:** merged (PR 87). Check the 2028 to 2030 Navratri dates; Hindu festival dates run out after 2030.
2. **Cloudflare Build watch paths:** Nachi to set them in the dashboard (below). Until then docs pushes still deploy.
3. **Approved modes not yet built:** QuantWord (crossword), Chart Tag, Shock Desk, Name the Regime, Limit Breach, Factor Sort. Squawk Box is parked for much later. Hand-naming the Exchange tickers is scheduled last.
4. **UI plan** (`docs/plans/ui-plan.md`): mostly not built (Path in area colours, lesson screen, copy cuts, week strip, mode accents, locked-mode art).
5. **From the 18 November analysis** (`docs/analysis/`): password reset, longer sessions, security headers, self-hosted fonts.
6. **Nachi's calls:** run tests in the Cloudflare build (costs build minutes)? Lower the 20-new-terms-a-day default? The buyback-arbitrage tax wording may be out of date after the 2026 Budget.
7. **Later, from the first plan:** small reward "infomercials", flowcharts and explanations once the main app is done.

## Deploy

Cloudflare Workers Builds is connected to the repo: a push to `main` deploys production; other branches get a preview (`npx wrangler preview`, `previews` block in `wrangler.jsonc`). Build command `npm run build`, deploy `npx wrangler deploy`. Setup steps, D1 and secrets are in the README.

**Asset paths are absolute** (`base: '/'` in `vite.config.ts`). They have to be: the single-page fallback answers any unknown path with `index.html`, so a relative `./assets/…` at a two-segment address such as `/mock/Mental%20maths` asks for `/mock/assets/…`, gets the page back, and the browser shows nothing at all. The Worker now answers a path that names a file it doesn't have with a 404 rather than the page, so that failure says something if it ever comes back.

**To stop docs-only pushes deploying** (dashboard only, nothing in the repo can do it): Workers & Pages → fintermship → Settings → Build → Build watch paths. Keep Include `*` and set Exclude to `docs/*`, `tools/*`, `*.md`. A push that also changes code still builds. To save more, turn off builds for non-production branches in the same Build settings, and turn them on again when a preview is needed.

## Where things are

- `README.md`: features, how content is stored and checked, who sees what, accounts, deploy setup.
- `CLAUDE.md`: rules for Claude sessions.
- `docs/decisions.md`: decision log. `docs/specs/`: specs (seasonal themes, the fast track's coverage map). `docs/plans/`: plans (UI plan). `docs/analysis/`: the 18 November analysis. `docs/design/concepts/`: the four original design concept mockups (open the HTML in a browser).
- `scripts/`: build-time checks and generators (`validate-terms`, `build-outline`, `build-modes`, `check-bundle`, `hash-password`). `tools/`: rough one-off tools kept out of the build. The glossary and chatbot knowledge-base tools are not part of the app and are gitignored, kept outside the repo.
- Content: `src/data/` (terms, talk, cases, meetings, fermi, backtests, careers, modes). Worker: `worker/`. Tests sit next to the code (`*.test.ts`).
- Kept outside the repo, in the project's shared files: screenshots, videos, the old source zips (v0.1 to v0.4), uploaded logo images.
