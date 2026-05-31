import type { PointsConfig } from './types.js';

export const DEFAULT_POINTS_CONFIG: PointsConfig = {
  correctResult: 50,
  correctGoalDiff: 25,
  correctScoreLine: 25,
  knockoutPoints: {
    'Round of 32': { correctResult: 50, correctGoalDiff: 25, correctScoreLine: 25 },
    'Round of 16': { correctResult: 100, correctGoalDiff: 50, correctScoreLine: 50 },
    'Quarter-finals': { correctResult: 200, correctGoalDiff: 100, correctScoreLine: 100 },
    'Semi-finals': { correctResult: 400, correctGoalDiff: 200, correctScoreLine: 200 },
    'Third Place': { correctResult: 400, correctGoalDiff: 200, correctScoreLine: 200 },
    Final: { correctResult: 800, correctGoalDiff: 400, correctScoreLine: 400 },
  },
  correctPenaltyWinner: 50,
  correctPenaltyGoalDiff: 25,
  correctPenaltyScoreLine: 25,
};

// User roles (Req 13.1)
export const UserRole = {
  SUPER_ADMIN: 'super_admin',
  BRACKET_ADMIN: 'bracket_admin',
  PARTICIPANT: 'participant',
} as const;

export type UserRoleType = (typeof UserRole)[keyof typeof UserRole];

// Match outcome (Req 5.2)
export const MatchOutcome = {
  TEAM1_WIN: 'team1_win',
  TEAM2_WIN: 'team2_win',
  DRAW: 'draw',
} as const;

export type MatchOutcomeType = (typeof MatchOutcome)[keyof typeof MatchOutcome];

// Member status values
export const MEMBER_STATUS = {
  UNPAID: 'unpaid',
  PAID: 'paid',
} as const;

export type MemberStatusType = (typeof MEMBER_STATUS)[keyof typeof MEMBER_STATUS];
