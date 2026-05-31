import { MatchOutcome, type MatchOutcomeType } from '../../../shared/src/constants.js';
import { ErrorCode, type ErrorResponse } from '../../../shared/src/errors.js';
import { isKnockoutMatch } from '../../../shared/src/tournament.js';

/**
 * Validate that both scores are non-negative integers.
 * Returns null if valid, or an ErrorResponse if invalid.
 *
 * Validates: Requirements 5.1, 5.4, 8.7
 */
export function validateScores(
  team1Score: number,
  team2Score: number
): ErrorResponse | null {
  if (!Number.isInteger(team1Score) || !Number.isInteger(team2Score)) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Scores must be integers',
      },
    };
  }

  if (team1Score < 0 || team2Score < 0) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Scores must be non-negative',
      },
    };
  }

  return null;
}

/**
 * Validate optional penalty scores. They are allowed only for knockout matches
 * that ended in a regulation draw (i.e. team1Score === team2Score). Both
 * penalty scores must be supplied together, non-negative integers, and
 * different (shootouts cannot tie).
 *
 * Returns null when valid OR when both penalty scores are absent — callers
 * may treat absence as "no shootout".
 */
export function validatePenaltyScores(
  matchId: number,
  team1Score: number,
  team2Score: number,
  team1PenaltyScore: number | undefined,
  team2PenaltyScore: number | undefined,
): ErrorResponse | null {
  const oneProvided =
    team1PenaltyScore !== undefined || team2PenaltyScore !== undefined;
  const bothProvided =
    team1PenaltyScore !== undefined && team2PenaltyScore !== undefined;

  if (!oneProvided) return null;

  if (!bothProvided) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Both penalty scores must be provided together',
      },
    };
  }

  if (!isKnockoutMatch(matchId)) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Penalty scores are only allowed for knockout-stage matches',
      },
    };
  }

  if (team1Score !== team2Score) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Penalty scores are only allowed when regulation scores are tied',
      },
    };
  }

  if (!Number.isInteger(team1PenaltyScore) || !Number.isInteger(team2PenaltyScore)) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Penalty scores must be integers',
      },
    };
  }

  if (team1PenaltyScore < 0 || team2PenaltyScore < 0) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Penalty scores must be non-negative',
      },
    };
  }

  if (team1PenaltyScore === team2PenaltyScore) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Penalty shootout cannot end in a tie',
      },
    };
  }

  return null;
}

/**
 * Derive the match outcome from two scores.
 * Returns team1_win if team1Score > team2Score,
 * team2_win if team2Score > team1Score,
 * draw if equal.
 *
 * Validates: Requirements 5.2
 */
export function deriveOutcome(
  team1Score: number,
  team2Score: number
): MatchOutcomeType {
  if (team1Score > team2Score) {
    return MatchOutcome.TEAM1_WIN;
  }
  if (team2Score > team1Score) {
    return MatchOutcome.TEAM2_WIN;
  }
  return MatchOutcome.DRAW;
}
