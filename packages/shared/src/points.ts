import type {
  MatchResult,
  PhasePoints,
  PointsConfig,
  Prediction,
} from './types.js';
import {
  KNOCKOUT_PHASES,
  isKnockoutMatch,
  matches,
  type TournamentPhase,
} from './tournament.js';

/**
 * Returns true when both penalty scores are present and form a valid shootout
 * (non-negative integers, not equal). Penalty shootouts cannot end in a tie.
 */
export function hasPenaltyShootout(scores: {
  team1PenaltyScore?: number;
  team2PenaltyScore?: number;
}): scores is { team1PenaltyScore: number; team2PenaltyScore: number } {
  const { team1PenaltyScore: a, team2PenaltyScore: b } = scores;
  return (
    typeof a === 'number' &&
    typeof b === 'number' &&
    Number.isInteger(a) &&
    Number.isInteger(b) &&
    a >= 0 &&
    b >= 0 &&
    a !== b
  );
}

/**
 * Derive the final bracket-advancement winner (1 = team1, 2 = team2, or null
 * if undetermined). Uses regulation scores first; if those are tied, falls
 * back to penalty scores. Returns null for a draw with no penalty shootout
 * (which is only valid for group stage matches).
 */
export function getFinalWinner(scores: {
  team1Score: number;
  team2Score: number;
  team1PenaltyScore?: number;
  team2PenaltyScore?: number;
}): 1 | 2 | null {
  if (scores.team1Score > scores.team2Score) return 1;
  if (scores.team2Score > scores.team1Score) return 2;
  if (hasPenaltyShootout(scores)) {
    return scores.team1PenaltyScore > scores.team2PenaltyScore ? 1 : 2;
  }
  return null;
}

/**
 * Given a {team1, team2} pair and a regulation (+ optional penalty) scoreline,
 * return the winning team's name, or null if the match is undetermined (a
 * draw without penalties).
 */
export function getWinnerTeamName(
  teams: { team1: string; team2: string },
  scores: {
    team1Score: number;
    team2Score: number;
    team1PenaltyScore?: number;
    team2PenaltyScore?: number;
  },
): string | null {
  const w = getFinalWinner(scores);
  if (w === 1) return teams.team1;
  if (w === 2) return teams.team2;
  return null;
}

/** Get the per-phase points table for a given match. */
export function getPhasePoints(
  config: PointsConfig,
  matchId: number,
): PhasePoints {
  const phase = matches.find((m) => m.matchId === matchId)?.phase;
  if (!phase || phase === 'Group Stage') {
    return {
      correctResult: config.correctResult,
      correctGoalDiff: config.correctGoalDiff,
      correctScoreLine: config.correctScoreLine,
    };
  }
  return config.knockoutPoints[phase];
}

/**
 * Normalize a (possibly legacy / partial) PointsConfig record read from
 * persistence so the rest of the code can rely on every field being present.
 * Older brackets may only have the flat group-stage values; for those we
 * default every knockout phase to the same values and zero the penalty bonus.
 */
export function normalizePointsConfig(raw: unknown): PointsConfig {
  const obj = (raw ?? {}) as Partial<PointsConfig> & Record<string, unknown>;

  const group: PhasePoints = {
    correctResult: typeof obj.correctResult === 'number' ? obj.correctResult : 5,
    correctGoalDiff: typeof obj.correctGoalDiff === 'number' ? obj.correctGoalDiff : 5,
    correctScoreLine: typeof obj.correctScoreLine === 'number' ? obj.correctScoreLine : 10,
  };

  const rawKnockout = (obj.knockoutPoints ?? {}) as Partial<
    Record<TournamentPhase, Partial<PhasePoints>>
  >;

  const knockoutPoints = {} as PointsConfig['knockoutPoints'];
  for (const phase of KNOCKOUT_PHASES) {
    const p = rawKnockout[phase] ?? {};
    knockoutPoints[phase] = {
      correctResult: typeof p.correctResult === 'number' ? p.correctResult : group.correctResult,
      correctGoalDiff: typeof p.correctGoalDiff === 'number' ? p.correctGoalDiff : group.correctGoalDiff,
      correctScoreLine: typeof p.correctScoreLine === 'number' ? p.correctScoreLine : group.correctScoreLine,
    };
  }

  return {
    ...group,
    knockoutPoints,
    correctPenaltyWinner:
      typeof obj.correctPenaltyWinner === 'number' ? obj.correctPenaltyWinner : 0,
    correctPenaltyGoalDiff:
      typeof obj.correctPenaltyGoalDiff === 'number' ? obj.correctPenaltyGoalDiff : 0,
    correctPenaltyScoreLine:
      typeof obj.correctPenaltyScoreLine === 'number' ? obj.correctPenaltyScoreLine : 0,
  };
}

/**
 * Type guard — returns true if the match is in a knockout phase. Re-exported
 * from tournament.ts for convenience.
 */
export { isKnockoutMatch };

/** Pull just the penalty-relevant slice off a Prediction or MatchResult. */
export type PenaltyScores = Pick<
  Prediction & MatchResult,
  'team1PenaltyScore' | 'team2PenaltyScore'
>;
