import { useEffect, useState, useMemo } from 'react';
import {
  matches as tournamentMatches,
  teamMetaMap,
  type TournamentMatch,
} from '@worldcup/shared';
import GroupStandings from './GroupStandings';
import {
  resolveKnockoutTeams,
  type KnockoutScore,
  type PredictionRowSlim,
} from '../lib/knockoutResolver';

const API_URL = import.meta.env.VITE_API_URL;

interface MatchScheduleProps {
  bracketId: string;
  token: string;
}

interface MatchResult {
  matchId: number;
  team1Score: number;
  team2Score: number;
  outcome: string;
  team1PenaltyScore?: number;
  team2PenaltyScore?: number;
}

function getTeamFlag(teamRef: string): string {
  return teamMetaMap.get(teamRef)?.flagIcon ?? '';
}

interface Section {
  label: string;
  matches: TournamentMatch[];
}

function groupIntoSections(): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  for (const m of tournamentMatches) {
    const label = m.group ?? m.phase;
    if (!current || current.label !== label) {
      current = { label, matches: [] };
      sections.push(current);
    }
    current.matches.push(m);
  }
  return sections;
}

export default function MatchSchedule({ bracketId, token }: MatchScheduleProps) {
  const [results, setResults] = useState<Map<number, MatchResult>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchMatches() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_URL}/brackets/${bracketId}/matches`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Failed to load matches (${res.status})`);
        const data = await res.json();
        const matchList: { matchId: number; result: MatchResult | null }[] = data.matches ?? [];
        const map = new Map<number, MatchResult>();
        for (const m of matchList) {
          if (m.result) map.set(m.matchId, m.result);
        }
        setResults(map);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load matches');
      } finally {
        setLoading(false);
      }
    }
    fetchMatches();
  }, [bracketId, token]);

  const sections = useMemo(() => groupIntoSections(), []);
  const totalResults = results.size;

  // Build resolver inputs:
  //   - rows: one per tournament match, with no predicted scores (we only
  //     want resolution driven by actual results, not by user guesses).
  //   - actualScores: keyed by matchId, with penalty scores when present.
  const resolverInputs = useMemo(() => {
    const rows: PredictionRowSlim[] = tournamentMatches.map((m) => ({
      matchId: m.matchId,
      team1: m.team1,
      team2: m.team2,
      team1Score: '',
      team2Score: '',
      groupLabel: m.group ?? m.phase,
    }));
    const actualScores = new Map<number, KnockoutScore>();
    for (const r of results.values()) {
      const entry: KnockoutScore = { t1: r.team1Score, t2: r.team2Score };
      if (r.team1PenaltyScore !== undefined && r.team2PenaltyScore !== undefined) {
        entry.pen1 = r.team1PenaltyScore;
        entry.pen2 = r.team2PenaltyScore;
      }
      actualScores.set(r.matchId, entry);
    }
    return { rows, actualScores };
  }, [results]);

  const resolvedKnockoutTeams = useMemo(
    () => resolveKnockoutTeams(resolverInputs.rows, resolverInputs.actualScores),
    [resolverInputs],
  );

  if (loading) return <p className="text-gray-500">Loading matches…</p>;
  if (error) return <p className="text-red-600">{error}</p>;

  return (
    <div>
      <p className="mb-4 text-sm text-gray-500">
        {totalResults} of 104 match results entered
      </p>

      {sections.map((section) => {
        const isGroup = section.label.startsWith('Group ');
        const sectionResults = section.matches.filter(m => results.has(m.matchId)).length;

        const standingsMatches = isGroup
          ? section.matches.map((m) => {
              const r = results.get(m.matchId);
              return {
                team1: m.team1,
                team2: m.team2,
                team1Score: r ? r.team1Score : ('' as const),
                team2Score: r ? r.team2Score : ('' as const),
              };
            })
          : [];

        return (
          <div key={section.label} className="mb-6">
            <div className="bg-gradient-to-r from-fifa-navy to-fifa-teal px-3 py-2 text-sm font-bold text-white rounded-t">
              {section.label}
              <span className="ml-2 text-xs font-normal text-fifa-sky/70">
                ({sectionResults}/{section.matches.length} played)
              </span>
            </div>
            <div className="overflow-x-auto border-x border-b border-gray-200 rounded-b">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase w-10">#</th>
                    <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                    <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Home</th>
                    <th className="px-2 py-2 text-center text-xs font-medium text-gray-500 uppercase">Result</th>
                    <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Away</th>
                  </tr>
                </thead>
                <tbody>
                  {section.matches.map((m) => {
                    const result = results.get(m.matchId);
                    const resolved = m.matchId > 72 ? resolvedKnockoutTeams.get(m.matchId) : undefined;
                    // For knockout matches the resolver may give us actual team
                    // names; if a slot is still TBD (empty string) we keep the
                    // raw code (e.g. "W74", "1A") so users see what feeds it.
                    const team1Name = resolved && resolved.team1 ? resolved.team1 : m.team1;
                    const team2Name = resolved && resolved.team2 ? resolved.team2 : m.team2;
                    const team1Resolved = !!(resolved && resolved.team1);
                    const team2Resolved = !!(resolved && resolved.team2);
                    return (
                      <tr key={m.matchId} className="border-b border-gray-100">
                        <td className="px-2 py-1.5 text-gray-400 text-xs">{m.matchId}</td>
                        <td className="px-2 py-1.5 text-xs text-gray-500">{m.date}</td>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-1">
                            <span>{getTeamFlag(team1Name)}</span>
                            <span className={`truncate ${m.matchId > 72 && !team1Resolved ? 'text-gray-400 italic' : ''}`}>
                              {team1Name}
                            </span>
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          {result ? (
                            <span className="inline-flex flex-col items-center gap-0.5">
                              <span className="inline-block rounded bg-blue-50 border border-blue-200 px-3 py-0.5 text-sm font-mono font-semibold text-blue-800">
                                {result.team1Score} – {result.team2Score}
                              </span>
                              {result.team1PenaltyScore !== undefined &&
                                result.team2PenaltyScore !== undefined && (
                                  <span className="text-[10px] font-mono font-medium text-amber-700">
                                    ({result.team1PenaltyScore}–{result.team2PenaltyScore} pens)
                                  </span>
                                )}
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-1">
                            <span>{getTeamFlag(team2Name)}</span>
                            <span className={`truncate ${m.matchId > 72 && !team2Resolved ? 'text-gray-400 italic' : ''}`}>
                              {team2Name}
                            </span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {isGroup && (
              <GroupStandings groupName={section.label} matches={standingsMatches} />
            )}
          </div>
        );
      })}
    </div>
  );
}
