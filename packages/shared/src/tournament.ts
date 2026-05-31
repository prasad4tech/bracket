import worldcupData from './data/worldcup.json';
import teamsMetaData from './data/worldcup.teams_meta.json';

// ── Raw JSON shapes ──

interface RawGroupMatch {
  round: string;
  date: string;
  time: string;
  team1: string;
  team2: string;
  group: string;
  ground: string;
}

interface RawKnockoutMatch {
  round: string;
  num: number;
  date: string;
  time: string;
  team1: string;
  team2: string;
  ground: string;
}

type RawMatch = RawGroupMatch | RawKnockoutMatch;

interface RawTeamMeta {
  name: string;
  name_normalised?: string;
  continent: string;
  flag_icon: string;
  flag_unicode: string;
  fifa_code: string;
  group: string;
  confed: string;
  fifa_rank: number;
}

// ── Exported types ──

export type TournamentPhase =
  | 'Group Stage'
  | 'Round of 32'
  | 'Round of 16'
  | 'Quarter-finals'
  | 'Semi-finals'
  | 'Third Place'
  | 'Final';

export const KNOCKOUT_PHASES = [
  'Round of 32',
  'Round of 16',
  'Quarter-finals',
  'Semi-finals',
  'Third Place',
  'Final',
] as const satisfies readonly TournamentPhase[];

export interface TournamentMatch {
  matchId: number;
  round: string;
  date: string;
  time: string;
  team1: string;
  team2: string;
  group?: string;
  ground: string;
  phase: TournamentPhase;
}

export interface TeamMeta {
  name: string;
  nameNormalised?: string;
  continent: string;
  flagIcon: string;
  flagUnicode: string;
  fifaCode: string;
  group: string;
  confed: string;
  fifaRank: number;
}

// ── Phase assignment ──

function getPhase(matchId: number): TournamentPhase {
  if (matchId <= 72) return 'Group Stage';
  if (matchId <= 88) return 'Round of 32';
  if (matchId <= 96) return 'Round of 16';
  if (matchId <= 100) return 'Quarter-finals';
  if (matchId <= 102) return 'Semi-finals';
  if (matchId === 103) return 'Third Place';
  return 'Final';
}

export function isKnockoutMatch(matchId: number): boolean {
  return matchId > 72;
}

export function isRoundOf32Match(matchId: number): boolean {
  return matchId >= 73 && matchId <= 88;
}

// ── Build typed match list ──

const rawMatches = worldcupData.matches as unknown as RawMatch[];

export const matches: TournamentMatch[] = rawMatches.map((raw, index) => {
  const matchId = index + 1;
  const base: TournamentMatch = {
    matchId,
    round: raw.round,
    date: raw.date,
    time: raw.time,
    team1: raw.team1,
    team2: raw.team2,
    ground: raw.ground,
    phase: getPhase(matchId),
  };
  if ('group' in raw) {
    base.group = (raw as RawGroupMatch).group;
  }
  return base;
});

// ── Build team metadata map (keyed by team name) ──

export const teamMetaMap: Map<string, TeamMeta> = new Map(
  (teamsMetaData as RawTeamMeta[]).map((t) => [
    t.name,
    {
      name: t.name,
      nameNormalised: t.name_normalised,
      continent: t.continent,
      flagIcon: t.flag_icon,
      flagUnicode: t.flag_unicode,
      fifaCode: t.fifa_code,
      group: t.group,
      confed: t.confed,
      fifaRank: t.fifa_rank,
    },
  ]),
);

// ── Matches grouped by phase ──

export const matchesByPhase: Record<TournamentPhase, TournamentMatch[]> = {
  'Group Stage': matches.filter((m) => m.phase === 'Group Stage'),
  'Round of 32': matches.filter((m) => m.phase === 'Round of 32'),
  'Round of 16': matches.filter((m) => m.phase === 'Round of 16'),
  'Quarter-finals': matches.filter((m) => m.phase === 'Quarter-finals'),
  'Semi-finals': matches.filter((m) => m.phase === 'Semi-finals'),
  'Third Place': matches.filter((m) => m.phase === 'Third Place'),
  Final: matches.filter((m) => m.phase === 'Final'),
};

// ── Knockout reference resolver ──

/**
 * Describes the type of a knockout team reference code.
 *
 * - `group_position`: e.g. "1A" (1st in Group A), "2B" (2nd in Group B)
 * - `best_third`: e.g. "3A/B/C/D/F" (best 3rd-place from those groups)
 * - `match_winner`: e.g. "W74" (winner of match 74)
 * - `match_loser`: e.g. "L101" (loser of match 101)
 * - `team_name`: a literal team name (group stage matches)
 */
export type KnockoutRefType =
  | 'group_position'
  | 'best_third'
  | 'match_winner'
  | 'match_loser'
  | 'team_name';

export interface KnockoutRef {
  type: KnockoutRefType;
  raw: string;
  /** For group_position: the position (1 or 2) */
  position?: number;
  /** For group_position: the group letter */
  group?: string;
  /** For best_third: array of eligible group letters */
  groups?: string[];
  /** For match_winner / match_loser: the referenced matchId */
  matchId?: number;
}

/**
 * Parse a knockout team reference code into a structured object.
 *
 * Supported formats:
 * - "1A", "2B" → group position (1st/2nd in group)
 * - "3A/B/C/D/F" → best 3rd-place from listed groups
 * - "W74" → winner of match 74
 * - "L101" → loser of match 101
 * - Anything else → treated as a literal team name
 */
export function resolveKnockoutRef(code: string): KnockoutRef {
  // Match winner: W followed by digits
  const winnerMatch = /^W(\d+)$/.exec(code);
  if (winnerMatch) {
    return {
      type: 'match_winner',
      raw: code,
      matchId: parseInt(winnerMatch[1], 10),
    };
  }

  // Match loser: L followed by digits
  const loserMatch = /^L(\d+)$/.exec(code);
  if (loserMatch) {
    return {
      type: 'match_loser',
      raw: code,
      matchId: parseInt(loserMatch[1], 10),
    };
  }

  // Best 3rd place: 3 followed by group letters separated by /
  const bestThirdMatch = /^3([A-L](?:\/[A-L])+)$/.exec(code);
  if (bestThirdMatch) {
    return {
      type: 'best_third',
      raw: code,
      groups: bestThirdMatch[1].split('/'),
    };
  }

  // Group position: digit (1 or 2) followed by a single group letter
  const groupPosMatch = /^([12])([A-L])$/.exec(code);
  if (groupPosMatch) {
    return {
      type: 'group_position',
      raw: code,
      position: parseInt(groupPosMatch[1], 10),
      group: groupPosMatch[2],
    };
  }

  // Fallback: literal team name
  return { type: 'team_name', raw: code };
}
