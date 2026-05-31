import { teamMetaMap, resolveKnockoutRef } from './tournament.js';

export interface PredictionRowSlim {
  matchId: number;
  team1: string;
  team2: string;
  team1Score: number | '';
  team2Score: number | '';
  team1PenaltyScore?: number | '';
  team2PenaltyScore?: number | '';
  groupLabel: string;
}

export interface KnockoutScore {
  t1: number;
  t2: number;
  pen1?: number;
  pen2?: number;
}

interface StandingEntry {
  team: string;
  points: number;
  goalDiff: number;
  goalsFor: number;
  fifaRank: number;
}

function standingCmp(a: StandingEntry, b: StandingEntry): number {
  if (b.points !== a.points) return b.points - a.points;
  if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
  if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
  return a.fifaRank - b.fifaRank; // lower rank number = better
}

function computeGroupStandings(groupRows: PredictionRowSlim[]): StandingEntry[] {
  const map = new Map<string, StandingEntry>();

  function getOrCreate(team: string): StandingEntry {
    if (!map.has(team)) {
      map.set(team, {
        team,
        points: 0,
        goalDiff: 0,
        goalsFor: 0,
        fifaRank: teamMetaMap.get(team)?.fifaRank ?? 999,
      });
    }
    return map.get(team)!;
  }

  for (const row of groupRows) {
    getOrCreate(row.team1);
    getOrCreate(row.team2);
  }

  for (const row of groupRows) {
    if (row.team1Score === '' || row.team2Score === '') continue;
    const s1 = row.team1Score as number;
    const s2 = row.team2Score as number;
    const t1 = getOrCreate(row.team1);
    const t2 = getOrCreate(row.team2);
    t1.goalsFor += s1;
    t1.goalDiff += s1 - s2;
    t2.goalsFor += s2;
    t2.goalDiff += s2 - s1;
    if (s1 > s2) { t1.points += 3; }
    else if (s2 > s1) { t2.points += 3; }
    else { t1.points += 1; t2.points += 1; }
  }

  return [...map.values()].sort(standingCmp);
}

export interface ResolvedTeams {
  team1: string;
  team2: string;
}

/**
 * Resolves knockout team references to actual team names.
 *
 * @param rows - The user's full prediction rows (all 104 matches)
 * @param actualScores - Actual match results entered by admin, keyed by matchId.
 *   These take priority over user predictions when determining standings and winners.
 *
 * Resolution logic:
 * - Round of 32 team slots (e.g. "1A", "3A/B/C/D/F"): derived from group stage
 *   standings using actual results. Falls back to user predictions only for
 *   matches not yet played.
 * - Round of 16 and beyond (e.g. "W74"): uses actual result for that match if
 *   available, otherwise uses the user's predicted score.
 *
 * Returns a map of matchId → { team1, team2 }.
 * An empty string means the team is not yet determined (TBD).
 */
export function resolveKnockoutTeams(
  rows: PredictionRowSlim[],
  actualScores: Map<number, KnockoutScore>,
): Map<number, ResolvedTeams> {
  const result = new Map<number, ResolvedTeams>();

  function effectiveScore(matchId: number): KnockoutScore | undefined {
    if (actualScores.has(matchId)) return actualScores.get(matchId);
    const row = rows.find((r) => r.matchId === matchId);
    if (!row || row.team1Score === '' || row.team2Score === '') return undefined;
    const score: KnockoutScore = {
      t1: row.team1Score as number,
      t2: row.team2Score as number,
    };
    if (
      row.team1PenaltyScore !== undefined &&
      row.team1PenaltyScore !== '' &&
      row.team2PenaltyScore !== undefined &&
      row.team2PenaltyScore !== ''
    ) {
      score.pen1 = row.team1PenaltyScore as number;
      score.pen2 = row.team2PenaltyScore as number;
    }
    return score;
  }

  const rowsByGroup = new Map<string, PredictionRowSlim[]>();
  for (const row of rows) {
    if (row.matchId > 72) continue;
    if (!rowsByGroup.has(row.groupLabel)) rowsByGroup.set(row.groupLabel, []);
    rowsByGroup.get(row.groupLabel)!.push(row);
  }

  const standingsByLetter = new Map<string, StandingEntry[]>();
  for (const [groupName, groupRows] of rowsByGroup) {
    const letter = groupName.replace('Group ', '');
    const effectiveRows: PredictionRowSlim[] = groupRows.map((row) => {
      const score = effectiveScore(row.matchId);
      return score
        ? { ...row, team1Score: score.t1, team2Score: score.t2 }
        : row;
    });
    standingsByLetter.set(letter, computeGroupStandings(effectiveRows));
  }

  function getGroupTeam(letter: string, zeroBasedPos: number): string {
    return standingsByLetter.get(letter)?.[zeroBasedPos]?.team ?? '';
  }

  function getBestThird(groupLetters: string[]): string {
    const thirds: StandingEntry[] = [];
    for (const letter of groupLetters) {
      const third = standingsByLetter.get(letter)?.[2];
      if (third) thirds.push(third);
    }
    thirds.sort(standingCmp);
    return thirds[0]?.team ?? '';
  }

  function getMatchWinner(matchId: number): string {
    const teams = result.get(matchId);
    const score = effectiveScore(matchId);
    if (!teams || !score) return '';
    if (score.t1 > score.t2) return teams.team1;
    if (score.t2 > score.t1) return teams.team2;
    if (score.pen1 !== undefined && score.pen2 !== undefined && score.pen1 !== score.pen2) {
      return score.pen1 > score.pen2 ? teams.team1 : teams.team2;
    }
    return '';
  }

  function getMatchLoser(matchId: number): string {
    const teams = result.get(matchId);
    const score = effectiveScore(matchId);
    if (!teams || !score) return '';
    if (score.t1 > score.t2) return teams.team2;
    if (score.t2 > score.t1) return teams.team1;
    if (score.pen1 !== undefined && score.pen2 !== undefined && score.pen1 !== score.pen2) {
      return score.pen1 > score.pen2 ? teams.team2 : teams.team1;
    }
    return '';
  }

  function resolveRef(ref: string): string {
    const parsed = resolveKnockoutRef(ref);
    switch (parsed.type) {
      case 'group_position':
        return getGroupTeam(parsed.group!, parsed.position! - 1);
      case 'best_third':
        return getBestThird(parsed.groups!);
      case 'match_winner':
        return getMatchWinner(parsed.matchId!);
      case 'match_loser':
        return getMatchLoser(parsed.matchId!);
      case 'team_name':
        return ref;
    }
  }

  const knockoutRows = rows.filter((r) => r.matchId > 72).sort((a, b) => a.matchId - b.matchId);
  for (const row of knockoutRows) {
    result.set(row.matchId, {
      team1: resolveRef(row.team1),
      team2: resolveRef(row.team2),
    });
  }

  return result;
}
