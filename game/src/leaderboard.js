// Round-robin tournament runner for BotArena.

import { runDuel } from './duel-engine.js';

/**
 * Run every distinct bot pair in BOTH seat orders across the provided seeds.
 * League points: 3 for win, 1 for draw, 0 for loss.
 */
export function runRoundRobin(bots, seeds) {
  const stats = new Map();
  for (const bot of bots) {
    stats.set(bot.id, {
      id: bot.id,
      name: bot.name,
      style: bot.style ?? '',
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      leaguePoints: 0,
      totalScore: 0,
      totalAgainst: 0,
      avgScore: 0,
      avgDiff: 0,
    });
  }

  let duelCount = 0;

  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      const botA = bots[i];
      const botB = bots[j];
      const rowA = stats.get(botA.id);
      const rowB = stats.get(botB.id);

      for (const seed of seeds) {
        const log = runDuel(botA, botB, seed);
        duelCount++;

        rowA.played++;
        rowB.played++;
        rowA.totalScore += log.totals.botA;
        rowA.totalAgainst += log.totals.botB;
        rowB.totalScore += log.totals.botB;
        rowB.totalAgainst += log.totals.botA;

        if (log.winner === botA.id) {
          rowA.wins++;
          rowA.leaguePoints += 3;
          rowB.losses++;
        } else if (log.winner === botB.id) {
          rowB.wins++;
          rowB.leaguePoints += 3;
          rowA.losses++;
        } else {
          rowA.draws++;
          rowB.draws++;
          rowA.leaguePoints += 1;
          rowB.leaguePoints += 1;
        }
      }
    }
  }

  const rows = [...stats.values()].map((row) => ({
    ...row,
    avgScore: row.played > 0 ? row.totalScore / row.played : 0,
    avgDiff: row.played > 0 ? (row.totalScore - row.totalAgainst) / row.played : 0,
  }));

  rows.sort((a, b) => {
    if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name);
  });

  return {
    rows,
    seeds: [...seeds],
    duelCount,
    botCount: bots.length,
    leaderId: rows[0]?.id ?? null,
  };
}
