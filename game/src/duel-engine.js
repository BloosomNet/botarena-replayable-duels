// BotArena sealed-bid duel engine (deterministic, zero external dependencies).
// All rules mirror the sponsor specification exactly.

export const DUEL_RULES = Object.freeze({
  ordersPerPlaying: 30, minSize: 1, maxSize: 5, minCeiling: 8, maxCeiling: 28,
  costPerUnit: 3, initialCapacity: 24, playings: 2,
});

export function normalizeSeed(seed) {
  const n = Number(seed);
  if (Number.isFinite(n)) return Math.trunc(n) >>> 0;
  let h = 2166136261;
  const s = String(seed ?? '0');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = normalizeSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic sequence of 30 delivery orders for a given seed. */
export function createOrderSequence(seed) {
  const rng = mulberry32(normalizeSeed(seed) ^ 0x9e3779b9);
  const { ordersPerPlaying, minSize, maxSize, minCeiling, maxCeiling, costPerUnit } = DUEL_RULES;
  const orders = [];
  for (let i = 0; i < ordersPerPlaying; i++) {
    const size = minSize + Math.floor(rng() * (maxSize - minSize + 1));
    const ceiling = minCeiling + Math.floor(rng() * (maxCeiling - minCeiling + 1));
    orders.push({ index: i, size, ceiling, cost: size * costPerUnit });
  }
  return orders;
}

function evaluateBid(rawBid, order, capacityLeft) {
  if (rawBid === null || rawBid === undefined) return { rawBid: null, bid: null, valid: false, reason: 'pass' };
  if (typeof rawBid !== 'number' || !Number.isFinite(rawBid) || !Number.isInteger(rawBid)) return { rawBid, bid: null, valid: false, reason: 'non-integer' };
  if (capacityLeft < order.size) return { rawBid, bid: rawBid, valid: false, reason: 'no-capacity' };
  if (rawBid <= order.cost) return { rawBid, bid: rawBid, valid: false, reason: 'at-or-below-cost' };
  if (rawBid > order.ceiling) return { rawBid, bid: rawBid, valid: false, reason: 'above-ceiling' };
  return { rawBid, bid: rawBid, valid: true, reason: 'valid' };
}

function safeCallBot(bot, state) {
  try { return bot.decide(state); } catch { return null; }
}

function runPlaying(seatABot, seatBBot, orders, seed, playingNumber) {
  const totalOrders = orders.length;
  let capA = DUEL_RULES.initialCapacity, capB = DUEL_RULES.initialCapacity, scoreA = 0, scoreB = 0;
  const entries = [];
  for (let i = 0; i < totalOrders; i++) {
    const order = orders[i], ordersLeft = totalOrders - i;
    const base = { order: { size: order.size, ceiling: order.ceiling }, ordersLeft, seed, orderIndex: i };
    const evalA = evaluateBid(safeCallBot(seatABot, { ...base, capacityLeft: capA, score: scoreA, seat: 'A' }), order, capA);
    const evalB = evaluateBid(safeCallBot(seatBBot, { ...base, capacityLeft: capB, score: scoreB, seat: 'B' }), order, capB);
    let winner = null, winnerBotId = null, outcome = 'nobody', payout = 0;
    if (evalA.valid && evalB.valid) {
      if (evalA.bid < evalB.bid) { winner = 'A'; outcome = 'lower-bid'; payout = evalA.bid - order.cost; }
      else if (evalB.bid < evalA.bid) { winner = 'B'; outcome = 'lower-bid'; payout = evalB.bid - order.cost; }
      else { winner = 'A'; outcome = 'tie-seat-a'; payout = evalA.bid - order.cost; } // Seat A priority
    } else if (evalA.valid) { winner = 'A'; outcome = 'only-valid'; payout = evalA.bid - order.cost; }
    else if (evalB.valid) { winner = 'B'; outcome = 'only-valid'; payout = evalB.bid - order.cost; }
    const capABefore = capA, capBBefore = capB;
    if (winner === 'A') { capA -= order.size; scoreA += payout; winnerBotId = seatABot.id; }
    else if (winner === 'B') { capB -= order.size; scoreB += payout; winnerBotId = seatBBot.id; }
    entries.push({
      playing: playingNumber, orderIndex: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
      seatA: { botId: seatABot.id, botName: seatABot.name, ...evalA, capacityBefore: capABefore, capacityAfter: capA, scoreAfter: scoreA, delta: winner === 'A' ? payout : 0 },
      seatB: { botId: seatBBot.id, botName: seatBBot.name, ...evalB, capacityBefore: capBBefore, capacityAfter: capB, scoreAfter: scoreB, delta: winner === 'B' ? payout : 0 },
      winner, winnerBotId, outcome, payout,
    });
  }
  return { playing: playingNumber, seatAId: seatABot.id, seatBId: seatBBot.id, seatAName: seatABot.name, seatBName: seatBBot.name, scoreA, scoreB, capacityLeftA: capA, capacityLeftB: capB, entries };
}

/** Format a single bid rejection/status code into plain English. */
export function describeBidReason(reason, size, cost, ceiling) {
  switch (reason) {
    case 'valid': return 'valid bid';
    case 'pass': return 'passed';
    case 'non-integer': return 'invalid (not an integer)';
    case 'no-capacity': return `invalid (no capacity for size ${size})`;
    case 'at-or-below-cost': return `invalid (≤ cost ${cost})`;
    case 'above-ceiling': return `invalid (> ceiling ${ceiling})`;
    default: return String(reason);
  }
}

/** Explain why an order entry ended the way it did. */
export function explainOrder(entry) {
  const { seatA, seatB, winner, outcome, payout, size, cost, ceiling } = entry;
  const sideDesc = (side) => {
    if (side.valid) return `${side.bid}`;
    if (side.reason === 'pass' && side.capacityBefore < size) {
      return `passed (cap ${side.capacityBefore} < size ${size})`;
    }
    return describeBidReason(side.reason, size, cost, ceiling);
  };
  const aDesc = sideDesc(seatA);
  const bDesc = sideDesc(seatB);

  if (winner === null) {
    return `No valid bid — order goes to nobody. Seat A: ${aDesc}. Seat B: ${bDesc}.`;
  }

  const wSide = winner === 'A' ? seatA : seatB;
  const lSide = winner === 'A' ? seatB : seatA;
  const lDesc = winner === 'A' ? bDesc : aDesc;

  if (outcome === 'lower-bid') {
    return `${wSide.botName} (Seat ${winner}) won with lower bid ${wSide.bid} vs ${lSide.bid} (+${payout} pts, −${size} cap).`;
  }
  if (outcome === 'tie-seat-a') {
    return `Tie at ${wSide.bid} — Seat A priority awards order to ${wSide.botName} (+${payout} pts, −${size} cap).`;
  }
  return `${wSide.botName} (Seat ${winner}) won as only valid bid ${wSide.bid}; ${lSide.botName} ${lDesc} (+${payout} pts, −${size} cap).`;
}

/** Deterministic FNV-1a 32-bit hex hash of the canonical duel log. */
export function hashDuelLog(log) {
  const payload = JSON.stringify({
    v: log.version ?? 1, s: log.seed, a: log.botA?.id, b: log.botB?.id, o: log.orders,
    p: log.playings.map((p) => [p.playing, p.seatAId, p.seatBId, p.scoreA, p.scoreB, p.entries.map((e) => [e.orderIndex, e.seatA.rawBid, e.seatA.reason, e.seatB.rawBid, e.seatB.reason, e.winner, e.outcome, e.payout])]),
    t: log.totals, w: log.winner,
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part = ((h1 ^ (h2 >>> 13)) >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return part;
}

/** Run a full 2-playing sealed-bid duel with swapped seats. */
export function runDuel(botA, botB, seed) {
  const normSeed = normalizeSeed(seed);
  const orders = createOrderSequence(normSeed);
  const p1 = runPlaying(botA, botB, orders, normSeed, 1);
  const p2 = runPlaying(botB, botA, orders, normSeed, 2);

  // p1: A=botA, B=botB. p2: A=botB, B=botA.
  const totalA = p1.scoreA + p2.scoreB;
  const totalB = p1.scoreB + p2.scoreA;
  const winsA =
    p1.entries.filter((e) => e.winner === 'A').length +
    p2.entries.filter((e) => e.winner === 'B').length;
  const winsB =
    p1.entries.filter((e) => e.winner === 'B').length +
    p2.entries.filter((e) => e.winner === 'A').length;
  const nobodyCount =
    p1.entries.filter((e) => e.winner === null).length +
    p2.entries.filter((e) => e.winner === null).length;

  let winner = 'draw';
  if (totalA > totalB) winner = botA.id;
  else if (totalB > totalA) winner = botB.id;

  const log = {
    version: 1,
    rules: DUEL_RULES,
    seed: normSeed,
    botA: { id: botA.id, name: botA.name, style: botA.style ?? '' },
    botB: { id: botB.id, name: botB.name, style: botB.style ?? '' },
    orders,
    playings: [p1, p2],
    totals: {
      botA: totalA,
      botB: totalB,
      winsA,
      winsB,
      nobodyCount,
      p1BotA: p1.scoreA,
      p1BotB: p1.scoreB,
      p2BotA: p2.scoreB,
      p2BotB: p2.scoreA,
    },
    winner,
    hash: '',
  };
  log.hash = hashDuelLog(log);
  return log;
}
