import { validateScores, validatePenaltyScores, deriveOutcome } from './scoring.js';
import { MatchOutcome } from '../../../shared/src/constants.js';
import { ErrorCode } from '../../../shared/src/errors.js';

const GROUP = 1; // group stage match
const QF = 100; // knockout match

describe('validateScores', () => {
  it('returns null for valid non-negative integer scores', () => {
    expect(validateScores(0, 0)).toBeNull();
    expect(validateScores(3, 1)).toBeNull();
    expect(validateScores(0, 5)).toBeNull();
  });

  it('rejects negative team1Score', () => {
    const result = validateScores(-1, 0);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects negative team2Score', () => {
    const result = validateScores(0, -2);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects both negative scores', () => {
    const result = validateScores(-1, -1);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects non-integer team1Score', () => {
    const result = validateScores(1.5, 0);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects non-integer team2Score', () => {
    const result = validateScores(0, 2.7);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });
});

describe('deriveOutcome', () => {
  it('returns team1_win when team1Score > team2Score', () => {
    expect(deriveOutcome(3, 1)).toBe(MatchOutcome.TEAM1_WIN);
  });

  it('returns team2_win when team2Score > team1Score', () => {
    expect(deriveOutcome(0, 2)).toBe(MatchOutcome.TEAM2_WIN);
  });

  it('returns draw when scores are equal', () => {
    expect(deriveOutcome(1, 1)).toBe(MatchOutcome.DRAW);
    expect(deriveOutcome(0, 0)).toBe(MatchOutcome.DRAW);
  });
});

describe('validatePenaltyScores', () => {
  it('returns null when both penalty scores are absent', () => {
    expect(validatePenaltyScores(QF, 1, 1, undefined, undefined)).toBeNull();
  });

  it('rejects when only one penalty score is provided', () => {
    expect(validatePenaltyScores(QF, 1, 1, 5, undefined)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
    expect(validatePenaltyScores(QF, 1, 1, undefined, 5)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
  });

  it('rejects penalty scores for group-stage matches', () => {
    expect(validatePenaltyScores(GROUP, 1, 1, 5, 3)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
  });

  it('rejects penalty scores when regulation was not drawn', () => {
    expect(validatePenaltyScores(QF, 2, 1, 5, 3)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
  });

  it('rejects non-integer penalty scores', () => {
    expect(validatePenaltyScores(QF, 1, 1, 5.5, 3)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
  });

  it('rejects negative penalty scores', () => {
    expect(validatePenaltyScores(QF, 1, 1, -1, 3)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
  });

  it('rejects tied penalty scores', () => {
    expect(validatePenaltyScores(QF, 1, 1, 4, 4)?.error.code).toBe(
      ErrorCode.VALIDATION_ERROR,
    );
  });

  it('accepts a valid knockout penalty shootout', () => {
    expect(validatePenaltyScores(QF, 1, 1, 5, 3)).toBeNull();
    expect(validatePenaltyScores(QF, 0, 0, 4, 5)).toBeNull();
  });
});
