// Version comparison runner: compare botX vs botY on identical opponents & seeds.

import { runDuel } from './duel-engine.js';

function outcomeFromBotPerspective(entry, botSeat) {
  if (entry.winner === null) return 'nobody';
  return entry.winner === botSeat ? 'self' : 'opponent';
}

/**
 * Compare two bot versions against the same opponent list and seed list.
 * Returns per-opponent diffs, aggregate totals, and orders where result changed.
 */
export function compareBotVersions(botX, botY, opponents, seeds) {
  const byOpponent = [];
  const changedOrders = [];

  let totalScoreX = 0;
  let totalScoreY = 0;
  let totalWinsX = 0;
  let totalWinsY = 0;
  let totalDuels = 0;
  let totalChanged = 0;

  for (const opp of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppScoreVsX = 0;
    let oppScoreVsY = 0;
    let winsX = 0;
    let winsY = 0;
    let changedCount = 0;

    for (const seed of seeds) {
      const logX = runDuel(botX, opp, seed);
      const logY = runDuel(botY, opp, seed);
      totalDuels++;

      scoreX += logX.totals.botA;
      scoreY += logY.totals.botA;
      oppScoreVsX += logX.totals.botB;
      oppScoreVsY += logY.totals.botB;
      if (logX.winner === botX.id) winsX++;
      if (logY.winner === botY.id) winsY++;

      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const botSeat = pIdx === 0 ? 'A' : 'B';
        const entriesX = logX.playings[pIdx].entries;
        const entriesY = logY.playings[pIdx].entries;

        for (let oIdx = 0; oIdx < entriesX.length; oIdx++) {
          const ex = entriesX[oIdx];
          const ey = entriesY[oIdx];
          const resX = outcomeFromBotPerspective(ex, botSeat);
          const resY = outcomeFromBotPerspective(ey, botSeat);
          const sideX = botSeat === 'A' ? ex.seatA : ex.seatB;
          const sideY = botSeat === 'A' ? ey.seatA : ey.seatB;

          if (resX !== resY) {
            changedCount++; totalChanged++;
            changedOrders.push({
              opponentId: opp.id, opponentName: opp.name, seed, playing: pIdx + 1, orderIndex: oIdx,
              size: ex.size, ceiling: ex.ceiling, cost: ex.cost,
              bidX: sideX.valid ? sideX.bid : null, bidY: sideY.valid ? sideY.bid : null,
              reasonX: sideX.reason, reasonY: sideY.reason, resultX: resX, resultY: resY,
              deltaX: sideX.delta, deltaY: sideY.delta, scoreDelta: sideY.delta - sideX.delta,
            });
          }
        }
      }
    }

    totalScoreX += scoreX;
    totalScoreY += scoreY;
    totalWinsX += winsX;
    totalWinsY += winsY;

    byOpponent.push({
      opponentId: opp.id,
      opponentName: opp.name,
      opponentStyle: opp.style ?? '',
      seeds: seeds.length,
      scoreX,
      scoreY,
      diff: scoreY - scoreX,
      avgDiff: seeds.length > 0 ? (scoreY - scoreX) / seeds.length : 0,
      oppScoreVsX,
      oppScoreVsY,
      winsX,
      winsY,
      changedCount,
    });
  }

  return {
    botX: { id: botX.id, name: botX.name, style: botX.style ?? '' },
    botY: { id: botY.id, name: botY.name, style: botY.style ?? '' },
    opponents: opponents.map((o) => ({ id: o.id, name: o.name })),
    seeds: [...seeds],
    byOpponent,
    totals: {
      scoreX: totalScoreX,
      scoreY: totalScoreY,
      diff: totalScoreY - totalScoreX,
      winsX: totalWinsX,
      winsY: totalWinsY,
      duels: totalDuels,
      changedOrders: totalChanged,
    },
    // Sort highest impact swings first so the most informative changes appear immediately.
    changedOrders: changedOrders.sort(
      (a, b) => Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta) || a.seed - b.seed || a.orderIndex - b.orderIndex,
    ),
  };
}
