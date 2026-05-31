import {
  isKnockoutMatch,
  type Bracket,
  type BracketMember,
  type LeaderboardEntry,
  type MatchResult,
} from '@worldcup/shared';
import { getPredictions } from '../db/prediction-repo.js';
import { saveLeaderboard } from '../db/leaderboard-repo.js';
import { calculateMatchPoints } from './points.js';
import { sortLeaderboard } from './leaderboard.js';
import {
  resolvePredictedTeams,
  resolveActualTeams,
  getFixtureTeams,
  effectivePredictedTeams,
} from './team-resolution.js';

/**
 * Recompute the leaderboard for a bracket from scratch using the supplied
 * results, members, and (current) bracket configuration, then persist it.
 *
 * Centralised so all three trigger points — entering a new result,
 * updating points config, and toggling the group-stage lock — apply the
 * same logic (per-phase points, penalty bonus, knockout rule 1/2/3, and
 * the R32-uses-actual-teams-once-group-stage-locked rule).
 */
export async function rebuildLeaderboard(
  bracket: Bracket,
  members: BracketMember[],
  results: MatchResult[],
): Promise<void> {
  const resultMap = new Map(results.map((r) => [r.matchId, r]));
  const actualTeamsByMatch = resolveActualTeams(results);

  const entries: LeaderboardEntry[] = [];

  for (const member of members) {
    const predictions = await getPredictions(bracket.bracketId, member.email);
    const predictedTeamsByMatch = resolvePredictedTeams(predictions, results);

    let totalPoints = 0;
    let correctResults = 0;
    let correctGoalDiffs = 0;
    let correctScoreLines = 0;
    let correctPenaltyWinners = 0;
    let correctPenaltyGoalDiffs = 0;
    let correctPenaltyScoreLines = 0;

    for (const prediction of predictions) {
      const matchResult = resultMap.get(prediction.matchId);
      if (!matchResult) continue;

      const knockout = isKnockoutMatch(prediction.matchId);
      const predictedTeams = knockout
        ? effectivePredictedTeams(
            prediction.matchId,
            predictedTeamsByMatch,
            actualTeamsByMatch,
            bracket.groupStageLocked,
          )
        : getFixtureTeams(prediction.matchId);
      const actualTeams = knockout
        ? actualTeamsByMatch.get(prediction.matchId)
        : getFixtureTeams(prediction.matchId);

      const breakdown = calculateMatchPoints(
        prediction,
        matchResult,
        bracket.pointsConfig,
        predictedTeams,
        actualTeams,
      );
      totalPoints += breakdown.total;
      if (breakdown.correctResult > 0) correctResults++;
      if (breakdown.correctGoalDiff > 0) correctGoalDiffs++;
      if (breakdown.correctScoreLine > 0) correctScoreLines++;
      if (breakdown.correctPenaltyWinner > 0) correctPenaltyWinners++;
      if (breakdown.correctPenaltyGoalDiff > 0) correctPenaltyGoalDiffs++;
      if (breakdown.correctPenaltyScoreLine > 0) correctPenaltyScoreLines++;
    }

    entries.push({
      email: member.email,
      name: member.name,
      totalPoints,
      correctResults,
      correctGoalDiffs,
      correctScoreLines,
      correctPenaltyWinners,
      correctPenaltyGoalDiffs,
      correctPenaltyScoreLines,
      rank: 0,
    });
  }

  const sorted = sortLeaderboard(entries);
  await saveLeaderboard(bracket.bracketId, sorted);
}
