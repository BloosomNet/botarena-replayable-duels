// Export and validated import for BotArena duel logs (JSON).

import { DUEL_RULES, hashDuelLog } from './duel-engine.js';

/** Serialize a duel log to formatted, deterministic JSON. */
export function exportDuelLogJson(log) {
  if (!log || typeof log !== 'object') {
    throw new Error('Cannot export empty duel log');
  }
  return JSON.stringify(log, null, 2);
}

/** Validate and parse an imported duel log JSON string. */
export function importDuelLogJson(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Paste or choose a JSON duel log first.');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Duel log must be a JSON object.');
  }
  if (!Number.isInteger(parsed.seed) || parsed.seed < 0) {
    throw new Error('Missing or invalid numeric "seed".');
  }
  if (!parsed.botA?.id || !parsed.botA?.name || !parsed.botB?.id || !parsed.botB?.name) {
    throw new Error('Missing botA/botB metadata (id and name).');
  }
  if (!Array.isArray(parsed.orders) || parsed.orders.length !== DUEL_RULES.ordersPerPlaying) {
    throw new Error(`Expected exactly ${DUEL_RULES.ordersPerPlaying} orders.`);
  }
  for (let i = 0; i < parsed.orders.length; i++) {
    const o = parsed.orders[i];
    if (
      !o ||
      !Number.isInteger(o.size) ||
      o.size < DUEL_RULES.minSize ||
      o.size > DUEL_RULES.maxSize ||
      !Number.isInteger(o.ceiling) ||
      o.ceiling < DUEL_RULES.minCeiling ||
      o.ceiling > DUEL_RULES.maxCeiling
    ) {
      throw new Error(`Order ${i + 1} has invalid size or ceiling.`);
    }
  }
  if (!Array.isArray(parsed.playings) || parsed.playings.length !== 2) {
    throw new Error('Expected exactly 2 playings (seats swapped).');
  }
  for (let p = 0; p < 2; p++) {
    const pl = parsed.playings[p];
    if (!pl || !Array.isArray(pl.entries) || pl.entries.length !== DUEL_RULES.ordersPerPlaying) {
      throw new Error(`Playing ${p + 1} must have ${DUEL_RULES.ordersPerPlaying} order entries.`);
    }
  }
  if (!parsed.totals || typeof parsed.totals.botA !== 'number' || typeof parsed.totals.botB !== 'number') {
    throw new Error('Missing totals.botA / totals.botB.');
  }

  const computedHash = hashDuelLog(parsed);
  if (parsed.hash && parsed.hash !== computedHash) {
    throw new Error(`Hash mismatch: file has ${parsed.hash}, computed ${computedHash}.`);
  }

  return {
    ...parsed,
    hash: computedHash,
  };
}
