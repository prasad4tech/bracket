import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode, DEFAULT_POINTS_CONFIG } from '@worldcup/shared';
import type { Bracket, Prediction } from '@worldcup/shared';

// --- Mocks ---
const mockGetBracket = jest.fn();
jest.mock('../db/bracket-repo', () => ({
  getBracket: (...args: unknown[]) => mockGetBracket(...args),
}));

const mockGetPredictions = jest.fn();
const mockSavePredictions = jest.fn();
jest.mock('../db/prediction-repo', () => ({
  getPredictions: (...args: unknown[]) => mockGetPredictions(...args),
  savePredictions: (...args: unknown[]) => mockSavePredictions(...args),
}));

// Mock auth middleware (bypass JWT verification)
const mockGetRequestContext = jest.fn();
jest.mock('../middleware/auth', () => ({
  withAuth: (handler: unknown) => handler,
  getRequestContext: (...args: unknown[]) => mockGetRequestContext(...args),
}));

// Mock role-check middleware (bypass role checks in unit tests)
jest.mock('../middleware/role-check', () => ({
  withRoleCheck: () => (handler: unknown) => handler,
}));

import { handler } from './prediction.js';

// --- Helpers ---
function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET',
    path: '/brackets/test-bracket-id/predictions',
    body: null,
    headers: {},
    multiValueHeaders: {},
    isBase64Encoded: false,
    pathParameters: { bracketId: 'test-bracket-id' },
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {} as APIGatewayProxyEvent['requestContext'],
    resource: '',
    ...overrides,
  };
}

const testUser = {
  email: 'player@test.com',
  name: 'Player',
  picture: '',
  role: 'participant' as const,
  createdAt: '2025-01-01T00:00:00.000Z',
};

const unlockedBracket: Bracket = {
  bracketId: 'test-bracket-id',
  name: 'World Cup 2026',
  adminEmail: 'admin@test.com',
  locked: false,
  lockedAt: null,
  groupStageLocked: false,
  groupStageLockedAt: null,
  pointsConfig: { ...DEFAULT_POINTS_CONFIG },
  createdAt: '2025-01-01T00:00:00.000Z',
};

const lockedBracket: Bracket = {
  ...unlockedBracket,
  locked: true,
  lockedAt: '2025-06-15T00:00:00.000Z',
};

describe('Prediction Lambda', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetRequestContext.mockReturnValue({ user: testUser });
  });

  describe('GET /brackets/{bracketId}/predictions', () => {
    it('returns predictions for the current user', async () => {
      const predictions: Prediction[] = [
        { matchId: 1, team1Score: 2, team2Score: 1, predictedOutcome: 'team1_win', updatedAt: '2025-06-11T00:00:00Z' },
        { matchId: 2, team1Score: 0, team2Score: 0, predictedOutcome: 'draw', updatedAt: '2025-06-11T00:00:00Z' },
      ];
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);
      mockGetPredictions.mockResolvedValueOnce(predictions);

      const event = makeEvent();
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.predictions).toHaveLength(2);
      expect(body.predictions[0].matchId).toBe(1);
      expect(mockGetPredictions).toHaveBeenCalledWith('test-bracket-id', 'player@test.com');
    });

    it('returns Cache-Control header when bracket is locked', async () => {
      mockGetBracket.mockResolvedValueOnce(lockedBracket);
      mockGetPredictions.mockResolvedValueOnce([]);

      const event = makeEvent();
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      expect(result.headers?.['Cache-Control']).toBe('max-age=86400');
    });

    it('does not return Cache-Control header when bracket is unlocked', async () => {
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);
      mockGetPredictions.mockResolvedValueOnce([]);

      const event = makeEvent();
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      expect(result.headers?.['Cache-Control']).toBeUndefined();
    });

    it('returns 404 when bracket not found', async () => {
      mockGetBracket.mockResolvedValueOnce(null);

      const event = makeEvent();
      const result = await handler(event);

      expect(result.statusCode).toBe(404);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.NOT_FOUND);
    });
  });

  describe('PUT /brackets/{bracketId}/predictions', () => {
    it('submits predictions and returns 200', async () => {
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);
      mockSavePredictions.mockResolvedValueOnce(undefined);

      const event = makeEvent({
        httpMethod: 'PUT',
        body: JSON.stringify({
          predictions: [
            { matchId: 1, team1Score: 2, team2Score: 1 },
            { matchId: 2, team1Score: 0, team2Score: 0 },
          ],
        }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.predictions).toHaveLength(2);
      expect(body.predictions[0].predictedOutcome).toBe('team1_win');
      expect(body.predictions[1].predictedOutcome).toBe('draw');
      expect(mockSavePredictions).toHaveBeenCalledWith(
        'test-bracket-id',
        'player@test.com',
        expect.arrayContaining([
          expect.objectContaining({ matchId: 1, team1Score: 2, team2Score: 1, predictedOutcome: 'team1_win' }),
        ]),
      );
    });

    it('returns 403 when bracket is locked', async () => {
      mockGetBracket.mockResolvedValueOnce(lockedBracket);

      const event = makeEvent({
        httpMethod: 'PUT',
        body: JSON.stringify({
          predictions: [{ matchId: 1, team1Score: 2, team2Score: 1 }],
        }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(403);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.FORBIDDEN);
      expect(body.error.message).toBe('Predictions are locked');
    });

    it('returns 400 for invalid scores (negative)', async () => {
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);

      const event = makeEvent({
        httpMethod: 'PUT',
        body: JSON.stringify({
          predictions: [{ matchId: 1, team1Score: -1, team2Score: 0 }],
        }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(400);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('returns 400 for invalid matchId (out of range)', async () => {
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);

      const event = makeEvent({
        httpMethod: 'PUT',
        body: JSON.stringify({
          predictions: [{ matchId: 105, team1Score: 1, team2Score: 0 }],
        }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(400);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
      expect(body.error.message).toContain('matchId');
    });

    it('returns 400 for invalid matchId (zero)', async () => {
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);

      const event = makeEvent({
        httpMethod: 'PUT',
        body: JSON.stringify({
          predictions: [{ matchId: 0, team1Score: 1, team2Score: 0 }],
        }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(400);
    });

    it('returns 400 when predictions array is empty', async () => {
      mockGetBracket.mockResolvedValueOnce(unlockedBracket);

      const event = makeEvent({
        httpMethod: 'PUT',
        body: JSON.stringify({ predictions: [] }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(400);
    });
  });

  describe('Unknown routes', () => {
    it('returns 404 for unmatched routes', async () => {
      const event = makeEvent({
        httpMethod: 'DELETE',
        path: '/brackets/test-bracket-id/predictions',
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(404);
    });
  });
});
