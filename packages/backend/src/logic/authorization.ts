import { UserRole } from '../../../shared/src/constants.js';
import type { UserRoleType } from '../../../shared/src/constants.js';
import type { BracketMember } from '../../../shared/src/types.js';

/**
 * Only super_admin can create brackets.
 * Req 13.1
 */
export function canCreateBracket(userRole: UserRoleType): boolean {
  return userRole === UserRole.SUPER_ADMIN;
}

/**
 * super_admin can admin any bracket.
 * bracket_admin can admin a bracket they are a member of with role bracket_admin.
 * Req 13.2
 */
export function canAdminBracket(
  userRole: UserRoleType,
  bracketMembership: BracketMember | null | undefined,
): boolean {
  if (userRole === UserRole.SUPER_ADMIN) {
    return true;
  }
  return (
    bracketMembership != null &&
    bracketMembership.role === UserRole.BRACKET_ADMIN
  );
}

/**
 * super_admin can access any bracket.
 * Any member of the bracket (bracket_admin or participant) can access it.
 * Req 13.3, 13.4
 */
export function canAccessBracket(
  userRole: UserRoleType,
  bracketMembership: BracketMember | null | undefined,
): boolean {
  if (userRole === UserRole.SUPER_ADMIN) {
    return true;
  }
  return bracketMembership != null;
}
