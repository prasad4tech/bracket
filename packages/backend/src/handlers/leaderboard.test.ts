import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode, DEFAULT_POINTS_CONFIG } from '@worldcup/shared';
import type { Bracket, MatchResult, Prediction, BracketMember, LeaderboardEntry } from '@worldcup/shared';

// --- Mocks ---
const mockGetBracket = jest.fn();
jest.mock('../db/bracket-repo', () => ({
  getBracket: (...args: unknown[]) => mockGetBracket(...args),
}));

const mockListMembers = jest.fn();
jest.mock('../db/member-repo', () => ({
  listMembers: (...args: unknown[]) => mockListMembers(...args),
}));

const mockGetPredictions = jest.fn();
jest.mock('../db/prediction-repo', () => ({
  getPredictions: (...args: unknown[]) => mockGetPredictions(...args),
}));

const mockSaveResult = jest.fn();
const mockGetResults = jest.fn();
jest.mock('../db/result-repo', () => ({
  saveResult: (...args: unknown[]) => mockSaveResult(...args),
  getResults: (...args: unknown[]) => mockGetResults(...args),
}));

const mockGetLeaderboard = jest.fn();
const mockSaveLeaderboard = jest.fn();
jest.mock('../db/leaderboard-repo', () => ({
  getLeaderboard: (...args: unknown[]) => mockGetLeaderboard(...args),
  saveLeaderboard: (...args: unknown[]) => mockSaveLeaderboard(...args),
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

import { handler } from './leaderboard.js';

// --- Helpers ---
function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET',
    path: '/brackets/test-bracket-id/leaderboard',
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

const adminUser = {
  email: 'admin@test.com',
  name: 'Admin',
  picture: '',
  role: 'bracket_admin' as const,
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

const testMembers: BracketMember[] = [
  { email: 'player1@test.com', name: 'Player 1', role: 'participant', status: 'paid', joinedAt: '2025-01-01T00:00:00Z', bracketId: 'test-bracket-id' },
  { email: 'player2@test.com', name: 'Player 2', role: 'participant', status: 'unpaid', joinedAt: '2025-01-02T00:00:00Z', bracketId: 'test-bracket-id' },
];

describe('Leaderboard Lambda', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetRequestContext.mockReturnValue({ user: adminUser });
  });

  describe('POST /brackets/{bracketId}/results/{matchId}', () => {
    it('saves result, rebuilds leaderboard, and returns 200', async () => {
      mockGetBracket.mockResolvedValueOnce(testBracket);
      mockSaveResult.mockResolvedValueOnce(undefined);
      mockListMembers.mockResolvedValueOnce(testMembers);

      const savedResult: MatchResult = {
        matchId: 1, team1Score: 2, team2Score: 1, outcome: 'team1_win',
        enteredBy: 'admin@test.com', enteredAt: '2025-06-12T00:00:00Z',
      };
      mockGetResults.mockResolvedValueOnce([savedResult]);

      // Player 1 predicted exact score
      mockGetPredictions
        .mockResolvedValueOnce([
          { matchId: 1, team1Score: 2, team2Score: 1, predictedOutcome: 'team1_win', updatedAt: '2025-06-11T00:00:00Z' },
        ] as Prediction[])
        // Player 2 predicted wrong outcome
        .mockResolvedValueOnce([
          { matchId: 1, team1Score: 0, team2Score: 1, predictedOutcome: 'team2_win', updatedAt: '2025-06-11T00:00:00Z' },
        ] as Prediction[]);

      mockSaveLeaderboard.mockResolvedValueOnce(undefined);

      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets/test-bracket-id/results/1',
        pathParameters: { bracketId: 'test-bracket-id', matchId: '1' },
        body: JSON.stringify({ team1Score: 2, team2Score: 1 }),
      });
      const response = await handler(event);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.result.matchId).toBe(1);
      expect(body.result.outcome).toBe('team1_win');
      expect(mockSaveResult).toHaveBeenCalledTimes(1);
      expect(mockSaveLeaderboard).toHaveBeenCalledTimes(1);

      const savedEntries = mockSaveLeaderboard.mock.calls[0][1] as LeaderboardEntry[];
      expect(savedEntries).toHaveLength(2);
      // Player 1: exact score = 5 + 5 + 10 = 20
      const player1 = savedEntries.find(e => e.email === 'player1@test.com');
      expect(player1?.totalPoints).toBe(20);
      // Player 2: wrong outcome = 0
      const player2 = savedEntries.find(e => e.email === 'player2@test.com');
      expect(player2?.totalPoints).toBe(0);
    });

    it('returns 400 for negative scores', async () => {
      mockGetBracket.mockResolvedValueOnce(testBracket);

      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets/test-bracket-id/results/1',
        pathParameters: { bracketId: 'test-bracket-id', matchId: '1' },
        body: JSON.stringify({ team1Score: -1, team2Score: 0 }),
      });
      const response = await handler(event);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('returns 400 for invalid matchId', async () => {
      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets/test-bracket-id/results/999',
        pathParameters: { bracketId: 'test-bracket-id', matchId: '999' },
        body: JSON.stringify({ team1Score: 1, team2Score: 0 }),
      });
      const response = await handler(event);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('returns 404 when bracket not found', async () => {
      mockGetBracket.mockResolvedValueOnce(null);

      const event = makeEvent({
        httpMethod: 'POST',
        path: '/brackets/test-bracket-id/results/1',
        pathParameters: { bracketId: 'test-bracket-id', matchId: '1' },
        body: JSON.stringify({ team1Score: 1, team2Score: 0 }),
      });
      const response = await handler(event);

      expect(response.statusCode).toBe(404);
    });
  });

  describe('GET /brackets/{bracketId}/leaderboard', () => {
    it('returns leaderboard with Cache-Control header', async () => {
      const leaderboard: LeaderboardEntry[] = [
        { email: 'player1@test.com', name: 'Player 1', totalPoints: 20, correctResults: 1, correctGoalDiffs: 1, correctScoreLines: 1, correctPenaltyWinners: 0, correctPenaltyGoalDiffs: 0, correctPenaltyScoreLines: 0, rank: 1 },
        { email: 'player2@test.com', name: 'Player 2', totalPoints: 5, correctResults: 1, correctGoalDiffs: 0, correctScoreLines: 0, correctPenaltyWinners: 0, correctPenaltyGoalDiffs: 0, correctPenaltyScoreLines: 0, rank: 2 },
      ];
      mockGetLeaderboard.mockResolvedValueOnce(leaderboard);

      const event = makeEvent();
      const response = await handler(event);

      expect(response.statusCode).toBe(200);
      expect(response.headers?.['Cache-Control']).toBe('no-cache');
      const body = JSON.parse(response.body);
      expect(body.leaderboard).toHaveLength(2);
      expect(body.leaderboard[0].rank).toBe(1);
      expect(mockGetLeaderboard).toHaveBeenCalledWith('test-bracket-id');
    });

    it('returns empty leaderboard when no entries exist', async () => {
      mockGetLeaderboard.mockResolvedValueOnce([]);

      const event = makeEvent();
      const response = await handler(event);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.leaderboard).toHaveLength(0);
    });
  });

  describe('GET /brackets/{bracketId}/matches', () => {
    it('returns matches with results merged', async () => {
      const results: MatchResult[] = [
        { matchId: 1, team1Score: 2, team2Score: 1, outcome: 'team1_win', enteredBy: 'admin@test.com', enteredAt: '2025-06-12T00:00:00Z' },
      ];
      mockGetResults.mockResolvedValueOnce(results);

      const event = makeEvent({
        path: '/brackets/test-bracket-id/matches',
      });
      const response = await handler(event);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.matches).toBeDefined();
      expect(body.matches.length).toBe(104);
      // First match should have a result
      const match1 = body.matches.find((m: { matchId: number }) => m.matchId === 1);
      expect(match1.result).not.toBeNull();
      expect(match1.result.team1Score).toBe(2);
      // A match without a result should have null
      const match2 = body.matches.find((m: { matchId: number }) => m.matchId === 2);
      expect(match2.result).toBeNull();
    });

    it('returns matches with no results when none entered', async () => {
      mockGetResults.mockResolvedValueOnce([]);

      const event = makeEvent({
        path: '/brackets/test-bracket-id/matches',
      });
      const response = await handler(event);

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.matches.length).toBe(104);
      expect(body.matches.every((m: { result: unknown }) => m.result === null)).toBe(true);
    });
  });

  describe('Unknown routes', () => {
    it('returns 404 for unmatched routes', async () => {
      const event = makeEvent({
        httpMethod: 'DELETE',
        path: '/brackets/test-bracket-id/leaderboard',
      });
      const response = await handler(event);
      expect(response.statusCode).toBe(404);
    });
  });
});
