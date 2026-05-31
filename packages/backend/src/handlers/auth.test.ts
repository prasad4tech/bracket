import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode } from '@worldcup/shared';
import type { User } from '@worldcup/shared';

// --- Mocks ---
const mockGetUserByEmail = jest.fn();
const mockCreateUser = jest.fn();
jest.mock('../db/user-repo', () => ({
  getUserByEmail: (...args: unknown[]) => mockGetUserByEmail(...args),
  createUser: (...args: unknown[]) => mockCreateUser(...args),
}));

const mockGetPendingInvitesByEmail = jest.fn();
jest.mock('../db/invite-repo', () => ({
  getPendingInvitesByEmail: (...args: unknown[]) => mockGetPendingInvitesByEmail(...args),
}));

// Mock global fetch for Cognito token exchange
const mockFetch = jest.fn();
(global as unknown as { fetch: jest.Mock }).fetch = mockFetch;

// Mock auth middleware
const mockGetRequestContext = jest.fn();
jest.mock('../middleware/auth', () => ({
  withAuth: (handler: unknown) => handler,
  getRequestContext: (...args: unknown[]) => mockGetRequestContext(...args),
}));

import { handler } from './auth.js';

// --- Helpers ---
function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'POST',
    path: '/auth/google',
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

/** Build a fake JWT with the given payload */
function fakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.fakesig`;
}

function makeCognitoResponse(email: string, name = 'Test User', picture = 'https://pic.test/photo.jpg') {
  const idToken = fakeJwt({ email, name, picture });
  return {
    ok: true,
    json: async () => ({
      id_token: idToken,
      access_token: 'access-tok',
      refresh_token: 'refresh-tok',
      token_type: 'Bearer',
      expires_in: 3600,
    }),
    text: async () => '',
  };
}

const testUser: User = {
  email: 'existing@test.com',
  name: 'Existing User',
  picture: 'https://pic.test/existing.jpg',
  role: 'participant',
  createdAt: '2025-01-01T00:00:00.000Z',
};

describe('Auth Lambda', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.COGNITO_DOMAIN = 'https://cognito.example.com';
    process.env.COGNITO_CLIENT_ID = 'test-client-id';
    process.env.COGNITO_CLIENT_SECRET = '';
    process.env.COGNITO_REDIRECT_URI = 'https://app.example.com/callback';
  });

  describe('POST /auth/google', () => {
    it('returns 400 when code is missing', async () => {
      const event = makeEvent({ body: JSON.stringify({}) });
      const result = await handler(event);
      expect(result.statusCode).toBe(400);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('returns 401 when Cognito token exchange fails', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: async () => 'invalid_grant',
      });
      const event = makeEvent({ body: JSON.stringify({ code: 'bad-code' }) });
      const result = await handler(event);
      expect(result.statusCode).toBe(401);
    });

    it('returns tokens and user for existing user', async () => {
      mockFetch.mockResolvedValueOnce(makeCognitoResponse('existing@test.com'));
      mockGetUserByEmail.mockResolvedValueOnce(testUser);

      const event = makeEvent({ body: JSON.stringify({ code: 'valid-code' }) });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.user.email).toBe('existing@test.com');
      expect(body.tokens.accessToken).toBe('access-tok');
      expect(mockCreateUser).not.toHaveBeenCalled();
    });

    it('creates user when pending invite exists', async () => {
      mockFetch.mockResolvedValueOnce(makeCognitoResponse('new@test.com', 'New User'));
      mockGetUserByEmail.mockResolvedValueOnce(null);
      mockGetPendingInvitesByEmail.mockResolvedValueOnce([
        { email: 'new@test.com', token: 'tok-1', status: 'pending', bracketId: 'b1', bracketName: 'Test', createdAt: '2025-01-01T00:00:00.000Z' },
      ]);
      mockCreateUser.mockResolvedValueOnce(undefined);

      const event = makeEvent({ body: JSON.stringify({ code: 'valid-code' }) });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.user.email).toBe('new@test.com');
      expect(body.user.role).toBe('participant');
      expect(mockCreateUser).toHaveBeenCalledTimes(1);
      expect(mockCreateUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@test.com', role: 'participant' })
      );
    });

    it('denies access when no pending invite exists', async () => {
      mockFetch.mockResolvedValueOnce(makeCognitoResponse('stranger@test.com'));
      mockGetUserByEmail.mockResolvedValueOnce(null);
      mockGetPendingInvitesByEmail.mockResolvedValueOnce([]);

      const event = makeEvent({ body: JSON.stringify({ code: 'valid-code' }) });
      const result = await handler(event);

      expect(result.statusCode).toBe(401);
      const body = JSON.parse(result.body);
      expect(body.error.code).toBe(ErrorCode.AUTH_ERROR);
      expect(body.error.message).toContain('invited');
    });
  });

  describe('GET /auth/me', () => {
    it('returns current user profile', async () => {
      mockGetRequestContext.mockReturnValueOnce({ user: testUser });

      const event = makeEvent({ httpMethod: 'GET', path: '/auth/me' });
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      const body = JSON.parse(result.body);
      expect(body.user).toEqual(testUser);
    });
  });

  describe('Unknown routes', () => {
    it('returns 404 for unmatched routes', async () => {
      const event = makeEvent({ httpMethod: 'DELETE', path: '/auth/unknown' });
      const result = await handler(event);
      expect(result.statusCode).toBe(404);
    });
  });
});
