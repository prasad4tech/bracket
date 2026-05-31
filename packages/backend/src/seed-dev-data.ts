/**
 * Seed script for local development.
 * Creates test users with different roles and adds them to a bracket.
 *
 * Run with: npm run seed
 */
import { createUser, getUserByEmail } from './db/user-repo.js';
import { addMember, getMember } from './db/member-repo.js';
import { createBracket, listBracketsForUser } from './db/bracket-repo.js';
import type { User, Bracket } from '@worldcup/shared';
import { DEFAULT_POINTS_CONFIG } from '@worldcup/shared';
import { randomUUID } from 'crypto';

const DEV_USERS: User[] = [
  {
    email: 'admin@local.dev',
    name: 'Dev Admin',
    picture: '',
    role: 'super_admin',
    createdAt: new Date().toISOString(),
  },
  {
    email: 'bracketadmin@local.dev',
    name: 'Bracket Admin',
    picture: '',
    role: 'bracket_admin',
    createdAt: new Date().toISOString(),
  },
  {
    email: 'player1@local.dev',
    name: 'Player One',
    picture: '',
    role: 'participant',
    createdAt: new Date().toISOString(),
  },
  {
    email: 'player2@local.dev',
    name: 'Player Two',
    picture: '',
    role: 'participant',
    createdAt: new Date().toISOString(),
  },
  {
    email: 'player3@local.dev',
    name: 'Player Three',
    picture: '',
    role: 'participant',
    createdAt: new Date().toISOString(),
  },
];

async function seed() {
  console.log('🌱 Seeding dev data...\n');

  // Create users
  for (const user of DEV_USERS) {
    const existing = await getUserByEmail(user.email);
    if (existing) {
      console.log(`  ✓ User ${user.email} (${user.role}) already exists`);
    } else {
      await createUser(user);
      console.log(`  + Created user ${user.email} (${user.role})`);
    }
  }

  // Check if a bracket already exists for the admin
  const existingBrackets = await listBracketsForUser('admin@local.dev');
  let bracketId: string;

  if (existingBrackets.length > 0) {
    bracketId = existingBrackets[0].bracketId;
    console.log(`\n  ✓ Bracket "${existingBrackets[0].name}" already exists (${bracketId})`);
  } else {
    // Create a test bracket
    bracketId = randomUUID();
    const now = new Date().toISOString();
    const bracket: Bracket = {
      bracketId,
      name: 'Dev Test Bracket',
      adminEmail: 'bracketadmin@local.dev',
      locked: false,
      lockedAt: null,
      groupStageLocked: false,
      groupStageLockedAt: null,
      pointsConfig: { ...DEFAULT_POINTS_CONFIG },
      createdAt: now,
    };
    await createBracket(bracket);
    console.log(`\n  + Created bracket "Dev Test Bracket" (${bracketId})`);
  }

  // Always ensure all users are members of the bracket
  const members = [
    { email: 'admin@local.dev', name: 'Dev Admin', role: 'bracket_admin' as const },
    { email: 'bracketadmin@local.dev', name: 'Bracket Admin', role: 'bracket_admin' as const },
    { email: 'player1@local.dev', name: 'Player One', role: 'participant' as const },
    { email: 'player2@local.dev', name: 'Player Two', role: 'participant' as const },
    { email: 'player3@local.dev', name: 'Player Three', role: 'participant' as const },
  ];

  const now = new Date().toISOString();
  for (const member of members) {
    const existing = await getMember(bracketId, member.email);
    if (existing) {
      console.log(`  ✓ ${member.email} already a member (${existing.role})`);
    } else {
      await addMember(bracketId, {
        email: member.email,
        name: member.name,
        role: member.role,
        status: 'unpaid' as const,
        joinedAt: now,
      });
      console.log(`  + Added ${member.email} as ${member.role}`);
    }
  }

  console.log('\n✅ Seed complete!\n');
  console.log('Dev users:');
  console.log('  admin@local.dev       → super_admin');
  console.log('  bracketadmin@local.dev → bracket_admin');
  console.log('  player1@local.dev     → participant');
  console.log('  player2@local.dev     → participant');
  console.log('  player3@local.dev     → participant');
  console.log(`\nBracket ID: ${bracketId}`);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
