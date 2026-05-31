import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode, DEFAULT_POINTS_CONFIG } from '@worldcup/shared';
import type { Bracket, MatchResult, Prediction, BracketMember, LeaderboardEntry } from '@worldcup/shared';

// --- Mocks ---
const mockCreateBracket = jest.fn();
const mockGetBracket = jest.fn();
const mockListBracketsForUser = jest.fn();
const mockListAllBrackets = jest.fn();
const mockUpdatePointsConfig = jest.fn();
const mockUpdateLockState = jest.fn();
jest.mock('../db/bracket-repo', () => ({
  createBracket: (...args: unknown[]) => mockCreateBracket(...args),
  getBracket: (...args: unknown[]) => mockGetBracket(...args),
  listBracketsForUser: (...args: unknown[]) => mockListBracketsForUser(...args),
  listAllBrackets: (...args: unknown[]) => mockListAllBrackets(...args),
  updatePointsConfig: (...args: unknown[]) => mockUpdatePointsConfig(...args),
  updateLockState: (...args: unknown[]) => mockUpdateLockState(...args),
}));

const mockAddMember = jest.fn();
const mockListMembers = jest.fn();
jest.mock('../db/member-repo', () => ({
  addMember: (...args: unknown[]) => mockAddMember(...args),
  listMembers: (...args: unknown[]) => mockListMembers(...args),
}));

const mockGetResults = jest.fn();
jest.mock('../db/result-repo', () => ({
  getResults: (...args: unknown[]) => mockGetResults(...args),
}));

const mockGetPredictions = jest.fn();
jest.mock('../db/prediction-repo', () => ({
  getPredictions: (...args: unknown[]) => mockGetPredictions(...args),
}));

const mockSaveLeaderboard = jest.fn();
jest.mock('../db/leaderboard-repo', () => ({
  saveLeaderboard: (...args: unknown[]) => mockSaveLeaderboard(...args),
}));

const mockGetUserByEmail = jest.fn();
const mockCreateUser = jest.fn();
jest.mock('../db/user-repo', () => ({
  getUserByEmail: (...args: unknown[]) => mockGetUserByEmail(...args),
  createUser: (...args: unknown[]) => mockCreateUser(...args),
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

import { handler } from './bracket.js';

// --- Helpers ---
function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET',
    path: '/brackets',
    body: null,
    headers: {},
    multiValueHeaders: {},
    isBase64Encoded: false,
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {} as APIGatewayProxyEvent['requestContext'],
    resource: '',
    ...overrides,
  };
}

const testUser = {
  email: 'admin@test.com',
  name: 'Admin User',
  picture: '',
  role: 'super_admin' as const,
  createdAt: '2025-01-01T00:00:00.000Z',
};

const testBracket: Bracket = {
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

describe('Bracket Lambda', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetRequestContext.mockReturnValue({ user: testUser });
  });

  describe('POST /brackets', () => {
    it('creates a bracket with default config and returns 201', async () => {
      mockCreateBracket.mockResolvedValueOnce(undefined);
      mockAddMember.mockResolvedValueOnce(undefined);

      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets',
        body: JSON.stringify({ name: 'My Bracket', adminEmail: 'admin@test.com' }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(201);
      const body = JSON.parse(result.body);
      expect(body.bracket.name).toBe('My Bracket');
      expect(body.bracket.locked).toBe(false);
      expect(body.bracket.lockedAt).toBeNull();
      expect(body.bracket.pointsConfig).toEqual(DEFAULT_POINTS_CONFIG);
      expect(mockCreateBracket).toHaveBeenCalledTimes(1);
      expect(mockAddMember).toHaveBeenCalledTimes(1);
      expect(mockAddMember).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ email: 'admin@test.com', role: 'bracket_admin' })
      );
    });

    it('returns 400 when name is missing', async () => {
      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets',
        body: JSON.stringify({ adminEmail: 'admin@test.com' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('returns 400 when name is empty string', async () => {
      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets',
        body: JSON.stringify({ name: '   ', adminEmail: 'admin@test.com' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });

    it('returns 400 when adminEmail is missing', async () => {
      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets',
        body: JSON.stringify({ name: 'My Bracket' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });
  });

  describe('GET /brackets', () => {
    it('returns brackets for the current user', async () => {
      mockListAllBrackets.mockResolvedValueOnce([testBracket]);

      const event = makeEvent({ httpMethod: 'GET', path: '/brackets' });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.brackets).toHaveLength(1);
      expect(body.brackets[0].name).toBe('World Cup 2026');
      expect(mockListAllBrackets).toHaveBeenCalled();
    });
  });

  describe('GET /brackets/{bracketId}', () => {
    it('returns bracket details when found', async () => {
      mockGetBracket.mockResolvedValueOnce(testBracket);

      const event = makeEvent({
        httpMethod: 'GET',
        path: '/brackets/test-bracket-id',
        pathParameters: { bracketId: 'test-bracket-id' },
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.bracket.bracketId).toBe('test-bracket-id');
    });

    it('returns 404 when bracket not found', async () => {
      mockGetBracket.mockResolvedValueOnce(null);

      const event = makeEvent({
        httpMethod: 'GET',
        path: '/brackets/nonexistent',
        pathParameters: { bracketId: 'nonexistent' },
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(404);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.NOT_FOUND);
    });
  });

  describe('PUT /brackets/{bracketId}/config', () => {
    it('updates points config and returns 200', async () => {
      const newConfig = { ...DEFAULT_POINTS_CONFIG, correctResult: 10, correctGoalDiff: 10, correctScoreLine: 20 };
      mockUpdatePointsConfig.mockResolvedValueOnce(undefined);
      mockGetResults.mockResolvedValueOnce([]);
      mockGetBracket.mockResolvedValueOnce({ ...testBracket, pointsConfig: newConfig });

      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/config',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({ pointsConfig: newConfig }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.bracket.pointsConfig).toEqual(newConfig);
      expect(mockUpdatePointsConfig).toHaveBeenCalledWith('test-bracket-id', newConfig);
    });

    it('returns 400 for invalid points config (negative values)', async () => {
      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/config',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({ pointsConfig: { correctResult: -1, correctGoalDiff: 5, correctScoreLine: 10 } }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });

    it('returns 400 when pointsConfig is missing', async () => {
      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/config',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({}),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });

    it('recalculates leaderboard when results exist', async () => {
      const newConfig = { ...DEFAULT_POINTS_CONFIG, correctResult: 10, correctGoalDiff: 10, correctScoreLine: 20 };
      mockUpdatePointsConfig.mockResolvedValueOnce(undefined);

      const results: MatchResult[] = [
        { matchId: 1, team1Score: 2, team2Score: 1, outcome: 'team1_win', enteredBy: 'admin@test.com', enteredAt: '2025-06-12T00:00:00Z' },
      ];
      mockGetResults.mockResolvedValueOnce(results);

      const members: BracketMember[] = [
        { email: 'player@test.com', name: 'Player', role: 'participant', status: 'unpaid', joinedAt: '2025-01-01T00:00:00Z', bracketId: 'test-bracket-id' },
      ];
      mockListMembers.mockResolvedValueOnce(members);

      const predictions: Prediction[] = [
        { matchId: 1, team1Score: 2, team2Score: 1, predictedOutcome: 'team1_win', updatedAt: '2025-06-11T00:00:00Z' },
      ];
      mockGetPredictions.mockResolvedValueOnce(predictions);
      mockSaveLeaderboard.mockResolvedValueOnce(undefined);
      mockGetBracket.mockResolvedValueOnce({ ...testBracket, pointsConfig: newConfig });

      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/config',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({ pointsConfig: newConfig }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      expect(mockSaveLeaderboard).toHaveBeenCalledTimes(1);
      const savedEntries = mockSaveLeaderboard.mock.calls[0][1] as LeaderboardEntry[];
      expect(savedEntries).toHaveLength(1);
      // Exact score match: 10 + 10 + 20 = 40 points
      expect(savedEntries[0].totalPoints).toBe(40);
    });
  });

  describe('PUT /brackets/{bracketId}/lock', () => {
    it('locks a bracket and returns 200', async () => {
      mockUpdateLockState.mockResolvedValueOnce(undefined);
      mockGetBracket.mockResolvedValueOnce({ ...testBracket, locked: true, lockedAt: '2025-06-15T00:00:00Z' });

      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/lock',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({ locked: true }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.bracket.locked).toBe(true);
      expect(mockUpdateLockState).toHaveBeenCalledWith('test-bracket-id', true);
    });

    it('unlocks a bracket and returns 200', async () => {
      mockUpdateLockState.mockResolvedValueOnce(undefined);
      mockGetBracket.mockResolvedValueOnce({ ...testBracket, locked: false, lockedAt: null });

      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/lock',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({ locked: false }),
      });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.bracket.locked).toBe(false);
    });

    it('returns 400 when locked is not a boolean', async () => {
      const event = makeEvent({
        httpMethod: 'PUT',
        path: '/brackets/test-bracket-id/lock',
        pathParameters: { bracketId: 'test-bracket-id' },
        body: JSON.stringify({ locked: 'yes' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });
  });

  describe('Unknown routes', () => {
    it('returns 404 for unmatched routes', async () => {
      const event = makeEvent({ httpMethod: 'DELETE', path: '/brackets/unknown' });
      const result = await handler(event);
      expect(result.statusCode).toBe(404);
    });
  });
});
