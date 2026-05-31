import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { withErrorHandler, AppError } from '../middleware/error-handler.js';
import { withAuth, getRequestContext } from '../middleware/auth.js';
import { getUserByEmail, createUser } from '../db/user-repo.js';
import { hasBracketMembership } from '../db/member-repo.js';
import { ErrorCode } from '@worldcup/shared';
import type { User } from '@worldcup/shared';

const COGNITO_DOMAIN = process.env.COGNITO_DOMAIN ?? '';
const COGNITO_CLIENT_ID = process.env.COGNITO_CLIENT_ID ?? '';
const COGNITO_CLIENT_SECRET = process.env.COGNITO_CLIENT_SECRET ?? '';
const COGNITO_REDIRECT_URI = process.env.COGNITO_REDIRECT_URI ?? '';

interface CognitoTokenResponse {
  id_token: string;
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
}

interface IdTokenPayload {
  email: string;
  name?: string;
  picture?: string;
}

/** Decode a JWT payload without verification (Cognito already issued it). */
function decodeIdToken(idToken: string): IdTokenPayload {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new AppError(ErrorCode.AUTH_ERROR, 'Invalid ID token format.');
  }
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));
  if (!payload.email) {
    throw new AppError(ErrorCode.AUTH_ERROR, 'ID token does not contain an email claim.');
  }
  return {
    email: payload.email,
    name: payload.name ?? payload.email,
    picture: payload.picture ?? '',
  };
}

/** Exchange an OAuth authorization code for Cognito tokens. */
async function exchangeCodeForTokens(code: string): Promise<CognitoTokenResponse> {
  const tokenUrl = `${COGNITO_DOMAIN}/oauth2/token`;
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: COGNITO_CLIENT_ID,
    redirect_uri: COGNITO_REDIRECT_URI,
    code,
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
  };

  // Use Basic auth if client secret is configured
  if (COGNITO_CLIENT_SECRET) {
    const credentials = Buffer.from(`${COGNITO_CLIENT_ID}:${COGNITO_CLIENT_SECRET}`).toString('base64');
    headers['Authorization'] = `Basic ${credentials}`;
  }

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers,
    body: params.toString(),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error('Cognito token exchange failed:', response.status, errorBody);
    throw new AppError(ErrorCode.AUTH_ERROR, 'Failed to exchange authorization code for tokens.');
  }

  return response.json() as Promise<CognitoTokenResponse>;
}

function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/**
 * POST /auth/google
 * Exchange a Google OAuth authorization code via Cognito for tokens.
 * Look up user by email; create if pending invite exists; deny if no invite.
 */
async function handleGoogleAuth(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const body = event.body ? JSON.parse(event.body) : {};
  const { code } = body;

  if (!code || typeof code !== 'string') {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing required field: code');
  }

  // Exchange authorization code for Cognito tokens
  const tokens = await exchangeCodeForTokens(code);

  // Decode the ID token to extract user info
  const { email, name, picture } = decodeIdToken(tokens.id_token);

  // Look up existing user
  const existingUser = await getUserByEmail(email);

  if (existingUser) {
    return jsonResponse(200, {
      tokens: {
        idToken: tokens.id_token,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresIn: tokens.expires_in,
      },
      user: existingUser,
    });
  }

  // User doesn't exist — check they've been added to at least one bracket
  const isMember = await hasBracketMembership(email);

  if (!isMember) {
    throw new AppError(ErrorCode.AUTH_ERROR, 'Access denied. Ask a bracket admin to add you before signing in.');
  }

  // Create new user as participant
  const newUser: User = {
    email,
    name: name ?? email,
    picture: picture ?? '',
    role: 'participant',
    createdAt: new Date().toISOString(),
  };

  await createUser(newUser);

  return jsonResponse(200, {
    tokens: {
      idToken: tokens.id_token,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
    },
    user: newUser,
  });
}

/**
 * GET /auth/me
 * Return the current authenticated user's profile.
 */
const handleMe = withAuth(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const { user } = getRequestContext(event);
  return jsonResponse(200, { user });
});

/**
 * Main Lambda handler — routes based on httpMethod + path.
 */
const router = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const method = event.httpMethod;
  const path = event.path;

  if (method === 'POST' && path === '/auth/google') {
    return handleGoogleAuth(event);
  }

  if (method === 'GET' && path === '/auth/me') {
    return handleMe(event);
  }

  return jsonResponse(404, {
    error: { code: ErrorCode.NOT_FOUND, message: `Route not found: ${method} ${path}` },
  });
};

export const handler = withErrorHandler(router);
