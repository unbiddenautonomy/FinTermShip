# Fast track: what it covers and why

The fast track is the admin's own drill for desk and market talk (`/fasttrack`, admin only). This page is the coverage map: what a desk conversation draws on, which deck covers it, and what was left out on purpose. Content is in `src/data/fasttrack.json`; rules in `src/lib/fasttrack.ts`.

## How the gaps were found

Nachi's first list was greeks, hedge types, scalping, decay, GEX and order book imbalance. Those are the options-flow half of the conversation. Working outwards from what gets said on an index derivatives desk in a normal day, the rest falls into three more areas: what structure someone has on, what the futures and the rules of the Indian market are doing, and the wider talk (risk, macro, strategy) that every one of those conversations leans on.

## The decks, in the order to learn them

**Options**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| The four greeks | delta, gamma, theta, vega, how each is said | asked for |
| Structures by name | straddle, strangle, call and put spreads, iron condor, butterfly, calendar, ratio, backspread, synthetics, wings and legs | gap: you can't follow "what have they got on" without it |
| Decay and expiry | theta, where it bites, breakeven move, expiry day, pin risk, rolls | asked for |
| Vol talk | implied and realised, rule of 16, bid and offered, skew, the curve, the crush, India VIX | gap: greeks are quoted against vol all day |
| Hedges | delta hedging, gamma scalping, collars, put spreads, risk reversals, beta and tail hedges | asked for |
| Vanna, charm and the rest | second-order greeks and the flows blamed on them | asked for |
| Dealer positioning and GEX | long and short gamma, the flip, the call wall and put base read through the writers, pinning, max pain as a rough guide, and why the US assumption behind GEX fits the Nifty poorly | asked for |
| Vol, one level deeper | the surface, event vol, sticky strike, vol of vol, variance swaps, correlation and dispersion | gap: the next layer once vol talk is fluent |

**Flow and trading**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| Order flow and scalping | order book imbalance, aggressor flow, CVD, absorption, sweeps, icebergs, microprice, adverse selection | asked for |
| Levels and price action | support and resistance, breakouts and fakeouts, trend and range days, VWAP, opening range, volume by price, gaps | gap: scalpers and flow traders talk in levels |
| Execution and making prices | passive and aggressive, slippage, impact, VWAP orders, shortfall, two-way prices, axes, blocks | gap: how any of it actually gets traded |
| Positioning and market talk | price against open interest, trapped writers, put-call ratio, crowded and clean, the pain trade, risk-on and risk-off | gap: the daily commentary |
| Futures, basis and carry | premium and discount, fair value, cash and carry, rollover, contango, leverage | gap: every hedge and every positioning read goes through futures |
| The scalper's rules | scratching a trade, R, sizing off the stop, the daily loss limit, tilt and revenge trading, overtrading, expectancy, gross and net | review: scalping was taught as reading flow, with none of the rules that keep a scalper solvent |

**The Indian market**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| India F&O mechanics | cash or delivery, the ban, SPAN and peak margin, margin benefit, expiry day, lots and freeze, weekly expiry, participant-wise OI, the settlement price, STT and other costs, delivery margin in expiry week | gap: the local rules that change what people do |
| Expiry-day talk | gamma blast, hero-zero, change in OI, OI shifting, trapped writers and longs, adjustments, the 9:20 straddle, sell on rise, the last half hour | review: the glossary's own expiry slang was not in the drill |
| The morning call | GIFT Nifty, overnight cues, the pre-open, FII and DII figures, levels and bias, gaps | review: how every desk day starts |
| The calendar | RBI policy, CPI, the Budget, the Fed and US data, results season, index rebalances, expiry days, event vol | review: the dates the talk is organised around |
| Who trades Indian options | clients, pros, FIIs and DIIs, who buys and who writes, SEBI's loss studies, the 2024 curbs and what came after, the Jane Street order | review: the people on the other side, and the rules that changed |

**The wider desk**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| Risk and P&L talk | P&L explain, convexity, gross and net, VaR and stress, limits and stops, margin calls, drawdown, tail risk | gap: how a desk talks about its own book |
| Macro, rates and the rupee | hawkish and dovish, what's priced, yields and duration, the curve, real yields, the dollar, carry trades, liquidity, FII and DII flows | gap: what moves the index in the first place |
| Edge and strategy talk | alpha and beta, Sharpe, momentum and mean reversion, pairs, factors, expectancy, capacity, overfitting | gap: the quant half of the room |
| Results and stock talk | beat, miss and in line, top and bottom line, YoY and QoQ, margins in bips, guidance and commentary, cutting numbers, upgrades, re-rating, the results straddle, drift | review: company talk was missing entirely |

**Putting it together**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| Desk sums | lots to rupees, delta to lots, straddle to implied move, vol to a daily move, greeks in rupees, spread maths, the beta hedge, fair premium and carry, sizing and expectancy | review: nothing made you work a number |
| Stacked lines | whole desk sentences with three ideas in them, and what-do-you-do-next scenarios | review: real talk stacks terms; single-term questions don't train that |

A last deck, **From the syllabus**, is not written here: it is the syllabus's own talk items (`src/data/talk.json`) for the trading-floor areas.

## Left out on purpose

- **Pricing-model maths** (deriving Black-Scholes, the formulas for each greek). The syllabus teaches the terms; the fast track is for speaking, not deriving.
- **Exotic options** (barriers, digitals, autocallables). Rare on an Indian listed-derivatives desk.
- **Credit and bond-desk depth** beyond yields, duration and the curve, and **commodities** beyond contango and backwardation. The syllabus has areas for both.
- **Crypto** (perpetuals, funding rates).
- **Technical indicators** (RSI, MACD and the like). Levels and volume are in; indicator settings are not desk talk.

Any of these can be a deck: add it to the JSON under a group, with a brief and at least 15 items.

## Facts that date

Decks with rules, rates or timings carry `"checked"`: the day those facts were last checked against current sources. The brief shows the date, and after 180 days the deck is marked "Recheck facts". All five dated decks were checked on 6 December 2026. When rechecking, search for the current state of each line below, fix the deck (and the matching glossary term in `src/data/terms/`), and move the date.

| Fact | As checked | Decks |
| --- | --- | --- |
| Weekly expiries | One per exchange: Nifty on Tuesday (NSE), Sensex on Thursday (BSE); monthly on the last Tuesday and last Thursday. SEBI has talked of ending weeklies; nothing decided. | india, morning, calendar, players |
| Lot size | Nifty 65 since January 2026 (75 before). Every sum states the lot size it uses. | sums |
| STT | Sell side: 0.15% of option premium, 0.05% on futures; 0.15% of intrinsic value on exercise. Since 1 April 2026. | india, calendar, sums |
| Trading hours and settlement | From 7 December 2026: normal trading in F&O stocks to 3:30 pm, closing auction 3:30 to 3:40, F&O to 3:45, expiring index contracts stop at 3:30. Index final settlement is the index from each stock's 3:00 to 3:30 average. The closing auction began on 3 August 2026. | india, expiry, calendar |
| Pre-open | 9:00 to 9:15 am, one call auction. | morning |
| GIFT Nifty hours | Extended again on 2 November 2026 to nearly round the clock. The deck gives no hours for that reason. | morning |
| The ban, margins | 95% to enter, 80% to leave; extra 2% margin on short options on expiry day; delivery margin steps up over the last four days. | india |
| RBI policy | Six meetings a year, decision at 10 am. The next ends 5 February 2027: that line goes stale first. | calendar |
| CPI, Budget, Fed, US data | CPI around the 12th after the close; Budget on 1 February; eight Fed meetings, decision around midnight India time; US jobs and CPI in the Indian evening. | calendar |
| Index reviews | Nifty: effective end of March and September. MSCI: February, May, August, November. | calendar |
| SEBI loss study | Year to March 2026: 87.7% of individual traders lost, ₹91,685 crore in all, about ₹1.2 lakh each, 92% of it in options. A new study comes each year, around July or August. | players |
| 2024 curbs | One weekly per exchange, ₹15 lakh contracts, premium up front, expiry-day margin, no calendar relief on expiry day, intraday position checks. | players |
| Jane Street | Interim order July 2025, ₹4,843 crore set aside, contested; no final order as of October 2026. | players |

The glossary's GIFT Nifty term was corrected in the same change (it said "nearly 21 hours a day").

## How fluent is earned

- A question is first answered by picking from options. That takes it to the second box and no further.
- From the second box it is asked from memory: the line alone, say the answer, show it, mark yourself "Had it" or "Didn't". Fluent (the third box) can only be reached this way. Misuse items from the syllabus are the exception, since they are nothing without their four lines.
- Quick is 4 seconds for a two-way call and 10 for four lines. The first time a question is met, reading time for the line and its options is added (up to 25 seconds); a sum gets 20 to 25 seconds; from memory the limit is a few seconds plus the time to read the line.
- A right answer on a question that is not due yet changes nothing, so drilling one deck five times in a sitting leaves it where one round left it. A miss always counts.
- A mixed round asks what is due first, then new questions from the next deck in learning order. Only the gap check asks cold from every deck, on purpose.
- Wrong options are near-misses: the neighbouring idea, the same idea reversed, the right mechanism with the wrong cause. About 130 throwaway options were replaced in the review of 6 December 2026.

## The gap check

Two questions from every deck in one sitting, never-asked ones first. The result lists the decks weakest first (Gap: one missed; Slow: right but not quick; Solid), with the brief and the drill one tap away. A miss in a gap check is not asked again there; the deck's drill does that. The last result is kept (`progress.fastLog.gap`) and shown on the decks page.

## Flagging a question

After any answer, "Flag: wrong or unclear" (or the F key) marks the question. Flagged questions are listed at the foot of the decks page with their ids, and "Copy the list" puts them on the clipboard to hand to whoever fixes the content.
