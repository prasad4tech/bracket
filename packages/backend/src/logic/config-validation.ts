import {
  type PhasePoints,
  type PointsConfig,
} from '../../../shared/src/types.js';
import { KNOCKOUT_PHASES } from '../../../shared/src/tournament.js';
import { ErrorCode, type ErrorResponse } from '../../../shared/src/errors.js';

const PHASE_FIELDS: (keyof PhasePoints)[] = [
  'correctResult',
  'correctGoalDiff',
  'correctScoreLine',
];

const TOP_LEVEL_PENALTY_FIELDS: (keyof PointsConfig)[] = [
  'correctPenaltyWinner',
  'correctPenaltyGoalDiff',
  'correctPenaltyScoreLine',
];

function nonNegInt(label: string, value: unknown): ErrorResponse | null {
  if (!Number.isInteger(value)) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: `Points config '${label}' must be an integer`,
      },
    };
  }
  if ((value as number) < 0) {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: `Points config '${label}' must be non-negative`,
      },
    };
  }
  return null;
}

/**
 * Validate that all points configuration values are non-negative integers.
 * Covers group-stage values, per-knockout-phase values, and penalty bonus.
 */
export function validatePointsConfig(
  config: PointsConfig
): ErrorResponse | null {
  for (const field of PHASE_FIELDS) {
    const err = nonNegInt(field, config[field]);
    if (err) return err;
  }

  if (!config.knockoutPoints || typeof config.knockoutPoints !== 'object') {
    return {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: `Points config 'knockoutPoints' must be an object`,
      },
    };
  }
  for (const phase of KNOCKOUT_PHASES) {
    const phaseCfg = config.knockoutPoints[phase];
    if (!phaseCfg) {
      return {
        error: {
          code: ErrorCode.VALIDATION_ERROR,
          message: `Points config missing knockout phase '${phase}'`,
        },
      };
    }
    for (const field of PHASE_FIELDS) {
      const err = nonNegInt(`knockoutPoints.${phase}.${field}`, phaseCfg[field]);
      if (err) return err;
    }
  }

  for (const field of TOP_LEVEL_PENALTY_FIELDS) {
    const err = nonNegInt(field, config[field]);
    if (err) return err;
  }

  return null;
}
