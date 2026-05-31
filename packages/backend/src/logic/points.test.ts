import { calculateMatchPoints, type PointsBreakdown } from './points.js';
import type { PointsConfig } from '../../../shared/src/types.js';
import { DEFAULT_POINTS_CONFIG } from '../../../shared/src/constants.js';

const defaultConfig: PointsConfig = { ...DEFAULT_POINTS_CONFIG };

// matchId 1 → Group Stage. Used for the regulation-only tests.
const GROUP = 1;
// matchId 100 → Quarter-finals (knockout). Used for knockout / penalty / per-phase tests.
const QF = 100;

const ZERO_BREAKDOWN: PointsBreakdown = {
  correctResult: 0,
  correctGoalDiff: 0,
  correctScoreLine: 0,
  correctPenaltyWinner: 0,
  correctPenaltyGoalDiff: 0,
  correctPenaltyScoreLine: 0,
  total: 0,
};

// Helper: for rule-3 tests, predicted and actual have the same two teams.
const TEAMS = { team1: 'Brazil', team2: 'Argentina' };

describe('calculateMatchPoints — group stage', () => {
  it('awards 0 points when predicted outcome is wrong', () => {
    const result = calculateMatchPoints(
      { matchId: GROUP, team1Score: 2, team2Score: 1 },
      { team1Score: 0, team2Score: 1 },
      defaultConfig,
    );
    expect(result).toEqual<PointsBreakdown>(ZERO_BREAKDOWN);
  });

  it('awards 0 when predicting draw but actual is a win', () => {
    const result = calculateMatchPoints(
      { matchId: GROUP, team1Score: 1, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      defaultConfig,
    );
    expect(result.total).toBe(0);
  });

  it('awards only correct result points when outcome matches but goal diff differs', () => {
    const result = calculateMatchPoints(
      { matchId: GROUP, team1Score: 3, team2Score: 0 },
      { team1Score: 1, team2Score: 0 },
      defaultConfig,
    );
    expect(result).toEqual<PointsBreakdown>({
      ...ZERO_BREAKDOWN,
      correctResult: 5,
      total: 5,
    });
  });

  it('awards result + goal diff points when goal difference matches but scores differ', () => {
    const result = calculateMatchPoints(
      { matchId: GROUP, team1Score: 3, team2Score: 1 },
      { team1Score: 2, team2Score: 0 },
      defaultConfig,
    );
    expect(result).toEqual<PointsBreakdown>({
      ...ZERO_BREAKDOWN,
      correctResult: 5,
      correctGoalDiff: 5,
      total: 10,
    });
  });

  it('awards all three categories for exact score match', () => {
    const result = calculateMatchPoints(
      { matchId: GROUP, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      defaultConfig,
    );
    expect(result).toEqual<PointsBreakdown>({
      ...ZERO_BREAKDOWN,
      correctResult: 5,
      correctGoalDiff: 5,
      correctScoreLine: 10,
      total: 20,
    });
  });
});

describe('calculateMatchPoints — per-phase points', () => {
  it('uses Quarter-finals overrides for a knockout match (rule 3 path)', () => {
    const config: PointsConfig = {
      ...defaultConfig,
      knockoutPoints: {
        ...defaultConfig.knockoutPoints,
        'Quarter-finals': {
          correctResult: 10,
          correctGoalDiff: 8,
          correctScoreLine: 20,
        },
      },
    };
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      config,
      TEAMS,
      TEAMS,
    );
    expect(result).toEqual<PointsBreakdown>({
      ...ZERO_BREAKDOWN,
      correctResult: 10,
      correctGoalDiff: 8,
      correctScoreLine: 20,
      total: 38,
    });
  });

  it('still uses group-stage values for a group-stage match even when knockoutPoints differ', () => {
    const config: PointsConfig = {
      ...defaultConfig,
      knockoutPoints: {
        ...defaultConfig.knockoutPoints,
        'Quarter-finals': {
          correctResult: 100,
          correctGoalDiff: 100,
          correctScoreLine: 100,
        },
      },
    };
    const result = calculateMatchPoints(
      { matchId: GROUP, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      config,
    );
    expect(result.correctResult).toBe(defaultConfig.correctResult);
    expect(result.correctGoalDiff).toBe(defaultConfig.correctGoalDiff);
    expect(result.correctScoreLine).toBe(defaultConfig.correctScoreLine);
  });
});

describe('calculateMatchPoints — knockout rule 1 (neither predicted team plays)', () => {
  it('awards 0 points', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'France', team2: 'Spain' },
    );
    expect(result).toEqual<PointsBreakdown>(ZERO_BREAKDOWN);
  });

  it('awards 0 points even on exact score match if teams are different', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 3, team2Score: 0 },
      { team1Score: 3, team2Score: 0 },
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'France', team2: 'Spain' },
    );
    expect(result.total).toBe(0);
  });
});

describe('calculateMatchPoints — knockout rule 2 (one predicted team plays)', () => {
  it('awards correctResult only when predicted winner is in the match and actually wins', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 }, // predicted Brazil to win
      { team1Score: 2, team2Score: 1 }, // actual Brazil 2 - Spain 1, Brazil wins
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'Brazil', team2: 'Spain' },
    );
    expect(result).toEqual<PointsBreakdown>({
      ...ZERO_BREAKDOWN,
      correctResult: defaultConfig.correctResult,
      total: defaultConfig.correctResult,
    });
  });

  it('awards 0 when the predicted winner is in the actual match but loses there', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 }, // predicted Brazil to win
      { team1Score: 1, team2Score: 2 }, // actual Brazil 1 - Spain 2, Brazil loses
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'Brazil', team2: 'Spain' },
    );
    expect(result.total).toBe(0);
  });

  it('awards 0 when only the predicted loser is the team that shows up', () => {
    // User predicted Brazil 2 - 1 Argentina (Brazil wins). Actual is
    // Spain 2 - Argentina 1 (Argentina, the predicted loser, is in the
    // match but lost — Rule 2 only counts if the predicted winner is here)
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'Spain', team2: 'Argentina' },
    );
    expect(result.total).toBe(0);
  });

  it('does not award goal-diff or score-line under rule 2 even on exact match', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'Brazil', team2: 'Spain' },
    );
    expect(result.correctGoalDiff).toBe(0);
    expect(result.correctScoreLine).toBe(0);
  });

  it('does not award penalty bonus under rule 2', () => {
    const cfg: PointsConfig = {
      ...defaultConfig,
      correctPenaltyWinner: 3,
      correctPenaltyGoalDiff: 3,
      correctPenaltyScoreLine: 5,
    };
    const result = calculateMatchPoints(
      {
        matchId: QF,
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 5,
        team2PenaltyScore: 4,
      },
      {
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 5,
        team2PenaltyScore: 4,
      },
      cfg,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'Brazil', team2: 'Spain' },
    );
    expect(result.correctPenaltyWinner).toBe(0);
    expect(result.correctPenaltyGoalDiff).toBe(0);
    expect(result.correctPenaltyScoreLine).toBe(0);
  });
});

describe('calculateMatchPoints — knockout rule 3 (both predicted teams play)', () => {
  it('awards all three categories for exact score match', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      { team1Score: 2, team2Score: 1 },
      defaultConfig,
      TEAMS,
      TEAMS,
    );
    expect(result).toEqual<PointsBreakdown>({
      ...ZERO_BREAKDOWN,
      correctResult: defaultConfig.correctResult,
      correctGoalDiff: defaultConfig.correctGoalDiff,
      correctScoreLine: defaultConfig.correctScoreLine,
      total: defaultConfig.correctResult + defaultConfig.correctGoalDiff + defaultConfig.correctScoreLine,
    });
  });

  it('credits the user when teams are swapped between predicted and actual', () => {
    // User predicted Brazil(team1) 2 - 1 Argentina(team2) → Brazil wins.
    // Actual is Argentina(team1) 1 - 2 Brazil(team2) → Brazil also wins 2-1.
    // By team name the user got it exactly right — full points.
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      { team1Score: 1, team2Score: 2 },
      defaultConfig,
      { team1: 'Brazil', team2: 'Argentina' },
      { team1: 'Argentina', team2: 'Brazil' },
    );
    expect(result.correctResult).toBe(defaultConfig.correctResult);
    expect(result.correctGoalDiff).toBe(defaultConfig.correctGoalDiff);
    expect(result.correctScoreLine).toBe(defaultConfig.correctScoreLine);
  });

  it('awards 0 when predicted winner differs from actual winner', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 }, // Brazil wins
      { team1Score: 1, team2Score: 2 }, // Argentina wins
      defaultConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.total).toBe(0);
  });
});

describe('calculateMatchPoints — penalty bonus (rule 3)', () => {
  const baseConfig: PointsConfig = {
    ...defaultConfig,
    correctPenaltyWinner: 3,
    correctPenaltyGoalDiff: 3,
    correctPenaltyScoreLine: 5,
  };

  it('awards no penalty bonus when actual match did not go to penalties', () => {
    const result = calculateMatchPoints(
      {
        matchId: QF,
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 4,
        team2PenaltyScore: 2,
      },
      { team1Score: 2, team2Score: 1 },
      baseConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.correctPenaltyWinner).toBe(0);
    expect(result.correctPenaltyGoalDiff).toBe(0);
    expect(result.correctPenaltyScoreLine).toBe(0);
  });

  it('awards no penalty bonus when user did not predict a draw', () => {
    const result = calculateMatchPoints(
      { matchId: QF, team1Score: 2, team2Score: 1 },
      {
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 5,
        team2PenaltyScore: 4,
      },
      baseConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.correctPenaltyWinner).toBe(0);
    expect(result.correctResult).toBe(0);
  });

  it('awards penalty-winner bonus when user predicted right winner with wrong diff', () => {
    const result = calculateMatchPoints(
      {
        matchId: QF,
        team1Score: 0,
        team2Score: 0,
        team1PenaltyScore: 3,
        team2PenaltyScore: 1,
      },
      {
        team1Score: 0,
        team2Score: 0,
        team1PenaltyScore: 5,
        team2PenaltyScore: 4,
      },
      baseConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.correctResult).toBe(defaultConfig.correctResult);
    expect(result.correctPenaltyWinner).toBe(3);
    expect(result.correctPenaltyGoalDiff).toBe(0);
    expect(result.correctPenaltyScoreLine).toBe(0);
  });

  it('awards penalty winner + diff when diff matches but exact score differs', () => {
    const result = calculateMatchPoints(
      {
        matchId: QF,
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 4,
        team2PenaltyScore: 2,
      },
      {
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 5,
        team2PenaltyScore: 3,
      },
      baseConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.correctPenaltyWinner).toBe(3);
    expect(result.correctPenaltyGoalDiff).toBe(3);
    expect(result.correctPenaltyScoreLine).toBe(0);
  });

  it('awards full penalty bonus on exact penalty score match', () => {
    const result = calculateMatchPoints(
      {
        matchId: QF,
        team1Score: 2,
        team2Score: 2,
        team1PenaltyScore: 5,
        team2PenaltyScore: 4,
      },
      {
        team1Score: 2,
        team2Score: 2,
        team1PenaltyScore: 5,
        team2PenaltyScore: 4,
      },
      baseConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.correctPenaltyWinner).toBe(3);
    expect(result.correctPenaltyGoalDiff).toBe(3);
    expect(result.correctPenaltyScoreLine).toBe(5);
  });

  it('awards no penalty bonus when user predicted wrong penalty winner', () => {
    const result = calculateMatchPoints(
      {
        matchId: QF,
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 5,
        team2PenaltyScore: 3,
      },
      {
        team1Score: 1,
        team2Score: 1,
        team1PenaltyScore: 3,
        team2PenaltyScore: 5,
      },
      baseConfig,
      TEAMS,
      TEAMS,
    );
    expect(result.correctPenaltyWinner).toBe(0);
    expect(result.correctPenaltyGoalDiff).toBe(0);
    expect(result.correctPenaltyScoreLine).toBe(0);
  });
});
