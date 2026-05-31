import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode, DEFAULT_POINTS_CONFIG } from '@worldcup/shared';
import type { Bracket } from '@worldcup/shared';

const mockGetBracket = jest.fn();
jest.mock('../db/bracket-repo', () => ({
  getBracket: (...args: unknown[]) => mockGetBracket(...args),
}));

const mockAddMember = jest.fn();
const mockGetMember = jest.fn();
const mockListMembers = jest.fn();
const mockUpdateMemberStatus = jest.fn();
jest.mock('../db/member-repo', () => ({
  addMember: (...args: unknown[]) => mockAddMember(...args),
  getMember: (...args: unknown[]) => mockGetMember(...args),
  listMembers: (...args: unknown[]) => mockListMembers(...args),
  updateMemberStatus: (...args: unknown[]) => mockUpdateMemberStatus(...args),
}));

const mockSendEmail = jest.fn().mockResolvedValue({});
jest.mock('@aws-sdk/client-ses', () => ({
  SESClient: jest.fn().mockImplementation(() => ({ send: (...args: unknown[]) => mockSendEmail(...args) })),
  SendEmailCommand: jest.fn().mockImplementation((params: unknown) => params),
}));

jest.mock('@aws-sdk/client-cognito-identity-provider', () => ({
  CognitoIdentityProviderClient: jest.fn().mockImplementation(() => ({ send: jest.fn().mockResolvedValue({}) })),
  AdminCreateUserCommand: jest.fn().mockImplementation((params: unknown) => params),
  AdminGetUserCommand: jest.fn().mockImplementation((params: unknown) => params),
}));

const mockGetRequestContext = jest.fn();
jest.mock('../middleware/auth', () => ({
  withAuth: (handler: unknown) => handler,
  getRequestContext: (...args: unknown[]) => mockGetRequestContext(...args),
}));
jest.mock('../middleware/role-check', () => ({
  withRoleCheck: () => (handler: unknown) => handler,
}));

import { handler } from './invite.js';

function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET', path: '/', body: null, headers: {}, multiValueHeaders: {},
    isBase64Encoded: false, pathParameters: null, queryStringParameters: null,
    multiValueQueryStringParameters: null, stageVariables: null,
    requestContext: {} as APIGatewayProxyEvent['requestContext'], resource: '',
    ...overrides,
  };
}

const testBracket: Bracket = {
  bracketId: 'bracket-1', name: 'World Cup 2026', adminEmail: 'admin@test.com',
  locked: false, lockedAt: null,
  groupStageLocked: false, groupStageLockedAt: null,
  pointsConfig: { ...DEFAULT_POINTS_CONFIG },
  createdAt: '2025-01-01T00:00:00.000Z',
};

describe('Invite Lambda', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetRequestContext.mockReturnValue({ user: { email: 'admin@test.com', role: 'super_admin' } });
    delete process.env.DEV_MODE;
  });

  describe('POST /brackets/{bracketId}/invites', () => {
    it('creates invite and adds member with invited status', async () => {
      mockGetBracket.mockResolvedValueOnce(testBracket);
      mockGetMember.mockResolvedValueOnce(null);
      mockAddMember.mockResolvedValueOnce(undefined);

      const event = makeEvent({
        httpMethod: 'POST', path: '/brackets/bracket-1/invites',
        pathParameters: { bracketId: 'bracket-1' },
        body: JSON.stringify({ email: 'player@test.com' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(201);
      const body = JSON.parse(result.body);
      expect(body.email).toBe('player@test.com');
      expect(body.status).toBe('invited');
      expect(mockAddMember).toHaveBeenCalledWith('bracket-1', expect.objectContaining({
        email: 'player@test.com', role: 'participant', status: 'invited',
      }));
    });

    it('returns 409 when member already exists', async () => {
      mockGetBracket.mockResolvedValueOnce(testBracket);
      mockGetMember.mockResolvedValueOnce({ email: 'player@test.com' });

      const event = makeEvent({
        httpMethod: 'POST', path: '/brackets/bracket-1/invites',
        pathParameters: { bracketId: 'bracket-1' },
        body: JSON.stringify({ email: 'player@test.com' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(409);
    });

    it('returns 400 for invalid email', async () => {
      const event = makeEvent({
        httpMethod: 'POST', path: '/brackets/bracket-1/invites',
        pathParameters: { bracketId: 'bracket-1' },
        body: JSON.stringify({ email: 'not-an-email' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });
  });

  describe('GET /brackets/{bracketId}/participants', () => {
    it('returns participants list', async () => {
      mockListMembers.mockResolvedValueOnce([
        { email: 'player@test.com', name: 'Player', role: 'participant', status: 'unpaid' },
      ]);
      const event = makeEvent({
        httpMethod: 'GET', path: '/brackets/bracket-1/participants',
        pathParameters: { bracketId: 'bracket-1' },
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.participants).toHaveLength(1);
    });
  });

  describe('PUT status', () => {
    it('updates member status', async () => {
      mockUpdateMemberStatus.mockResolvedValueOnce(undefined);
      const event = makeEvent({
        httpMethod: 'PUT', path: '/brackets/bracket-1/participants/player@test.com/status',
        pathParameters: { bracketId: 'bracket-1', userId: 'player@test.com' },
        body: JSON.stringify({ status: 'accepted_paid' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(200);
      expect(mockUpdateMemberStatus).toHaveBeenCalledWith('bracket-1', 'player@test.com', 'accepted_paid');
    });

    it('returns 400 for invalid status', async () => {
      const event = makeEvent({
        httpMethod: 'PUT', path: '/brackets/bracket-1/participants/player@test.com/status',
        pathParameters: { bracketId: 'bracket-1', userId: 'player@test.com' },
        body: JSON.stringify({ status: 'invalid' }),
      });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
    });
  });
});
