import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ErrorCode } from '@worldcup/shared';
import { canCreateBracket, canAdminBracket, canAccessBracket } from '../logic/authorization.js';
import { getMember } from '../db/member-repo.js';
import { getRequestContext, setRequestContext } from './auth.js';
import { AppError } from './error-handler.js';
import type { LambdaHandler } from './error-handler.js';

/**
 * Role levels for the middleware factory.
 * - 'super_admin': only super admins (e.g., bracket creation)
 * - 'admin': bracket admin or super admin for a specific bracket
 * - 'member': any member of the bracket or super admin
 */
export type RequiredRole = 'super_admin' | 'admin' | 'member';

/**
 * Middleware factory that checks the authenticated user's role and,
 * when a bracketId is present in path parameters, their bracket membership.
 *
 * Attaches the bracket membership to the request context so downstream
 * handlers can use it without a second DB lookup.
 */
export function withRoleCheck(requiredRole: RequiredRole): (handler: LambdaHandler) => LambdaHandler {
  return (handler: LambdaHandler): LambdaHandler => {
    return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
      const ctx = getRequestContext(event);
      const { user } = ctx;
      const bracketId = event.pathParameters?.bracketId;

      // For super_admin-only routes (e.g., bracket creation)
      if (requiredRole === 'super_admin') {
        if (!canCreateBracket(user.role)) {
          throw new AppError(ErrorCode.FORBIDDEN, 'Only super admins can perform this action.');
        }
        return handler(event);
      }

      // For bracket-scoped routes, look up membership
      const membership = bracketId ? await getMember(bracketId, user.email) : null;

      if (requiredRole === 'admin') {
        if (!canAdminBracket(user.role, membership)) {
          throw new AppError(ErrorCode.FORBIDDEN, 'You do not have admin access to this bracket.');
        }
      } else if (requiredRole === 'member') {
        if (!canAccessBracket(user.role, membership)) {
          throw new AppError(ErrorCode.FORBIDDEN, 'You do not have access to this bracket.');
        }
      }

      // Attach membership to context for downstream use
      setRequestContext(event, { ...ctx, bracketMembership: membership });

      return handler(event);
    };
  };
}
