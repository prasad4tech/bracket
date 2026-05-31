import type { PhasePoints, PointsConfig } from './types.js';

// Default group-stage point values (Req 1.3, 8.2)
const DEFAULT_GROUP_PHASE_POINTS: PhasePoints = {
  correctResult: 5,
  correctGoalDiff: 5,
  correctScoreLine: 10,
};

// Default points configuration. Knockout phases start with the same values
// as the group stage; admin can bump them in the UI.
export const DEFAULT_POINTS_CONFIG: PointsConfig = {
  ...DEFAULT_GROUP_PHASE_POINTS,
  knockoutPoints: {
    'Round of 32': { ...DEFAULT_GROUP_PHASE_POINTS },
    'Round of 16': { ...DEFAULT_GROUP_PHASE_POINTS },
    'Quarter-finals': { ...DEFAULT_GROUP_PHASE_POINTS },
    'Semi-finals': { ...DEFAULT_GROUP_PHASE_POINTS },
    'Third Place': { ...DEFAULT_GROUP_PHASE_POINTS },
    Final: { ...DEFAULT_GROUP_PHASE_POINTS },
  },
  correctPenaltyWinner: 3,
  correctPenaltyGoalDiff: 3,
  correctPenaltyScoreLine: 5,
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
