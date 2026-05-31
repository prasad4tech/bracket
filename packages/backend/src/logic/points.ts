import type { Prediction, MatchResult, PointsConfig } from '../../../shared/src/types.js';
import {
  hasPenaltyShootout,
  getPhasePoints,
  getWinnerTeamName,
  isKnockoutMatch,
} from '../../../shared/src/points.js';
import type { ResolvedTeams } from '../../../shared/src/knockout-resolver.js';
import { deriveOutcome } from './scoring.js';

/**
 * Breakdown of points awarded for a single match prediction.
 *
 * Regulation fields (correctResult/correctGoalDiff/correctScoreLine) use the
 * per-phase point values from PointsConfig. Penalty fields stack on top when
 * the actual match went to a shootout AND the user predicted a regulation
 * draw.
 *
 * For knockout matches, regulation + penalty points are gated by how many of
 * the user's predicted teams actually appear in the match — see Rule 1/2/3
 * inside calculateMatchPoints.
 */
export interface PointsBreakdown {
  correctResult: number;
  correctGoalDiff: number;
  correctScoreLine: number;
  correctPenaltyWinner: number;
  correctPenaltyGoalDiff: number;
  correctPenaltyScoreLine: number;
  total: number;
}

const ZERO: PointsBreakdown = {
  correctResult: 0,
  correctGoalDiff: 0,
  correctScoreLine: 0,
  correctPenaltyWinner: 0,
  correctPenaltyGoalDiff: 0,
  correctPenaltyScoreLine: 0,
  total: 0,
};

function total(b: Omit<PointsBreakdown, 'total'>): number {
  return (
    b.correctResult +
    b.correctGoalDiff +
    b.correctScoreLine +
    b.correctPenaltyWinner +
    b.correctPenaltyGoalDiff +
    b.correctPenaltyScoreLine
  );
}

type PredictionScores = Pick<
  Prediction,
  'matchId' | 'team1Score' | 'team2Score' | 'team1PenaltyScore' | 'team2PenaltyScore'
>;

type ActualScores = Pick<
  MatchResult,
  'team1Score' | 'team2Score' | 'team1PenaltyScore' | 'team2PenaltyScore'
>;

/**
 * Score-by-team-name view of a prediction or actual result. Lets us compare
 * outcomes by team identity rather than by positional slot (since a user may
 * have the two predicted teams in either order).
 */
interface PerTeamScores {
  reg: Record<string, number>;
  pen?: Record<string, number>;
}

function buildPerTeamScores(
  teams: ResolvedTeams,
  scores: { team1Score: number; team2Score: number; team1PenaltyScore?: number; team2PenaltyScore?: number },
): PerTeamScores | null {
  if (!teams.team1 || !teams.team2 || teams.team1 === teams.team2) return null;
  const reg: Record<string, number> = {
    [teams.team1]: scores.team1Score,
    [teams.team2]: scores.team2Score,
  };
  const result: PerTeamScores = { reg };
  if (hasPenaltyShootout(scores)) {
    result.pen = {
      [teams.team1]: scores.team1PenaltyScore,
      [teams.team2]: scores.team2PenaltyScore,
    };
  }
  return result;
}

/**
 * Regulation points using team-name keyed comparison (so position swaps
 * between predicted and actual don't penalise the user).
 */
function regulationPointsByTeam(
  predicted: PerTeamScores,
  actual: PerTeamScores,
  perPhase: ReturnType<typeof getPhasePoints>,
): { correctResult: number; correctGoalDiff: number; correctScoreLine: number } {
  const teamsA = Object.keys(actual.reg);
  // teamsA has exactly 2 entries; the same 2 teams appear in predicted.reg
  // by the time we reach this function (caller guarantees rule 3).
  const [tA, tB] = teamsA;

  // Outcome by team name
  const predWinner =
    predicted.reg[tA] > predicted.reg[tB] ? tA : predicted.reg[tB] > predicted.reg[tA] ? tB : null;
  const actualWinner =
    actual.reg[tA] > actual.reg[tB] ? tA : actual.reg[tB] > actual.reg[tA] ? tB : null;

  // null === null counts as draw match
  const outcomeMatches = predWinner === actualWinner;
  if (!outcomeMatches) {
    return { correctResult: 0, correctGoalDiff: 0, correctScoreLine: 0 };
  }

  let correctGoalDiff = 0;
  let correctScoreLine = 0;
  const predDiff = predicted.reg[tA] - predicted.reg[tB];
  const actualDiff = actual.reg[tA] - actual.reg[tB];
  if (predDiff === actualDiff) {
    correctGoalDiff = perPhase.correctGoalDiff;
    if (
      predicted.reg[tA] === actual.reg[tA] &&
      predicted.reg[tB] === actual.reg[tB]
    ) {
      correctScoreLine = perPhase.correctScoreLine;
    }
  }
  return { correctResult: perPhase.correctResult, correctGoalDiff, correctScoreLine };
}

/**
 * Penalty bonus using team-name keyed comparison. Only fires when both the
 * predicted and actual went to penalties AND both were regulation draws AND
 * Rule 3 applies (both predicted teams in the actual match).
 */
function penaltyPointsByTeam(
  predicted: PerTeamScores,
  actual: PerTeamScores,
  config: PointsConfig,
): { correctPenaltyWinner: number; correctPenaltyGoalDiff: number; correctPenaltyScoreLine: number } {
  if (!predicted.pen || !actual.pen) {
    return { correctPenaltyWinner: 0, correctPenaltyGoalDiff: 0, correctPenaltyScoreLine: 0 };
  }

  const [tA, tB] = Object.keys(actual.pen);
  const predPenWinner = predicted.pen[tA] > predicted.pen[tB] ? tA : tB;
  const actualPenWinner = actual.pen[tA] > actual.pen[tB] ? tA : tB;

  if (predPenWinner !== actualPenWinner) {
    return { correctPenaltyWinner: 0, correctPenaltyGoalDiff: 0, correctPenaltyScoreLine: 0 };
  }

  let correctPenaltyGoalDiff = 0;
  let correctPenaltyScoreLine = 0;
  const predDiff = predicted.pen[tA] - predicted.pen[tB];
  const actualDiff = actual.pen[tA] - actual.pen[tB];
  if (predDiff === actualDiff) {
    correctPenaltyGoalDiff = config.correctPenaltyGoalDiff;
    if (
      predicted.pen[tA] === actual.pen[tA] &&
      predicted.pen[tB] === actual.pen[tB]
    ) {
      correctPenaltyScoreLine = config.correctPenaltyScoreLine;
    }
  }
  return {
    correctPenaltyWinner: config.correctPenaltyWinner,
    correctPenaltyGoalDiff,
    correctPenaltyScoreLine,
  };
}

/**
 * Calculate points for a single prediction against an actual match result.
 *
 * Group-stage matches use the legacy positional comparison.
 *
 * Knockout matches additionally use the resolved team names to apply:
 *   Rule 1 — neither predicted team is in the actual match → 0 points
 *   Rule 2 — one predicted team is in the actual match → correctResult only,
 *            and only if the user's predicted winner is the team present AND
 *            actually won (no goal-diff / score-line / penalty bonus).
 *   Rule 3 — both predicted teams are in the actual match → full scoring
 *            (regulation + penalty bonus), keyed by team name so position
 *            swaps between prediction and actual don't penalise the user.
 *
 * `predictedTeams` / `actualTeams` are required for knockout matches; they
 * are ignored for group-stage matches.
 */
export function calculateMatchPoints(
  prediction: PredictionScores,
  actualResult: ActualScores,
  pointsConfig: PointsConfig,
  predictedTeams?: ResolvedTeams,
  actualTeams?: ResolvedTeams,
): PointsBreakdown {
  const perPhase = getPhasePoints(pointsConfig, prediction.matchId);

  // ── Group-stage path (positional) ────────────────────────────────────────
  if (!isKnockoutMatch(prediction.matchId)) {
    const predictedOutcome = deriveOutcome(prediction.team1Score, prediction.team2Score);
    const actualOutcome = deriveOutcome(actualResult.team1Score, actualResult.team2Score);
    if (predictedOutcome !== actualOutcome) return { ...ZERO };

    const result: PointsBreakdown = {
      ...ZERO,
      correctResult: perPhase.correctResult,
    };
    const predictedDiff = prediction.team1Score - prediction.team2Score;
    const actualDiff = actualResult.team1Score - actualResult.team2Score;
    if (predictedDiff === actualDiff) {
      result.correctGoalDiff = perPhase.correctGoalDiff;
      if (
        prediction.team1Score === actualResult.team1Score &&
        prediction.team2Score === actualResult.team2Score
      ) {
        result.correctScoreLine = perPhase.correctScoreLine;
      }
    }
    result.total = total(result);
    return result;
  }

  // ── Knockout path (team-name keyed, rule 1/2/3) ───────────────────────────
  if (!predictedTeams || !actualTeams) {
    // Without resolved teams we can't apply the knockout rules — return 0
    // rather than guessing. This is a programming error; callers must pass
    // resolved teams for knockout matches.
    return { ...ZERO };
  }

  const predictedSet = new Set(
    [predictedTeams.team1, predictedTeams.team2].filter((t) => t !== ''),
  );
  const actualSet = new Set(
    [actualTeams.team1, actualTeams.team2].filter((t) => t !== ''),
  );
  const common: string[] = [];
  for (const t of predictedSet) {
    if (actualSet.has(t)) common.push(t);
  }

  // Rule 1: neither predicted team is in the actual match
  if (common.length === 0) return { ...ZERO };

  // Rule 2: exactly one predicted team is in the actual match
  if (common.length === 1) {
    const predWinner = getWinnerTeamName(predictedTeams, prediction);
    const actualWinner = getWinnerTeamName(actualTeams, actualResult);
    const commonTeam = common[0];
    if (predWinner === commonTeam && actualWinner === commonTeam) {
      const result: PointsBreakdown = {
        ...ZERO,
        correctResult: perPhase.correctResult,
      };
      result.total = total(result);
      return result;
    }
    return { ...ZERO };
  }

  // Rule 3: both predicted teams are in the actual match (compare by team name)
  const predScores = buildPerTeamScores(predictedTeams, prediction);
  const actualScores = buildPerTeamScores(actualTeams, actualResult);
  if (!predScores || !actualScores) return { ...ZERO };

  const reg = regulationPointsByTeam(predScores, actualScores, perPhase);

  // Penalty bonus only fires when actual went to penalties AND user
  // predicted a draw with penalties (so both predScores.pen and
  // actualScores.pen are present).
  const pen =
    predScores.pen && actualScores.pen
      ? penaltyPointsByTeam(predScores, actualScores, pointsConfig)
      : { correctPenaltyWinner: 0, correctPenaltyGoalDiff: 0, correctPenaltyScoreLine: 0 };

  const result: PointsBreakdown = {
    ...ZERO,
    ...reg,
    ...pen,
  };
  result.total = total(result);
  return result;
}
