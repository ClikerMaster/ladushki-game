// Эло: Ea = 1 / (1 + 10^((Rb - Ra)/400)), Ra' = Ra + K * (S - Ea)
function newElo(player, opponentElo, score) {
  const k = (player.matches || 0) < 20 ? 32 : 16;
  const expected = 1 / (1 + Math.pow(10, (opponentElo - player.elo) / 400));
  return Math.round(player.elo + k * (score - expected));
}

// Чем длиннее матч, тем больше получает победитель и меньше теряет проигравший:
// +10% за каждый сыгранный раунд, максимум в 3 раза
function matchElo(player, opponentElo, score, rounds) {
  const bonus = 1 + Math.min(20, rounds) * 0.1;
  const delta = newElo(player, opponentElo, score) - player.elo;
  if (score === 1) return player.elo + Math.max(1, Math.round(delta * bonus));
  if (score === 0) return Math.max(0, player.elo + Math.min(-1, Math.round(delta / bonus)));
  return player.elo + Math.max(0, delta); // ничья не понижает
}

module.exports = { newElo, matchElo };
