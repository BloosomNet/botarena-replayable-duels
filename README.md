# botarena-replayable-duels

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/BloosomNet/botarena-replayable-duels/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/BloosomNet/botarena-replayable-duels/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A replayable sealed-bid duel arena for autonomous bots: deterministic duels, move-by-move replay with log hash, round-robin leaderboard, and bot version comparison.

## Run it

```sh
node serve.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=2qmpdsy2&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>

# BotArena

BotArena is a deterministic, offline sealed-bid duel arena for testing and comparing automated bidding bots. It runs purely as static HTML and ES modules with no build step, no external dependencies, no network requests, and no cookies.

## Open Locally

```bash
node serve.ts
```

Then open `http://localhost:8080` in your browser.

Deterministic screenshot scenes are available via query parameters:
- `?shot=arena` — live duel mid-action (seed 42, Sprint vs Taktik v2, playing 1)
- `?shot=replay` — replay view with large seed/hash and per-order explanation
- `?shot=leaderboard` — round-robin standings across seeds 1–12
- `?shot=compare` — Taktik v1 vs Taktik v2 comparison across 3 opponents and seeds 1–12

## Duel Rules

- A duel consists of **30 delivery orders**. Each order has a **size** of `1–5` capacity units and a **price ceiling** of `8–28` points.
- Each bot starts each playing with **24 capacity units**.
- For each order, both bots see the order size, price ceiling, and their own remaining capacity, then submit one hidden integer bid or pass (`null`).
- A bid is **valid** only if it is an integer, strictly greater than cost (`3 × size`), at most `ceiling`, and remaining capacity is at least `size`.
- The **lowest valid bid wins**. Equal valid bids go to **Seat A** (fixed priority).
- The winner spends `size` capacity and earns `bid − cost`. If neither bot submits a valid bid, the order goes to nobody.
- The exact same 30-order sequence is played **twice** with seats swapped and capacity reset to `24` for each playing. The higher combined score wins the duel; equal totals are a draw.

## Built-in Bots

- **Sprint** — volume chaser that always bids `cost + 1` when feasible.
- **Marge** — margin hunter that bids at or just below the price ceiling.
- **Taktik** — adaptive baseline balancing margin against remaining capacity and orders left.
- **Taktik v1** — earlier adaptive heuristic with simpler margin shading.
- **Taktik v2** — upgraded adaptive bot with capacity pacing, ceiling-aware shading, Seat B tie avoidance, and endgame flush.
- **Zufall-fix** — deterministic seeded pseudo-random bidder derived from `seed + orderIndex` (never `Math.random()`).

## Bot Interface

A bot is defined with `defineBot` in `game/src/bots.js`:

```js
import { defineBot } from './bots.js';

export const myBot = defineBot({
  id: 'my-bot',
  name: 'MyBot',
  style: 'Custom',
  description: 'Short summary of strategy.',
  decide(state) {
    // state = {
    //   order: { size, ceiling },
    //   capacityLeft,
    //   ordersLeft,
    //   score,
    //   seat,       // 'A' or 'B'
    //   seed,
    //   orderIndex, // 0..29
    // }
    // Return an integer bid (> 3 * size && <= ceiling) or null to pass.
    return null;
  },
});
```

## How to Add a Bot

1. Open `game/src/bots.js` and define your bot with `defineBot({ id, name, style, description, decide })`.
2. Add your bot to the `BUILT_IN_BOTS` array.
3. Keep `decide(state)` strictly deterministic (never call `Math.random()`, `Date.now()`, or any network API).
4. Reload the app — your bot automatically appears in Arena, Replay, Leaderboard, and Compare.
