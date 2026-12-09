# Journeys

What a learner actually does, driven in a browser against the real Worker.

The test suite (`npm test`) covers pure functions: the scheduler, the merge, question building, the
content. None of it opens the app. Every fault that reached a learner in practice has been in the
seams instead — a tap that showed nothing until the server answered, a request with no deadline
that left a dead screen, work lost on a reload — and a green suite said nothing about any of them.
These journeys cover that gap.

They are not part of CI, because every push already spends Cloudflare build minutes. Run them
yourself before merging anything that touches a screen, a request, or the lesson flow.

## Running them

```sh
node tools/journeys/run.mjs                 # all of them
node tools/journeys/run.mjs reload          # only journeys whose name contains "reload"
RTT=800 node tools/journeys/run.mjs         # pretend the connection is worse
SKIP_BUILD=1 node tools/journeys/run.mjs    # reuse the dist already built
```

A line per check, then `N ok, N failed`, and a non-zero exit if anything failed.

Needs:

- **Node 22 or newer**, for `node:sqlite` (the stand-in for D1).
- **Playwright and a Chromium**, found in `node_modules`, in `/opt/node-tools/node_modules`, or
  wherever `PLAYWRIGHT_PATH` points. The browser is `/opt/pw-browsers/chromium` unless
  `CHROMIUM_PATH` says otherwise.

It builds the app, runs `worker/index.ts` over a sqlite database in the system temp directory, makes
an admin account with a learner's worth of progress, and drives it. Nothing is written inside the
repo, and the real database is never touched.

## What each journey is for

| Journey | The fault it would have caught |
| --- | --- |
| every screen opens | a screen that throws, shows nothing, or scrolls sideways on a phone |
| a pick is seen to land at once | a tap that waits on the server with nothing on screen |
| a reload comes back to the same question | a lesson ended by a refresh |
| a request that never answers lets go | a stalled request leaving the screen dead for ever |
| a match round can be finished | a round that cannot be completed, with no way out but a reload |
| each mode answers a tap at once | the same dead tap, in Call It, Headline Desk and Finnections |
| every screen has a way out | a screen a bad connection strands a learner on, and the blank mock round |
| an app that cannot fetch its terms says so | a start-up failure with nothing to press |
| a lesson whose cards can't be fetched is kept | a resumed lesson full of empty questions |
| a lesson can be left when the server stops | a lesson that holds the learner once marking fails |
| a reload in a drill comes back to it | a drill's whole run thrown away by a refresh |
| a reload in a desk case comes back to it | a case's calls thrown away by a refresh |
| a reload in a mock round keeps the clock | twelve minutes of a timed round thrown away by a refresh |

## Finding things on the screen

A journey should tap what a learner taps, but it still has to find it. Prefer a role and a name
(`getByRole('button', { name: /^Got it$/ })`); where the text on a control is content rather than
a label, as a lesson option's is, the markup carries a hook instead: `button[data-opt]` in
`src/components/Lesson.tsx`. Note that an answered question keeps its options on the screen,
disabled, so the helpers here look only at enabled ones — otherwise a walker taps a dead button
and the journey times out on the harness rather than on the app.

## Adding one

Add an object to the list in `journeys.mjs` with a `name` and a `run(check)`. `check(what, ok,
detail)` records a verdict; `open()` gives a signed-in page (and the page errors it has seen), and
`slow(page, ms)` adds that much delay each way. Write the check as the thing a learner would
notice, not as the shape of the code: "the pick shows within 150ms", not "setPicked was called".
