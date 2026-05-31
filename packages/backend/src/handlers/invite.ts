import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { withErrorHandler, AppError } from '../middleware/error-handler.js';
import { withAuth } from '../middleware/auth.js';
import { withRoleCheck } from '../middleware/role-check.js';
import { getBracket } from '../db/bracket-repo.js';
import { addMember, getMember, listMembers, updateMemberStatus } from '../db/member-repo.js';
import { createUser, getUserByEmail } from '../db/user-repo.js';
import { CognitoIdentityProviderClient, AdminCreateUserCommand, AdminGetUserCommand } from '@aws-sdk/client-cognito-identity-provider';
import { ErrorCode } from '@worldcup/shared';
import type { MemberStatus } from '../../../shared/src/types.js';

const cognitoClient = new CognitoIdentityProviderClient({});
const COGNITO_USER_POOL_ID = process.env.COGNITO_USER_POOL_ID ?? '';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResult {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

/**
 * POST /brackets/{bracketId}/invites
 * Add a participant — creates a BracketMember with status 'unpaid'.
 */
const handleCreateInvite = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId.');

    const body = event.body ? JSON.parse(event.body) : {};
    const { email } = body;

    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'A valid email address is required.');
    }

    const bracket = await getBracket(bracketId);
    if (!bracket) throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);

    const existing = await getMember(bracketId, email);
    if (existing) {
      throw new AppError(ErrorCode.CONFLICT, `${email} is already a member of this bracket.`);
    }

    const now = new Date().toISOString();

    await addMember(bracketId, {
      email,
      name: email,
      role: 'participant',
      status: 'unpaid',
      joinedAt: now,
    });

    if (process.env.DEV_MODE) {
      const existingUser = await getUserByEmail(email);
      if (!existingUser) {
        await createUser({
          email,
          name: email.split('@')[0],
          picture: '',
          role: 'participant',
          createdAt: now,
        });
      }
    } else {
      // Create Cognito user so they can sign in via email OTP or Google
      try {
        await cognitoClient.send(new AdminGetUserCommand({
          UserPoolId: COGNITO_USER_POOL_ID,
          Username: email,
        }));
      } catch (err: unknown) {
        if ((err as { name?: string }).name === 'UserNotFoundException') {
          await cognitoClient.send(new AdminCreateUserCommand({
            UserPoolId: COGNITO_USER_POOL_ID,
            Username: email,
            UserAttributes: [
              { Name: 'email', Value: email },
              { Name: 'email_verified', Value: 'true' },
            ],
            MessageAction: 'SUPPRESS',
          }));
        } else {
          throw err;
        }
      }
    }

    return jsonResponse(201, { email, status: 'unpaid' });
  }),
);

/**
 * GET /brackets/{bracketId}/participants
 * List all members (invited + accepted) with status.
 */
const handleListParticipants = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId.');
    const participants = await listMembers(bracketId);
    return jsonResponse(200, { participants });
  }),
);

/**
 * PUT /brackets/{bracketId}/participants/{userId}/status
 * Update member status (e.g., mark as paid).
 */
const handleUpdateStatus = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    const userId = event.pathParameters?.userId;
    if (!bracketId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId.');
    if (!userId) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing userId.');
    console.log("fusdhkjsdhfdsfjsdfsdafjkdshfdsjfdsfhdsfjdjhfa");
    const body = event.body ? JSON.parse(event.body) : {};
    const { status } = body;

    const validStatuses: MemberStatus[] = ['unpaid', 'paid'];
    if (!validStatuses.includes(status)) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `status must be one of: ${validStatuses.join(', ')}`);
    }

    await updateMemberStatus(bracketId, decodeURIComponent(userId), status);
    return jsonResponse(200, { bracketId, userId, status });
  }),
);

const router = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const method = event.httpMethod;
  const path = event.path;
  const bracketId = event.pathParameters?.bracketId;
  const userId = event.pathParameters?.userId;

  if (method === 'POST' && bracketId && path === `/brackets/${bracketId}/invites`) return handleCreateInvite(event);
  if (method === 'GET' && bracketId && path === `/brackets/${bracketId}/participants`) return handleListParticipants(event);
  if (method === 'PUT' && bracketId && userId && path.endsWith('/payment')) return handleUpdateStatus(event);
  if (method === 'PUT' && bracketId && userId && path.endsWith('/status')) return handleUpdateStatus(event);

  return jsonResponse(404, { error: { code: ErrorCode.NOT_FOUND, message: `Route not found: ${method} ${path}` } });
};

export const handler = withErrorHandler(router);
