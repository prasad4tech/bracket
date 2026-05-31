import {
  matches as tournamentMatches,
  resolveKnockoutTeams,
  isRoundOf32Match,
  type KnockoutScore,
  type MatchResult,
  type Prediction,
  type PredictionRowSlim,
  type ResolvedTeams,
} from '@worldcup/shared';

/**
 * Build the full 104-row input the resolver expects. Group-stage rows always
 * use the fixture teams; for matches the user has predicted, their predicted
 * scores (and penalty scores, if any) are populated so the resolver can fall
 * back to predictions when actual results don't exist yet.
 */
function buildPredictionRows(predictions: Prediction[]): PredictionRowSlim[] {
  const byMatch = new Map(predictions.map((p) => [p.matchId, p]));
  return tournamentMatches.map((m) => {
    const p = byMatch.get(m.matchId);
    const row: PredictionRowSlim = {
      matchId: m.matchId,
      team1: m.team1,
      team2: m.team2,
      team1Score: p ? p.team1Score : '',
      team2Score: p ? p.team2Score : '',
      groupLabel: m.group ?? m.phase,
    };
    if (p?.team1PenaltyScore !== undefined && p?.team2PenaltyScore !== undefined) {
      row.team1PenaltyScore = p.team1PenaltyScore;
      row.team2PenaltyScore = p.team2PenaltyScore;
    }
    return row;
  });
}

function buildActualScores(results: MatchResult[]): Map<number, KnockoutScore> {
  const map = new Map<number, KnockoutScore>();
  for (const r of results) {
    const score: KnockoutScore = { t1: r.team1Score, t2: r.team2Score };
    if (r.team1PenaltyScore !== undefined && r.team2PenaltyScore !== undefined) {
      score.pen1 = r.team1PenaltyScore;
      score.pen2 = r.team2PenaltyScore;
    }
    map.set(r.matchId, score);
  }
  return map;
}

/**
 * Resolve knockout team names for a user, given their predictions and the
 * actual results known so far. Actual results take priority over the user's
 * predictions during resolution.
 */
export function resolvePredictedTeams(
  predictions: Prediction[],
  actualResults: MatchResult[],
): Map<number, ResolvedTeams> {
  const rows = buildPredictionRows(predictions);
  const actualScores = buildActualScores(actualResults);
  return resolveKnockoutTeams(rows, actualScores);
}

/**
 * Resolve knockout team names using only actual results (used to determine
 * the actual teams in each knockout match for points calculation).
 *
 * Group-stage matches' positional teams are always the fixture teams.
 */
export function resolveActualTeams(
  actualResults: MatchResult[],
): Map<number, ResolvedTeams> {
  const rows = buildPredictionRows([]);
  const actualScores = buildActualScores(actualResults);
  return resolveKnockoutTeams(rows, actualScores);
}

/**
 * Look up the static fixture teams for a match — used as the team names for
 * group-stage matches (and as a safe default).
 */
export function getFixtureTeams(matchId: number): ResolvedTeams {
  const m = tournamentMatches.find((t) => t.matchId === matchId);
  return { team1: m?.team1 ?? '', team2: m?.team2 ?? '' };
}

/**
 * Pick the "predicted teams" to use for points calculation on a knockout
 * match. Normally these come from the resolver applied to the user's own
 * predictions. EXCEPTION: once the bracket's group stage is locked, the R32
 * matchups are settled by actual group-stage results, so we substitute the
 * actual R32 teams. This guarantees Rule 3 applies for R32 — users get
 * scored on the actual matchups they ended up playing against, not the
 * matchups their group predictions imagined.
 */
export function effectivePredictedTeams(
  matchId: number,
  predictedTeamsByMatch: Map<number, ResolvedTeams>,
  actualTeamsByMatch: Map<number, ResolvedTeams>,
  groupStageLocked: boolean,
): ResolvedTeams | undefined {
  if (groupStageLocked && isRoundOf32Match(matchId)) {
    const actual = actualTeamsByMatch.get(matchId);
    // Only override when the actual teams are fully resolved; if either slot
    // is still TBD (e.g. group results are partial) fall back to the user's
    // predicted teams to avoid penalising the user with empty-set Rule 1.
    if (actual && actual.team1 && actual.team2) return actual;
  }
  return predictedTeamsByMatch.get(matchId);
}
