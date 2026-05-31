import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { withErrorHandler, AppError } from '../middleware/error-handler.js';
import { withAuth, getRequestContext } from '../middleware/auth.js';
import { withRoleCheck } from '../middleware/role-check.js';
import { createBracket, getBracket, listBracketsForUser, listAllBrackets, updatePointsConfig, updateLockState, updateGroupStageLockState, deleteBracket } from '../db/bracket-repo.js';
import { addMember, listMembers } from '../db/member-repo.js';
import { createUser, getUserByEmail } from '../db/user-repo.js';
import { getResults } from '../db/result-repo.js';
import { validatePointsConfig } from '../logic/config-validation.js';
import { rebuildLeaderboard } from '../logic/leaderboard-rebuild.js';
import { ErrorCode, DEFAULT_POINTS_CONFIG } from '@worldcup/shared';
import type { Bracket } from '@worldcup/shared';
import { canAdminBracket } from '../logic/authorization.js';
import { randomUUID } from 'crypto';

function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/**
 * POST /brackets
 * Create a new bracket (super_admin only).
 * Initializes with 104 match slots and default points config.
 */
const handleCreateBracket = withAuth(
  withRoleCheck('super_admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const body = event.body ? JSON.parse(event.body) : {};
    const { name, adminEmail } = body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Bracket name is required and must be non-empty.');
    }

    if (!adminEmail || typeof adminEmail !== 'string') {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Admin email is required.');
    }

    const bracketId = randomUUID();
    const now = new Date().toISOString();

    const bracket: Bracket = {
      bracketId,
      name: name.trim(),
      adminEmail,
      locked: false,
      lockedAt: null,
      groupStageLocked: false,
      groupStageLockedAt: null,
      pointsConfig: { ...DEFAULT_POINTS_CONFIG },
      createdAt: now,
    };

    await createBracket(bracket);

    // Add the admin as a BracketMember with role 'bracket_admin'
    await addMember(bracketId, {
      email: adminEmail,
      name: adminEmail,
      role: 'bracket_admin',
      status: 'unpaid',
      joinedAt: now,
    });

    // Create User record if the bracket admin doesn't have one yet
    const existingUser = await getUserByEmail(adminEmail);
    if (!existingUser) {
      await createUser({
        email: adminEmail,
        name: adminEmail.split('@')[0],
        picture: '',
        role: 'bracket_admin',
        createdAt: now,
      });
    }

    return jsonResponse(201, { bracket });
  })
);

/**
 * GET /brackets
 * List brackets for the current authenticated user.
 */
const handleListBrackets = withAuth(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const { user } = getRequestContext(event);
  const brackets = user.role === 'super_admin'
    ? await listAllBrackets()
    : await listBracketsForUser(user.email);
  return jsonResponse(200, { brackets });
});

/**
 * GET /brackets/{bracketId}
 * Get bracket details (member access required).
 */
const handleGetBracket = withAuth(
  withRoleCheck('member')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const bracket = await getBracket(bracketId);
    if (!bracket) {
      throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);
    }

    const { user, bracketMembership } = getRequestContext(event);
    const isAdmin = canAdminBracket(user.role, bracketMembership);
    return jsonResponse(200, { bracket, isAdmin });
  })
);


/**
 * PUT /brackets/{bracketId}/config
 * Update points configuration (admin access required).
 * If results exist, recalculate all points and rebuild leaderboard.
 */
const handleUpdateConfig = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const { pointsConfig } = body;

    if (!pointsConfig) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing pointsConfig in request body.');
    }

    const validationError = validatePointsConfig(pointsConfig);
    if (validationError) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, validationError.error.message);
    }

    await updatePointsConfig(bracketId, pointsConfig);

    // If results exist, recalculate all points and rebuild leaderboard.
    // Use the freshly-updated bracket so the new pointsConfig (and current
    // groupStageLocked state) drive scoring.
    const results = await getResults();
    if (results.length > 0) {
      const updated = await getBracket(bracketId);
      if (updated) {
        const members = await listMembers(bracketId);
        await rebuildLeaderboard(updated, members, results);
      }
    }

    const updatedBracket = await getBracket(bracketId);
    return jsonResponse(200, { bracket: updatedBracket });
  })
);

/**
 * PUT /brackets/{bracketId}/lock
 * Toggle lock state (admin access required).
 */
const handleToggleLock = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const { locked } = body;

    if (typeof locked !== 'boolean') {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Field "locked" must be a boolean.');
    }

    await updateLockState(bracketId, locked);

    const updatedBracket = await getBracket(bracketId);
    return jsonResponse(200, { bracket: updatedBracket });
  })
);

/**
 * PUT /brackets/{bracketId}/group-stage-lock
 * Toggle group stage lock state (admin access required).
 */
const handleToggleGroupStageLock = withAuth(
  withRoleCheck('admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const { groupStageLocked } = body;

    if (typeof groupStageLocked !== 'boolean') {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Field "groupStageLocked" must be a boolean.');
    }

    await updateGroupStageLockState(bracketId, groupStageLocked);

    const updatedBracket = await getBracket(bracketId);
    return jsonResponse(200, { bracket: updatedBracket });
  })
);

/**
 * DELETE /brackets/{bracketId}
 * Delete a bracket and all related data (super_admin only).
 */
const handleDeleteBracket = withAuth(
  withRoleCheck('super_admin')(async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const bracketId = event.pathParameters?.bracketId;
    if (!bracketId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Missing bracketId path parameter.');
    }

    const bracket = await getBracket(bracketId);
    if (!bracket) {
      throw new AppError(ErrorCode.NOT_FOUND, `Bracket '${bracketId}' not found.`);
    }

    await deleteBracket(bracketId);
    return jsonResponse(200, { message: `Bracket '${bracket.name}' deleted.` });
  })
);

/**
 * Main Lambda handler — routes based on httpMethod + path.
 */
const router = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const method = event.httpMethod;
  const path = event.path;
  const bracketId = event.pathParameters?.bracketId;

  // POST /brackets
  if (method === 'POST' && path === '/brackets') {
    return handleCreateBracket(event);
  }

  // GET /brackets
  if (method === 'GET' && path === '/brackets') {
    return handleListBrackets(event);
  }

  // GET /brackets/{bracketId}
  if (method === 'GET' && bracketId && path === `/brackets/${bracketId}`) {
    return handleGetBracket(event);
  }

  // DELETE /brackets/{bracketId}
  if (method === 'DELETE' && bracketId && path === `/brackets/${bracketId}`) {
    return handleDeleteBracket(event);
  }

  // PUT /brackets/{bracketId}/config
  if (method === 'PUT' && bracketId && path === `/brackets/${bracketId}/config`) {
    return handleUpdateConfig(event);
  }

  // PUT /brackets/{bracketId}/lock
  if (method === 'PUT' && bracketId && path === `/brackets/${bracketId}/lock`) {
    return handleToggleLock(event);
  }

  // PUT /brackets/{bracketId}/group-stage-lock
  if (method === 'PUT' && bracketId && path === `/brackets/${bracketId}/group-stage-lock`) {
    return handleToggleGroupStageLock(event);
  }

  return jsonResponse(404, {
    error: { code: ErrorCode.NOT_FOUND, message: `Route not found: ${method} ${path}` },
  });
};

export const handler = withErrorHandler(router);
