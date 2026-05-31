import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { getUserByEmail } from '../db/user-repo.js';
import { AppError } from './error-handler.js';
import { ErrorCode } from '@worldcup/shared';
import type { User } from '@worldcup/shared';
import type { LambdaHandler } from './error-handler.js';

/** Authenticated request context passed to downstream handlers */
export interface RequestContext {
  user: User;
  bracketMembership?: import('@worldcup/shared').BracketMember | null;
}

/** Map from event to its attached request context */
const contextMap = new WeakMap<APIGatewayProxyEvent, RequestContext>();

/** Retrieve the request context attached to an event */
export function getRequestContext(event: APIGatewayProxyEvent): RequestContext {
  const ctx = contextMap.get(event);
  if (!ctx) {
    throw new AppError(ErrorCode.AUTH_ERROR, 'Request context not available. Authentication required.');
  }
  return ctx;
}

/** Attach a request context to an event */
export function setRequestContext(event: APIGatewayProxyEvent, ctx: RequestContext): void {
  contextMap.set(event, ctx);
}

export type AuthenticatedHandler = (
  event: APIGatewayProxyEvent,
) => Promise<APIGatewayProxyResult>;

let verifier: ReturnType<typeof CognitoJwtVerifier.create> | null = null;

function getVerifier() {
  if (!verifier) {
    verifier = CognitoJwtVerifier.create({
      userPoolId: process.env.COGNITO_USER_POOL_ID ?? '',
      clientId: process.env.COGNITO_CLIENT_ID ?? '',
      tokenUse: 'id',
    });
  }
  return verifier;
}

/**
 * In dev mode (DEV_AUTH_EMAIL set), skip JWT verification and use a
 * local user looked up by that email. If the user doesn't exist in
 * DynamoDB, auto-create a super_admin account for convenience.
 */
async function devAuth(event: APIGatewayProxyEvent, handler: LambdaHandler): Promise<APIGatewayProxyResult> {
  // Allow switching users via X-Dev-User header, fall back to DEV_AUTH_EMAIL
  const email = event.headers?.['x-dev-user'] ?? event.headers?.['X-Dev-User'] ?? process.env.DEV_AUTH_EMAIL!;
  let user = await getUserByEmail(email);

  if (!user) {
    // Auto-create a super_admin user for the default dev email
    const { createUser } = await import('../db/user-repo.js');
    user = {
      email,
      name: email.split('@')[0],
      picture: '',
      role: email === process.env.DEV_AUTH_EMAIL ? 'super_admin' : 'participant',
      createdAt: new Date().toISOString(),
    };
    await createUser(user);
    console.log(`[dev-auth] Created dev user: ${email} (${user.role})`);
  }

  setRequestContext(event, { user });
  return handler(event);
}

/**
 * Auth middleware that extracts and verifies a Cognito JWT from the
 * Authorization header, looks up the user, and attaches them to the
 * request context before calling the inner handler.
 *
 * When DEV_AUTH_EMAIL is set, skips JWT verification entirely and
 * uses that email as the authenticated user (for local development).
 */
export function withAuth(handler: LambdaHandler): LambdaHandler {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    // Dev bypass: skip JWT verification when DEV_AUTH_EMAIL is set
    if (process.env.DEV_AUTH_EMAIL) {
      return devAuth(event, handler);
    }

    const authHeader = event.headers?.Authorization ?? event.headers?.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(ErrorCode.AUTH_ERROR, 'Missing or invalid Authorization header.');
    }

    const token = authHeader.slice(7);

    let email: string;
    try {
      const payload = await getVerifier().verify(token);
      email = (payload.email as string) ?? '';
    } catch {
      throw new AppError(ErrorCode.AUTH_ERROR, 'Invalid or expired token.');
    }

    if (!email) {
      throw new AppError(ErrorCode.AUTH_ERROR, 'Token does not contain an email claim.');
    }

    const user = await getUserByEmail(email);
    if (!user) {
      throw new AppError(ErrorCode.AUTH_ERROR, 'User not found.');
    }

    setRequestContext(event, { user });

    return handler(event);
  };
}
