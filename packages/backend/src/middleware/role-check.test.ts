import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode } from '@worldcup/shared';
import type { User, BracketMember } from '@worldcup/shared';

// Mock member-repo
const mockGetMember = jest.fn();
jest.mock('../db/member-repo', () => ({
  getMember: (...args: unknown[]) => mockGetMember(...args),
}));

import { withRoleCheck } from './role-check.js';
import { setRequestContext, getRequestContext } from './auth.js';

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

function makeUser(role: User['role']): User {
  return {
    email: 'user@example.com',
    name: 'Test',
    picture: '',
    role,
    createdAt: '2025-01-01T00:00:00Z',
  };
}

const bracketMember: BracketMember = {
  email: 'user@example.com',
  name: 'Test',
  role: 'bracket_admin',
  status: 'unpaid',
  joinedAt: '2025-01-01T00:00:00Z',
  bracketId: 'bracket-1',
};

describe('withRoleCheck', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('super_admin role', () => {
    it('allows super_admin users', async () => {
      const event = makeEvent();
      setRequestContext(event, { user: makeUser('super_admin') });

      const inner = jest.fn(async () => ({ statusCode: 200, body: '{}' }));
      const handler = withRoleCheck('super_admin')(inner);
      const result = await handler(event);

      expect(result.statusCode).toBe(200);
      expect(inner).toHaveBeenCalled();
    });

    it('rejects non-super_admin users', async () => {
      const event = makeEvent();
      setRequestContext(event, { user: makeUser('bracket_admin') });

      const inner = jest.fn();
      const handler = withRoleCheck('super_admin')(inner);

      await expect(handler(event)).rejects.toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
      expect(inner).not.toHaveBeenCalled();
    });

    it('rejects participants', async () => {
      const event = makeEvent();
      setRequestContext(event, { user: makeUser('participant') });

      const inner = jest.fn();
      const handler = withRoleCheck('super_admin')(inner);

      await expect(handler(event)).rejects.toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    });
  });

  describe('admin role', () => {
    it('allows super_admin without membership lookup', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('super_admin') });
      mockGetMember.mockResolvedValue(null);

      const inner = jest.fn(async () => ({ statusCode: 200, body: '{}' }));
      const handler = withRoleCheck('admin')(inner);
      await handler(event);

      expect(inner).toHaveBeenCalled();
    });

    it('allows bracket_admin member', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('bracket_admin') });
      mockGetMember.mockResolvedValue(bracketMember);

      const inner = jest.fn(async () => ({ statusCode: 200, body: '{}' }));
      const handler = withRoleCheck('admin')(inner);
      await handler(event);

      expect(inner).toHaveBeenCalled();
    });

    it('rejects participant member', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('participant') });
      mockGetMember.mockResolvedValue({ ...bracketMember, role: 'participant' });

      const inner = jest.fn();
      const handler = withRoleCheck('admin')(inner);

      await expect(handler(event)).rejects.toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    });

    it('rejects non-member', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('bracket_admin') });
      mockGetMember.mockResolvedValue(null);

      const inner = jest.fn();
      const handler = withRoleCheck('admin')(inner);

      await expect(handler(event)).rejects.toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    });
  });

  describe('member role', () => {
    it('allows any bracket member', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('participant') });
      mockGetMember.mockResolvedValue({ ...bracketMember, role: 'participant' });

      const inner = jest.fn(async () => ({ statusCode: 200, body: '{}' }));
      const handler = withRoleCheck('member')(inner);
      await handler(event);

      expect(inner).toHaveBeenCalled();
    });

    it('allows super_admin even without membership', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('super_admin') });
      mockGetMember.mockResolvedValue(null);

      const inner = jest.fn(async () => ({ statusCode: 200, body: '{}' }));
      const handler = withRoleCheck('member')(inner);
      await handler(event);

      expect(inner).toHaveBeenCalled();
    });

    it('rejects non-member participant', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('participant') });
      mockGetMember.mockResolvedValue(null);

      const inner = jest.fn();
      const handler = withRoleCheck('member')(inner);

      await expect(handler(event)).rejects.toMatchObject({
        code: ErrorCode.FORBIDDEN,
      });
    });

    it('attaches bracket membership to context', async () => {
      const event = makeEvent({ pathParameters: { bracketId: 'bracket-1' } });
      setRequestContext(event, { user: makeUser('participant') });
      mockGetMember.mockResolvedValue({ ...bracketMember, role: 'participant' });

      let capturedCtx: any;
      const inner = jest.fn(async (e: APIGatewayProxyEvent) => {
        capturedCtx = getRequestContext(e);
        return { statusCode: 200, body: '{}' };
      });

      const handler = withRoleCheck('member')(inner);
      await handler(event);

      expect(capturedCtx.bracketMembership).toEqual({ ...bracketMember, role: 'participant' });
    });
  });
});
