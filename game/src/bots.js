// BotArena built-in bots & interface definition.
// All bots are strictly deterministic (never call Math.random).

import { DUEL_RULES } from './duel-engine.js';

/**
 * BOT_INTERFACE: defineBot({ id, name, style, description, decide })
 * decide(state) receives:
 *   { order: { size, ceiling }, capacityLeft, ordersLeft, score, seat, seed, orderIndex }
 * Returns integer bid (> 3*size && <= ceiling && capacityLeft >= size) or null to pass.
 */
export const BOT_INTERFACE = `function decide(state) {
  // { order: { size, ceiling }, capacityLeft, ordersLeft, score, seat, seed, orderIndex }
  // cost = 3 * state.order.size; return integer bid (> cost && <= ceiling) or null to pass.
}`;

export function defineBot({ id, name, style = '', description = '', decide }) {
  if (!id || !name || typeof decide !== 'function') {
    throw new Error('Bot requires id, name, and decide function');
  }
  return Object.freeze({ id, name, style, description, decide });
}

function clampBid(bid, cost, ceiling) {
  const minValid = cost + 1;
  if (minValid > ceiling) return null;
  const n = Math.round(bid);
  return Math.max(minValid, Math.min(ceiling, n));
}

function seededUnit(seed, orderIndex, seat, salt = 0) {
  let h = (seed >>> 0) ^ Math.imul(orderIndex + 1, 0x9e3779b1);
  h ^= seat === 'A' ? 0x517cc1b7 : 0x2c1b3c6d;
  h ^= Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Sprint: aggressive volume chaser, always bids cost + 1 when feasible. */
export const sprintBot = defineBot({
  id: 'sprint',
  name: 'Sprint',
  style: 'Volume',
  description: 'Always bids cost + 1 to win every feasible order regardless of margin.',
  decide({ order, capacityLeft }) {
    const cost = order.size * DUEL_RULES.costPerUnit;
    if (capacityLeft < order.size || cost + 1 > order.ceiling) return null;
    return cost + 1;
  },
});

/** Marge: margin hunter, bids at or one below ceiling. */
export const margeBot = defineBot({
  id: 'marge',
  name: 'Marge',
  style: 'Margin',
  description: 'Protects high profit per order by bidding right near the price ceiling.',
  decide({ order, capacityLeft }) {
    const cost = order.size * DUEL_RULES.costPerUnit;
    const margin = order.ceiling - cost;
    if (capacityLeft < order.size || margin <= 0) return null;
    if (margin <= 2) return order.ceiling;
    return clampBid(order.ceiling - 1, cost, order.ceiling);
  },
});

/** Taktik v1: early adaptive heuristic (rough capacity ratio, naive flat shading). */
export const taktikV1Bot = defineBot({
  id: 'taktik-v1',
  name: 'Taktik v1',
  style: 'Adaptive v1',
  description: 'Baseline Taktik: simple 55% margin target, passes only on tiny margins when tight.',
  decide({ order, capacityLeft, ordersLeft }) {
    const cost = order.size * DUEL_RULES.costPerUnit;
    const margin = order.ceiling - cost;
    if (capacityLeft < order.size || margin <= 0) return null;

    if (capacityLeft <= 6 && ordersLeft > 8 && margin < 4) return null;

    const target = capacityLeft < 10 ? 0.72 : 0.52;
    return clampBid(cost + margin * target, cost, order.ceiling);
  },
});

/** Taktik v2: smarter pacing + ceiling-aware shading + endgame flush. */
export const taktikV2Bot = defineBot({
  id: 'taktik-v2',
  name: 'Taktik v2',
  style: 'Adaptive v2',
  description: 'Upgraded Taktik: paces capacity by remaining orders, scores margin/unit, shades bids.',
  decide({ order, capacityLeft, ordersLeft, seat }) {
    const cost = order.size * DUEL_RULES.costPerUnit;
    const margin = order.ceiling - cost;
    if (capacityLeft < order.size || margin <= 0) return null;

    const marginPerUnit = margin / order.size;
    // Expected feasible unit demand left across remaining orders.
    const pressure = (ordersLeft * 1.6) / Math.max(1, capacityLeft);

    // Early/mid game: protect scarce capacity from low margin-per-unit orders.
    if (ordersLeft > 6) {
      if (capacityLeft <= 6 && marginPerUnit < 3.0) return null;
      if (capacityLeft <= 12 && marginPerUnit < 2.1) return null;
      if (capacityLeft <= 18 && marginPerUnit < 1.35) return null;
    }

    // Endgame flush: use remaining capacity aggressively on any decent margin.
    if (ordersLeft <= 5 || capacityLeft >= ordersLeft * 2.8) {
      const endgameShare = margin >= 8 ? 0.50 : 0.38;
      return clampBid(cost + Math.max(1, Math.round(margin * endgameShare)), cost, order.ceiling);
    }

    // Ceiling-aware shading: extract more margin when ceiling is rich or capacity is scarce.
    let share = 0.54;
    if (margin >= 12) share = 0.62;
    else if (margin >= 7) share = 0.58;
    else if (margin <= 3) share = 0.44;

    if (pressure > 2.2) share += 0.16;
    else if (pressure > 1.5) share += 0.08;
    else if (pressure < 0.9) share -= 0.06;

    let bid = cost + Math.max(1, Math.round(margin * Math.min(0.88, Math.max(0.32, share))));
    // Seat B nudges down by 1 to break exact ties against Seat A priority.
    if (seat === 'B' && bid - 1 > cost && margin >= 5) bid -= 1;

    return clampBid(bid, cost, order.ceiling);
  },
});

/** Taktik: balanced adaptive bot between Sprint aggression and Marge patience. */
export const taktikBot = defineBot({
  id: 'taktik',
  name: 'Taktik',
  style: 'Adaptive',
  description: 'Adapts bid shading to remaining capacity ratio and orders left.',
  decide({ order, capacityLeft, ordersLeft }) {
    const cost = order.size * DUEL_RULES.costPerUnit;
    const margin = order.ceiling - cost;
    if (capacityLeft < order.size || margin <= 0) return null;

    const unitValue = margin / order.size;
    if (capacityLeft < 10 && ordersLeft > 10 && unitValue < 1.6) return null;

    const capRatio = capacityLeft / DUEL_RULES.initialCapacity;
    const timeRatio = ordersLeft / DUEL_RULES.ordersPerPlaying;
    const slack = capRatio - timeRatio;
    const share = slack > 0.1 ? 0.38 : slack < -0.1 ? 0.62 : 0.48;

    return clampBid(cost + margin * share, cost, order.ceiling);
  },
});

/** Zufall-fix: deterministic seeded pseudo-random bidder (never Math.random). */
export const zufallFixBot = defineBot({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  style: 'Seeded RNG',
  description: 'Deterministic pseudo-random bids derived from duel seed + order index.',
  decide({ order, capacityLeft, seat, seed, orderIndex }) {
    const cost = order.size * DUEL_RULES.costPerUnit;
    const margin = order.ceiling - cost;
    if (capacityLeft < order.size || margin <= 0) return null;

    const passRoll = seededUnit(seed, orderIndex, seat, 1);
    if (passRoll < 0.08) return null;

    const bidRoll = seededUnit(seed, orderIndex, seat, 2);
    const minValid = cost + 1;
    const bid = minValid + Math.floor(bidRoll * (order.ceiling - minValid + 1));
    return clampBid(bid, cost, order.ceiling);
  },
});

export const BUILT_IN_BOTS = Object.freeze([
  sprintBot,
  margeBot,
  taktikBot,
  taktikV1Bot,
  taktikV2Bot,
  zufallFixBot,
]);

export function getBotById(id) {
  return BUILT_IN_BOTS.find((b) => b.id === id) ?? BUILT_IN_BOTS[0];
}
