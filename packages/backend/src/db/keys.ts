// ── User ──
export const userPK = (email: string): string => `USER#${email}`;
export const userSK = (): string => "PROFILE";
export const userGSI1PK = (role: string): string => `ROLE#${role}`;
export const userGSI1SK = (email: string): string => `USER#${email}`;

// ── Bracket ──
export const bracketPK = (bracketId: string): string => `BRACKET#${bracketId}`;
export const bracketSK = (): string => "META";

// ── Bracket Member ──
export const memberSK = (email: string): string => `MEMBER#${email}`;
export const memberGSI1PK = (email: string): string => `USER#${email}`;
export const memberGSI1SK = (bracketId: string): string => `BRACKET#${bracketId}`;

// ── Invite ──
export const inviteSK = (email: string): string => `INVITE#${email}`;
export const inviteGSI1PK = (token: string): string => `INVITE#${token}`;
export const inviteGSI1SK = (bracketId: string): string => `BRACKET#${bracketId}`;

// ── Prediction ──
export const predictionPK = (bracketId: string, email: string): string =>
  `BRACKET#${bracketId}#USER#${email}`;
export const predictionSK = (matchId: number): string => `PRED#${matchId}`;

// ── Match Result (Global) ──
export const globalResultsPK = (): string => `GLOBAL#RESULTS`;
export const resultSK = (matchId: number): string => `RESULT#${matchId}`;

// ── Leaderboard Entry ──
export const leaderboardSK = (email: string): string => `RANK#${email}`;
