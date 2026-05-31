import type { LeaderboardEntry } from '../../../shared/src/types.js';

/**
 * Sort leaderboard entries by totalPoints descending, with tiebreaker
 * by correctScoreLines descending. Assign 1-based rank numbers.
 * Entries with identical totalPoints AND correctScoreLines receive the same rank.
 *
 * Validates: Requirements 9.1, 9.2
 */
export function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  if (entries.length === 0) {
    return [];
  }

  // Sort: primary by totalPoints desc, secondary by correctScoreLines desc
  const sorted = [...entries].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) {
      return b.totalPoints - a.totalPoints;
    }
    return b.correctScoreLines - a.correctScoreLines;
  });

  // Assign ranks — tied entries (same points AND same correctScoreLines) share a rank
  sorted[0].rank = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.totalPoints === prev.totalPoints && curr.correctScoreLines === prev.correctScoreLines) {
      curr.rank = prev.rank;
    } else {
      curr.rank = i + 1;
    }
  }

  return sorted;
}
