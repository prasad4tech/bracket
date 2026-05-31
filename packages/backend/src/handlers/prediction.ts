import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { withErrorHandler, AppError } from '../middleware/error-handler.js';
import { withAuth, getRequestContext } from '../middleware/auth.js';
import { withRoleCheck } from '../middleware/role-check.js';
import { getBracket } from '../db/bracket-repo.js';
import { getPredictions, savePredictions } from '../db/prediction-repo.js';
import { listMembers } from '../db/member-repo.js';
import { validateScores, validatePenaltyScores, deriveOutcome } from '../logic/scoring.js';
import { canAdminBracket } from '../logic/authorization.js';
import { ErrorCode } from '@worldcup/shared';
import type { Prediction } from '@worldcup/shared';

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
 * GET /brackets/{bracketId}/predictions
 * Return current user's predictions. When bracket is locked, add Cache-Control header.
 */
const handleGetPredictions = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const bracket = await getBracket(bracketId);
    if (!bracket) {
      throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);
    }

    const { user } = getRequestContext(event);
    const predictions = await getPredictions(bracketId, user.email);

    const extraHeaders: Record<string, string> = {};
    if (bracket.locked) {
      extraHeaders['Cache-Control'] = 'max-age=86400';
    }

    return jsonResponse(200, { predictions }, extraHeaders);
  }),
);

/**
 * PUT /brackets/{bracketId}/predictions
 * Batch submit/update predictions. Validate scores, derive outcomes, enforce lock state.
 */
const handleSubmitPredictions = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const bracket = await getBracket(bracketId);
    if (!bracket) {
      throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);
    }

    if (bracket.locked) {
      throw new AppError(ErrorCode.FORBIDDEN, 'Predictions are locked');
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const { predictions } = body;

    if (!Array.isArray(predictions) || predictions.length === 0) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'predictions must be a non-empty array.');
    }

    if (bracket.groupStageLocked) {
      const hasGroupStagePrediction = predictions.some(
        (p: { matchId: number }) => p.matchId <= 72,
      );
      if (hasGroupStagePrediction) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Group stage predictions are locked');
      }
    }

    const now = new Date().toISOString();
    const validatedPredictions: Prediction[] = [];

    for (const p of predictions) {
      const { matchId, team1Score, team2Score, team1PenaltyScore, team2PenaltyScore } = p;

      if (!Number.isInteger(matchId) || matchId < 1 || matchId > 104) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, `Invalid matchId: ${matchId}. Must be between 1 and 104.`);
      }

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

      const predictedOutcome = deriveOutcome(team1Score, team2Score);

      const entry: Prediction = {
        matchId,
        team1Score,
        team2Score,
        predictedOutcome,
        updatedAt: now,
      };
      if (team1PenaltyScore !== undefined && team2PenaltyScore !== undefined) {
        entry.team1PenaltyScore = team1PenaltyScore;
        entry.team2PenaltyScore = team2PenaltyScore;
      }
      validatedPredictions.push(entry);
    }

    const { user } = getRequestContext(event);
    await savePredictions(bracketId, user.email, validatedPredictions);

    return jsonResponse(200, { predictions: validatedPredictions });
  }),
);

/**
 * GET /brackets/{bracketId}/predictions/{userId}
 * Return a specific participant's predictions (read-only, only when bracket is locked).
 */
const handleGetParticipantPredictions = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    const userId = event.pathParameters?.userId;
    if (!bracketId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId.');
    if (!userId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing userId.');

    const bracket = await getBracket(bracketId);
    if (!bracket) throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);

    const { user, bracketMembership } = getRequestContext(event);
    if (!bracket.locked && !canAdminBracket(user.role, bracketMembership)) {
      throw new AppError(ErrorCode.FORBIDDEN, 'Predictions can only be viewed after the bracket is locked.');
    }

    const predictions = await getPredictions(bracketId, decodeURIComponent(userId));
    const extraHeaders: Record<string, string> = {};
    if (bracket.locked) extraHeaders['Cache-Control'] = 'max-age=86400';
    return jsonResponse(200, { predictions }, extraHeaders);
  }),
);

/**
 * GET /brackets/{bracketId}/all-predictions
 * Return all participants' predictions.
 * Group stage predictions are visible once group stage is locked.
 * Knockout predictions are visible once the bracket is fully locked.
 */
const handleGetAllPredictions = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId.');

    const bracket = await getBracket(bracketId);
    if (!bracket) throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);

    const { user, bracketMembership } = getRequestContext(event);
    const isAdmin = canAdminBracket(user.role, bracketMembership);

    if (!bracket.locked && !bracket.groupStageLocked && !isAdmin) {
      throw new AppError(ErrorCode.FORBIDDEN, 'Predictions can only be viewed after the bracket is locked.');
    }

    // Non-admins can only see knockout predictions once the bracket is fully locked
    const groupStageOnly = !bracket.locked && !isAdmin;

    const members = await listMembers(bracketId);
    const allPredictions: { email: string; name: string; predictions: Prediction[] }[] = [];

    for (const member of members) {
      const predictions = await getPredictions(bracketId, member.email);
      const filtered = groupStageOnly ? predictions.filter((p) => p.matchId <= 72) : predictions;
      allPredictions.push({ email: member.email, name: member.name, predictions: filtered });
    }

    const extraHeaders: Record<string, string> = {};
    if (bracket.locked) extraHeaders['Cache-Control'] = 'max-age=86400';
    return jsonResponse(200, { participants: allPredictions }, extraHeaders);
  }),
);

/**
 * Main Lambda handler — routes based on httpMethod + path.
 */
const router = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const method = event.httpMethod;
  const path = event.path;
  const bracketId = event.pathParameters?.bracketId;

  // GET /brackets/{bracketId}/predictions
  if (method === 'GET' && bracketId && path === `/brackets/${bracketId}/predictions`) {
    return handleGetPredictions(event);
  }

  // GET /brackets/{bracketId}/all-predictions
  if (method === 'GET' && bracketId && path === `/brackets/${bracketId}/all-predictions`) {
    return handleGetAllPredictions(event);
  }

  // GET /brackets/{bracketId}/predictions/{userId}
  const userIdMatch = bracketId && path.match(/^\/brackets\/[^/]+\/predictions\/(.+)$/);
  if (method === 'GET' && userIdMatch) {
    event.pathParameters = { ...event.pathParameters, userId: userIdMatch[1] };
    return handleGetParticipantPredictions(event);
  }

  // PUT /brackets/{bracketId}/predictions
  if (method === 'PUT' && bracketId && path === `/brackets/${bracketId}/predictions`) {
    return handleSubmitPredictions(event);
  }

  return jsonResponse(404, {
    error: { code: ErrorCode.NOT_FOUND, message: `Route not found: ${method} ${path}` },
  });
};

export const handler = withErrorHandler(router);
