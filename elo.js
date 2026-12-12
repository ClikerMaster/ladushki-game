// Эло: Ea = 1 / (1 + 10^((Rb - Ra)/400)), Ra' = Ra + K * (S - Ea)
// S: 1 — победа, 0.5 — ничья, 0 — поражение.
function newElo(player, opponentElo, score) {
  const k = (player.matches || 0) < 20 ? 32 : 16; // новичкам рейтинг меняем быстрее
  const expected = 1 / (1 + Math.pow(10, (opponentElo - player.elo) / 400));
  return Math.round(player.elo + k * (score - expected));
}

module.exports = { newElo };
