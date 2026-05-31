import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode } from '@worldcup/shared';
import type { User } from '@worldcup/shared';

// Mock aws-jwt-verify before importing auth module
const mockVerify = jest.fn();
jest.mock('aws-jwt-verify', () => ({
  CognitoJwtVerifier: {
    create: () => ({ verify: mockVerify }),
  },
}));

// Mock user-repo
const mockGetUserByEmail = jest.fn();
jest.mock('../db/user-repo', () => ({
  getUserByEmail: (...args: unknown[]) => mockGetUserByEmail(...args),
}));

import { withAuth, getRequestContext } from './auth.js';

function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET',
    path: '/',
    headers: {},
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: null,
    stageVariables: null,
    requestContext: {} as any,
    body: null,
    isBase64Encoded: false,
    resource: '',
    ...overrides,
  };
}

const testUser: User = {
  email: 'test@example.com',
  name: 'Test User',
  picture: 'https://example.com/pic.jpg',
  role: 'participant',
  createdAt: '2025-01-01T00:00:00Z',
};

describe('withAuth', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('throws AUTH_ERROR when Authorization header is missing', async () => {
    const inner = jest.fn();
    const handler = withAuth(inner);

    await expect(handler(makeEvent())).rejects.toMatchObject({
      code: ErrorCode.AUTH_ERROR,
      message: expect.stringContaining('Missing'),
    });
    expect(inner).not.toHaveBeenCalled();
  });

  it('throws AUTH_ERROR when Authorization header is not Bearer', async () => {
    const inner = jest.fn();
    const handler = withAuth(inner);

    await expect(
      handler(makeEvent({ headers: { Authorization: 'Basic abc' } })),
    ).rejects.toMatchObject({ code: ErrorCode.AUTH_ERROR });
  });

  it('throws AUTH_ERROR when token verification fails', async () => {
    mockVerify.mockRejectedValue(new Error('Invalid token'));
    const inner = jest.fn();
    const handler = withAuth(inner);

    await expect(
      handler(makeEvent({ headers: { Authorization: 'Bearer bad-token' } })),
    ).rejects.toMatchObject({
      code: ErrorCode.AUTH_ERROR,
      message: expect.stringContaining('Invalid or expired'),
    });
  });

  it('throws AUTH_ERROR when user is not found in DB', async () => {
    mockVerify.mockResolvedValue({ email: 'unknown@example.com' });
    mockGetUserByEmail.mockResolvedValue(null);
    const inner = jest.fn();
    const handler = withAuth(inner);

    await expect(
      handler(makeEvent({ headers: { Authorization: 'Bearer valid-token' } })),
    ).rejects.toMatchObject({
      code: ErrorCode.AUTH_ERROR,
      message: expect.stringContaining('User not found'),
    });
  });

  it('attaches user to request context on success', async () => {
    mockVerify.mockResolvedValue({ email: 'test@example.com' });
    mockGetUserByEmail.mockResolvedValue(testUser);

    let capturedCtx: any;
    const inner = jest.fn(async (event: APIGatewayProxyEvent) => {
      capturedCtx = getRequestContext(event);
      return { statusCode: 200, body: '{}' };
    });

    const handler = withAuth(inner);
    const event = makeEvent({ headers: { Authorization: 'Bearer valid-token' } });
    await handler(event);

    expect(inner).toHaveBeenCalledTimes(1);
    expect(capturedCtx.user).toEqual(testUser);
  });

  it('handles lowercase authorization header', async () => {
    mockVerify.mockResolvedValue({ email: 'test@example.com' });
    mockGetUserByEmail.mockResolvedValue(testUser);

    const inner = jest.fn(async () => ({ statusCode: 200, body: '{}' }));
    const handler = withAuth(inner);
    const event = makeEvent({ headers: { authorization: 'Bearer valid-token' } });
    await handler(event);

    expect(inner).toHaveBeenCalledTimes(1);
  });
});
