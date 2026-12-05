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
| Dealer positioning and GEX | long and short gamma, the flip, call and put walls, pinning, max pain | asked for |
| Vol, one level deeper | the surface, event vol, sticky strike, vol of vol, variance swaps, correlation and dispersion | gap: the next layer once vol talk is fluent |

**Flow and trading**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| Order flow and scalping | order book imbalance, aggressor flow, CVD, absorption, sweeps, icebergs, microprice, adverse selection | asked for |
| Levels and price action | support and resistance, breakouts and fakeouts, trend and range days, VWAP, opening range, volume by price, gaps | gap: scalpers and flow traders talk in levels |
| Execution and making prices | passive and aggressive, slippage, impact, VWAP orders, shortfall, two-way prices, axes, blocks | gap: how any of it actually gets traded |
| Positioning and market talk | price against open interest, trapped writers, put-call ratio, crowded and clean, the pain trade, risk-on and risk-off | gap: the daily commentary |
| Futures, basis and carry | premium and discount, fair value, cash and carry, rollover, contango, leverage | gap: every hedge and every positioning read goes through futures |
| India F&O mechanics | cash or delivery, the ban, SPAN and peak margin, margin benefit, expiry day, lots and freeze, weekly expiry, participant-wise OI | gap: the local rules that change what people do |

**The wider desk**

| Deck | Covers | Asked for, or a gap |
| --- | --- | --- |
| Risk and P&L talk | P&L explain, convexity, gross and net, VaR and stress, limits and stops, margin calls, drawdown, tail risk | gap: how a desk talks about its own book |
| Macro, rates and the rupee | hawkish and dovish, what's priced, yields and duration, the curve, real yields, the dollar, carry trades, liquidity, FII and DII flows | gap: what moves the index in the first place |
| Edge and strategy talk | alpha and beta, Sharpe, momentum and mean reversion, pairs, factors, expectancy, capacity, overfitting | gap: the quant half of the room |

A last deck, **From the syllabus**, is not written here: it is the syllabus's own talk items (`src/data/talk.json`) for the trading-floor areas.

## Left out on purpose

- **Pricing-model maths** (deriving Black-Scholes, the formulas for each greek). The syllabus teaches the terms; the fast track is for speaking, not deriving.
- **Exotic options** (barriers, digitals, autocallables). Rare on an Indian listed-derivatives desk.
- **Credit and bond-desk depth** beyond yields, duration and the curve, and **commodities** beyond contango and backwardation. The syllabus has areas for both.
- **Crypto** (perpetuals, funding rates).
- **Technical indicators** (RSI, MACD and the like). Levels and volume are in; indicator settings are not desk talk.

Any of these can be a deck: add it to the JSON under a group, with a brief and at least 15 items.

## Facts that date

The India F&O mechanics deck follows the glossary (`src/data/terms/`), which is where the dated facts live: the weekly expiry days, the 95% and 80% ban levels, the extra expiry-day margin, the STT rates. When one of those changes, change the glossary term and then the deck. The deck deliberately has no item on STT at exercise, because since April 2026 exercising is no longer much dearer than selling.

## The gap check

Two questions from every deck in one sitting, never-asked ones first. The result lists the decks weakest first (Gap: one missed; Slow: right but not quick; Solid), with the brief and the drill one tap away. A miss in a gap check is not asked again there; the deck's drill does that.
