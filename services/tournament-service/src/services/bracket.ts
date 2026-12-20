export interface BracketMatch {
  round: number;
  position: number;
  teamAId: string | null;
  teamBId: string | null;
  winnerTeamId: string | null;
  isBye: boolean;
}

/** Standard seeding order for a power-of-two bracket: [1,8,4,5,2,7,3,6] for 8, so seeds 1 and 2 only meet in the final. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/**
 * Builds the whole single-elimination tree. `teamIds` must already be sorted by seed (best first).
 * Teams without an opponent in round 1 get a bye and are advanced immediately.
 */
export function generateBracket(teamIds: string[]): BracketMatch[] {
  if (teamIds.length < 2) throw new Error("At least 2 teams are required");

  let size = 2;
  while (size < teamIds.length) size *= 2;
  const rounds = Math.log2(size);

  const matches: BracketMatch[] = [];
  const order = seedOrder(size);
  for (let p = 0; p < size / 2; p++) {
    const a = teamIds[order[2 * p] - 1] ?? null;
    const b = teamIds[order[2 * p + 1] - 1] ?? null;
    matches.push({ round: 1, position: p, teamAId: a, teamBId: b, winnerTeamId: null, isBye: !a || !b });
  }
  for (let r = 2; r <= rounds; r++) {
    for (let p = 0; p < size / 2 ** r; p++) {
      matches.push({ round: r, position: p, teamAId: null, teamBId: null, winnerTeamId: null, isBye: false });
    }
  }

  for (const m of matches.filter((x) => x.isBye)) advance(matches, m, m.teamAId ?? m.teamBId);
  return matches;
}

/** Sets the winner of `match` and puts them into the next round's slot. Returns the next match, if any. */
export function advance(matches: BracketMatch[], match: BracketMatch, winnerId: string | null): BracketMatch | null {
  match.winnerTeamId = winnerId;
  const next = matches.find((m) => m.round === match.round + 1 && m.position === Math.floor(match.position / 2));
  if (!next) return null;
  if (match.position % 2 === 0) next.teamAId = winnerId;
  else next.teamBId = winnerId;
  return next;
}

export function totalRounds(maxOrCount: number): number {
  let size = 2;
  while (size < maxOrCount) size *= 2;
  return Math.log2(size);
}
