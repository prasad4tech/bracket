import { validatePointsConfig } from './config-validation.js';
import { ErrorCode } from '../../../shared/src/errors.js';
import { type PointsConfig } from '../../../shared/src/types.js';
import { DEFAULT_POINTS_CONFIG } from '../../../shared/src/constants.js';

function makeConfig(overrides: Partial<PointsConfig> = {}): PointsConfig {
  return {
    ...DEFAULT_POINTS_CONFIG,
    knockoutPoints: {
      'Round of 32': { ...DEFAULT_POINTS_CONFIG.knockoutPoints['Round of 32'] },
      'Round of 16': { ...DEFAULT_POINTS_CONFIG.knockoutPoints['Round of 16'] },
      'Quarter-finals': { ...DEFAULT_POINTS_CONFIG.knockoutPoints['Quarter-finals'] },
      'Semi-finals': { ...DEFAULT_POINTS_CONFIG.knockoutPoints['Semi-finals'] },
      'Third Place': { ...DEFAULT_POINTS_CONFIG.knockoutPoints['Third Place'] },
      Final: { ...DEFAULT_POINTS_CONFIG.knockoutPoints.Final },
    },
    ...overrides,
  };
}

describe('validatePointsConfig', () => {
  it('returns null for valid config with positive integers', () => {
    expect(validatePointsConfig(makeConfig())).toBeNull();
  });

  it('returns null for config with all zeros', () => {
    const zeroPhase = { correctResult: 0, correctGoalDiff: 0, correctScoreLine: 0 };
    expect(
      validatePointsConfig(
        makeConfig({
          correctResult: 0,
          correctGoalDiff: 0,
          correctScoreLine: 0,
          knockoutPoints: {
            'Round of 32': { ...zeroPhase },
            'Round of 16': { ...zeroPhase },
            'Quarter-finals': { ...zeroPhase },
            'Semi-finals': { ...zeroPhase },
            'Third Place': { ...zeroPhase },
            Final: { ...zeroPhase },
          },
          correctPenaltyWinner: 0,
          correctPenaltyGoalDiff: 0,
          correctPenaltyScoreLine: 0,
        }),
      ),
    ).toBeNull();
  });

  it('returns null for large integer values', () => {
    expect(
      validatePointsConfig(
        makeConfig({ correctResult: 1000, correctGoalDiff: 500, correctScoreLine: 9999 }),
      ),
    ).toBeNull();
  });

  it('rejects negative correctResult', () => {
    const result = validatePointsConfig(makeConfig({ correctResult: -1 }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('correctResult');
  });

  it('rejects negative correctGoalDiff', () => {
    const result = validatePointsConfig(makeConfig({ correctGoalDiff: -3 }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('correctGoalDiff');
  });

  it('rejects negative correctScoreLine', () => {
    const result = validatePointsConfig(makeConfig({ correctScoreLine: -10 }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('correctScoreLine');
  });

  it('rejects non-integer correctResult', () => {
    const result = validatePointsConfig(makeConfig({ correctResult: 5.5 }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('correctResult');
  });

  it('rejects NaN values', () => {
    const result = validatePointsConfig(makeConfig({ correctResult: NaN }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects Infinity values', () => {
    const result = validatePointsConfig(makeConfig({ correctGoalDiff: Infinity }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('rejects negative knockout phase value', () => {
    const config = makeConfig();
    config.knockoutPoints['Quarter-finals'].correctResult = -1;
    const result = validatePointsConfig(config);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('Quarter-finals');
  });

  it('rejects negative penalty bonus value', () => {
    const result = validatePointsConfig(makeConfig({ correctPenaltyWinner: -5 }));
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('correctPenaltyWinner');
  });

  it('rejects missing knockoutPoints object', () => {
    const config = makeConfig();
    // simulate a malformed config where knockoutPoints is missing entirely
    (config as Partial<PointsConfig>).knockoutPoints = undefined;
    const result = validatePointsConfig(config);
    expect(result).not.toBeNull();
    expect(result!.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(result!.error.message).toContain('knockoutPoints');
  });
});
