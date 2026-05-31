import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { withErrorHandler, AppError } from '../middleware/error-handler.js';
import { withAuth, getRequestContext } from '../middleware/auth.js';
import { withRoleCheck } from '../middleware/role-check.js';
import { getBracket } from '../db/bracket-repo.js';
import { listMembers } from '../db/member-repo.js';
import { saveResult, getResults } from '../db/result-repo.js';
import { getLeaderboard } from '../db/leaderboard-repo.js';
import { validateScores, validatePenaltyScores, deriveOutcome } from '../logic/scoring.js';
import { rebuildLeaderboard } from '../logic/leaderboard-rebuild.js';
import { ErrorCode, matches } from '@worldcup/shared';
import type { MatchResult } from '@worldcup/shared';

function jsonResponse(
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  };
}

/**
 * POST /brackets/{bracketId}/results/{matchId}
 * Enter match result, calculate points for all participants, rebuild leaderboard.
 */
const handlePostResult = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    const matchIdStr = event.pathParameters?.matchId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }
    if (!matchIdStr) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing matchId path parameter.');
    }

    const matchId = parseInt(matchIdStr, 10);
    if (!Number.isInteger(matchId) || matchId < 1 || matchId > 104) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Invalid matchId: ${matchIdStr}. Must be between 1 and 104.`);
    }

    const bracket = await getBracket(bracketId);
    if (!bracket) {
      throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const {
      team1Score,
      team2Score,
      team1PenaltyScore,
      team2PenaltyScore,
    } = body;

    const scoreError = validateScores(team1Score, team2Score);
    if (scoreError) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, scoreError.error.message);
    }

    const penaltyError = validatePenaltyScores(
      matchId,
      team1Score,
      team2Score,
      team1PenaltyScore,
      team2PenaltyScore,
    );
    if (penaltyError) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, penaltyError.error.message);
    }

    const outcome = deriveOutcome(team1Score, team2Score);
    const { user } = getRequestContext(event);
    const now = new Date().toISOString();

    const result: MatchResult = {
      matchId,
      team1Score,
      team2Score,
      outcome,
      enteredBy: user.email,
      enteredAt: now,
    };
    if (team1PenaltyScore !== undefined && team2PenaltyScore !== undefined) {
      result.team1PenaltyScore = team1PenaltyScore;
      result.team2PenaltyScore = team2PenaltyScore;
    }

    await saveResult(result);

    // Rebuild leaderboard: get all members, predictions, and global results
    const [members, allResults] = await Promise.all([
      listMembers(bracketId),
      getResults(),
    ]);
    await rebuildLeaderboard(bracket, members, allResults);

    return jsonResponse(200, { result });
  }),
);

/**
 * GET /brackets/{bracketId}/leaderboard
 * Return sorted leaderboard with Cache-Control header.
 */
const handleGetLeaderboard = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const leaderboard = await getLeaderboard(bracketId);

    return jsonResponse(200, { leaderboard }, { 'Cache-Control': 'no-cache' });
  }),
);

/**
 * GET /brackets/{bracketId}/matches
 * Return match schedule with results merged in.
 */
const handleGetMatches = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const results = await getResults();
    const resultMap = new Map(results.map(r => [r.matchId, r]));

    const matchesWithResults = matches.map(match => {
      const result = resultMap.get(match.matchId);
      return {
        ...match,
        result: result ?? null,
      };
    });

    return jsonResponse(200, { matches: matchesWithResults });
  }),
);

/**
 * Main Lambda handler — routes based on httpMethod + path.
 */
const router = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const method = event.httpMethod;
  const path = event.path;
  const bracketId = event.pathParameters?.bracketId;
  const matchId = event.pathParameters?.matchId;

  // POST /brackets/{bracketId}/results/{matchId}
  if (method === 'POST' && bracketId && matchId && path === `/brackets/${bracketId}/results/${matchId}`) {
    return handlePostResult(event);
  }

  // GET /brackets/{bracketId}/leaderboard
  if (method === 'GET' && bracketId && path === `/brackets/${bracketId}/leaderboard`) {
    return handleGetLeaderboard(event);
  }

  // GET /brackets/{bracketId}/matches
  if (method === 'GET' && bracketId && path === `/brackets/${bracketId}/matches`) {
    return handleGetMatches(event);
  }

  return jsonResponse(404, {
    error: { code: ErrorCode.NOT_FOUND, message: `Route not found: ${method} ${path}` },
  });
};

export const handler = withErrorHandler(router);
