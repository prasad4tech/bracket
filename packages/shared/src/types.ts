// Entity interfaces matching DynamoDB single-table design

import type { TournamentPhase } from './tournament.js';

export interface PhasePoints {
  correctResult: number;
  correctGoalDiff: number;
  correctScoreLine: number;
}

export type KnockoutPhase = Exclude<TournamentPhase, 'Group Stage'>;

export interface PointsConfig extends PhasePoints {
  // Top-level fields (correctResult/correctGoalDiff/correctScoreLine) are the
  // Group Stage values. Each knockout phase has its own override below.
  knockoutPoints: Record<KnockoutPhase, PhasePoints>;
  // Bonus points awarded when an actual knockout match goes to a penalty
  // shootout AND the user predicted a regulation draw. Same values apply
  // regardless of which knockout phase the match is in.
  correctPenaltyWinner: number;
  correctPenaltyGoalDiff: number;
  correctPenaltyScoreLine: number;
}

export interface User {
  email: string;
  name: string;
  picture: string;
  role: 'super_admin' | 'bracket_admin' | 'participant';
  createdAt: string;
}

export interface Bracket {
  bracketId: string;
  name: string;
  adminEmail: string;
  locked: boolean;
  lockedAt: string | null;
  groupStageLocked: boolean;
  groupStageLockedAt: string | null;
  pointsConfig: PointsConfig;
  createdAt: string;
}

export type MemberStatus = 'unpaid' | 'paid';

export interface BracketMember {
  email: string;
  name: string;
  role: 'bracket_admin' | 'participant';
  status: MemberStatus;
  joinedAt: string;
  bracketId: string;
}

export interface Prediction {
  matchId: number;
  team1Score: number;
  team2Score: number;
  predictedOutcome: 'team1_win' | 'team2_win' | 'draw';
  // Penalty shootout prediction — only meaningful for knockout matches the
  // user predicted as a draw. May be omitted otherwise.
  team1PenaltyScore?: number;
  team2PenaltyScore?: number;
  updatedAt: string;
}

export interface MatchResult {
  matchId: number;
  team1Score: number;
  team2Score: number;
  outcome: 'team1_win' | 'team2_win' | 'draw';
  // Penalty shootout scores — only set for knockout matches drawn after regulation.
  // The `outcome` field still reflects the regulation result (so points scoring
  // is unaffected); penalty scores determine bracket advancement only.
  team1PenaltyScore?: number;
  team2PenaltyScore?: number;
  enteredBy: string;
  enteredAt: string;
}

export interface LeaderboardEntry {
  email: string;
  name: string;
  totalPoints: number;
  correctResults: number;
  correctGoalDiffs: number;
  correctScoreLines: number;
  correctPenaltyWinners: number;
  correctPenaltyGoalDiffs: number;
  correctPenaltyScoreLines: number;
  rank: number;
}
