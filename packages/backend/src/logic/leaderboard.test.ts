import { sortLeaderboard } from './leaderboard.js';
import type { LeaderboardEntry } from '../../../shared/src/types.js';

function makeEntry(overrides: Partial<LeaderboardEntry> & { email: string }): LeaderboardEntry {
  return {
    name: overrides.email,
    totalPoints: 0,
    correctResults: 0,
    correctGoalDiffs: 0,
    correctScoreLines: 0,
    correctPenaltyWinners: 0,
    correctPenaltyGoalDiffs: 0,
    correctPenaltyScoreLines: 0,
    rank: 0,
    ...overrides,
  };
}

describe('sortLeaderboard', () => {
  it('returns empty array for empty input', () => {
    expect(sortLeaderboard([])).toEqual([]);
  });

  it('assigns rank 1 to a single entry', () => {
    const entries = [makeEntry({ email: 'a@test.com', totalPoints: 10 })];
    const result = sortLeaderboard(entries);
    expect(result).toHaveLength(1);
    expect(result[0].rank).toBe(1);
  });

  it('sorts by totalPoints descending', () => {
    const entries = [
      makeEntry({ email: 'low@test.com', totalPoints: 5 }),
      makeEntry({ email: 'high@test.com', totalPoints: 20 }),
      makeEntry({ email: 'mid@test.com', totalPoints: 10 }),
    ];
    const result = sortLeaderboard(entries);
    expect(result.map(e => e.email)).toEqual(['high@test.com', 'mid@test.com', 'low@test.com']);
    expect(result.map(e => e.rank)).toEqual([1, 2, 3]);
  });

  it('uses correctScoreLines as tiebreaker when totalPoints are equal', () => {
    const entries = [
      makeEntry({ email: 'fewer@test.com', totalPoints: 15, correctScoreLines: 1 }),
      makeEntry({ email: 'more@test.com', totalPoints: 15, correctScoreLines: 3 }),
    ];
    const result = sortLeaderboard(entries);
    expect(result[0].email).toBe('more@test.com');
    expect(result[0].rank).toBe(1);
    expect(result[1].email).toBe('fewer@test.com');
    expect(result[1].rank).toBe(2);
  });

  it('assigns same rank to entries with equal totalPoints and correctScoreLines', () => {
    const entries = [
      makeEntry({ email: 'a@test.com', totalPoints: 10, correctScoreLines: 2 }),
      makeEntry({ email: 'b@test.com', totalPoints: 10, correctScoreLines: 2 }),
    ];
    const result = sortLeaderboard(entries);
    expect(result[0].rank).toBe(1);
    expect(result[1].rank).toBe(1);
  });

  it('skips rank numbers after a tie', () => {
    const entries = [
      makeEntry({ email: 'a@test.com', totalPoints: 20, correctScoreLines: 3 }),
      makeEntry({ email: 'b@test.com', totalPoints: 20, correctScoreLines: 3 }),
      makeEntry({ email: 'c@test.com', totalPoints: 10, correctScoreLines: 1 }),
    ];
    const result = sortLeaderboard(entries);
    expect(result.map(e => e.rank)).toEqual([1, 1, 3]);
  });

  it('handles multiple tie groups correctly', () => {
    const entries = [
      makeEntry({ email: 'a@test.com', totalPoints: 30, correctScoreLines: 5 }),
      makeEntry({ email: 'b@test.com', totalPoints: 30, correctScoreLines: 5 }),
      makeEntry({ email: 'c@test.com', totalPoints: 20, correctScoreLines: 2 }),
      makeEntry({ email: 'd@test.com', totalPoints: 20, correctScoreLines: 2 }),
      makeEntry({ email: 'e@test.com', totalPoints: 10, correctScoreLines: 0 }),
    ];
    const result = sortLeaderboard(entries);
    expect(result.map(e => e.rank)).toEqual([1, 1, 3, 3, 5]);
  });

  it('does not mutate the original array', () => {
    const entries = [
      makeEntry({ email: 'b@test.com', totalPoints: 5 }),
      makeEntry({ email: 'a@test.com', totalPoints: 15 }),
    ];
    const original = [...entries];
    sortLeaderboard(entries);
    expect(entries.map(e => e.email)).toEqual(original.map(e => e.email));
  });

  it('handles all entries with zero points', () => {
    const entries = [
      makeEntry({ email: 'a@test.com', totalPoints: 0, correctScoreLines: 0 }),
      makeEntry({ email: 'b@test.com', totalPoints: 0, correctScoreLines: 0 }),
    ];
    const result = sortLeaderboard(entries);
    expect(result[0].rank).toBe(1);
    expect(result[1].rank).toBe(1);
  });
});
