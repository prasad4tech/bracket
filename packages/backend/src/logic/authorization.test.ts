import { canCreateBracket, canAdminBracket, canAccessBracket } from './authorization.js';
import { UserRole } from '../../../shared/src/constants.js';
import type { BracketMember } from '../../../shared/src/types.js';

const makeMember = (role: BracketMember['role']): BracketMember => ({
  email: 'user@example.com',
  name: 'Test User',
  role,
  status: 'unpaid',
  joinedAt: new Date().toISOString(),
  bracketId: 'bracket-1',
});

describe('canCreateBracket', () => {
  it('allows super_admin', () => {
    expect(canCreateBracket(UserRole.SUPER_ADMIN)).toBe(true);
  });

  it('denies bracket_admin', () => {
    expect(canCreateBracket(UserRole.BRACKET_ADMIN)).toBe(false);
  });

  it('denies participant', () => {
    expect(canCreateBracket(UserRole.PARTICIPANT)).toBe(false);
  });
});

describe('canAdminBracket', () => {
  it('allows super_admin even without membership', () => {
    expect(canAdminBracket(UserRole.SUPER_ADMIN, null)).toBe(true);
    expect(canAdminBracket(UserRole.SUPER_ADMIN, undefined)).toBe(true);
  });

  it('allows super_admin with any membership', () => {
    expect(canAdminBracket(UserRole.SUPER_ADMIN, makeMember('participant'))).toBe(true);
    expect(canAdminBracket(UserRole.SUPER_ADMIN, makeMember('bracket_admin'))).toBe(true);
  });

  it('allows bracket_admin member of the bracket', () => {
    expect(canAdminBracket(UserRole.BRACKET_ADMIN, makeMember('bracket_admin'))).toBe(true);
  });

  it('denies bracket_admin who is only a participant in the bracket', () => {
    expect(canAdminBracket(UserRole.BRACKET_ADMIN, makeMember('participant'))).toBe(false);
  });

  it('denies bracket_admin with no membership', () => {
    expect(canAdminBracket(UserRole.BRACKET_ADMIN, null)).toBe(false);
    expect(canAdminBracket(UserRole.BRACKET_ADMIN, undefined)).toBe(false);
  });

  it('allows participant with bracket_admin membership in that bracket', () => {
    // A user with system role "participant" but bracket-level role "bracket_admin" can admin that bracket
    expect(canAdminBracket(UserRole.PARTICIPANT, makeMember('bracket_admin'))).toBe(true);
  });

  it('denies participant with participant membership', () => {
    expect(canAdminBracket(UserRole.PARTICIPANT, makeMember('participant'))).toBe(false);
  });

  it('denies participant with no membership', () => {
    expect(canAdminBracket(UserRole.PARTICIPANT, null)).toBe(false);
  });
});

describe('canAccessBracket', () => {
  it('allows super_admin even without membership', () => {
    expect(canAccessBracket(UserRole.SUPER_ADMIN, null)).toBe(true);
    expect(canAccessBracket(UserRole.SUPER_ADMIN, undefined)).toBe(true);
  });

  it('allows bracket_admin member', () => {
    expect(canAccessBracket(UserRole.BRACKET_ADMIN, makeMember('bracket_admin'))).toBe(true);
  });

  it('allows participant member', () => {
    expect(canAccessBracket(UserRole.PARTICIPANT, makeMember('participant'))).toBe(true);
  });

  it('denies bracket_admin with no membership', () => {
    expect(canAccessBracket(UserRole.BRACKET_ADMIN, null)).toBe(false);
    expect(canAccessBracket(UserRole.BRACKET_ADMIN, undefined)).toBe(false);
  });

  it('denies participant with no membership', () => {
    expect(canAccessBracket(UserRole.PARTICIPANT, null)).toBe(false);
    expect(canAccessBracket(UserRole.PARTICIPANT, undefined)).toBe(false);
  });
});
