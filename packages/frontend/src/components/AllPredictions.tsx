import { useEffect, useState, useMemo } from 'react';
import {
  matches as tournamentMatches,
  teamMetaMap,
  type TournamentMatch,
} from '@worldcup/shared';

const API_URL = import.meta.env.VITE_API_URL;

interface AllPredictionsProps {
  bracketId: string;
  token: string;
  locked: boolean;
  groupStageLocked?: boolean;
  isAdmin?: boolean;
}

interface ParticipantPredictions {
  email: string;
  name: string;
  predictions: { matchId: number; team1Score: number; team2Score: number }[];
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

export default function AllPredictions({ bracketId, token, locked, groupStageLocked = false, isAdmin = false }: AllPredictionsProps) {
  const [participants, setParticipants] = useState<ParticipantPredictions[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canView = locked || groupStageLocked || isAdmin;

  useEffect(() => {
    if (!canView) { setLoading(false); return; }
    async function fetchAll() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_URL}/brackets/${bracketId}/all-predictions`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Failed to load predictions (${res.status})`);
        const data = await res.json();
        setParticipants(data.participants ?? []);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load predictions');
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, [bracketId, token, locked, groupStageLocked]);

  // Build a lookup: participantIndex → matchId → "1 – 0"
  const predMaps = useMemo(() => {
    return participants.map((p) => {
      const map = new Map<number, string>();
      for (const pred of p.predictions) {
        map.set(pred.matchId, `${pred.team1Score}–${pred.team2Score}`);
      }
      return map;
    });
  }, [participants]);

  const allSections = useMemo(() => groupIntoSections(), []);
  // When only group stage is locked, only show group stage sections
  const sections = useMemo(
    () => (locked || isAdmin ? allSections : allSections.filter((s) => s.matches[0]?.phase === 'Group Stage')),
    [allSections, locked, isAdmin],
  );

  if (!canView) {
    return (
      <div className="rounded bg-amber-50 border border-amber-200 px-4 py-3 text-amber-800 text-sm">
        🔒 Predictions from other participants will be visible after the bracket is locked.
      </div>
    );
  }

  if (loading) return <p className="text-gray-500">Loading predictions…</p>;
  if (error) return <p className="text-red-600">{error}</p>;
  if (participants.length === 0) return <p className="text-gray-500">No predictions submitted yet.</p>;

  // Short display names (first name or email prefix)
  const displayNames = participants.map((p) => {
    if (p.name && p.name !== p.email) {
      return p.name.split(' ')[0];
    }
    return p.email.split('@')[0];
  });

  return (
    <div>
      {groupStageLocked && !locked && !isAdmin && (
        <div className="mb-4 rounded bg-amber-50 border border-amber-200 px-4 py-3 text-amber-800 text-sm">
          🔒 Knockout Stage predictions will be visible after the bracket is fully locked.
        </div>
      )}
      <p className="mb-4 text-sm text-gray-500">{participants.length} participants</p>

      {sections.map((section) => (
        <div key={section.label} className="mb-6">
          <div className="bg-gradient-to-r from-fifa-navy to-fifa-teal px-3 py-2 text-sm font-bold text-white rounded-t">
            {section.label}
            <span className="ml-2 text-xs font-normal text-fifa-sky/70">
              ({section.matches.length} matches)
            </span>
          </div>
          <div className="overflow-x-auto border-x border-b border-gray-200 rounded-b">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="px-1.5 py-2 text-left font-medium text-gray-500 uppercase w-8">#</th>
                  <th className="px-1.5 py-2 text-left font-medium text-gray-500 uppercase">Match</th>
                  {displayNames.map((name, i) => (
                    <th
                      key={participants[i].email}
                      className="px-1.5 py-2 text-center font-medium text-gray-500 uppercase whitespace-nowrap"
                      title={participants[i].email}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.matches.map((m) => (
                  <tr key={m.matchId} className="border-b border-gray-100">
                    <td className="px-1.5 py-1 text-gray-400">{m.matchId}</td>
                    <td className="px-1.5 py-1 whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">
                        {getTeamFlag(m.team1)} <span className="truncate max-w-[5rem]">{m.team1}</span>
                        <span className="text-gray-500 mx-0.5">v</span>
                        {getTeamFlag(m.team2)} <span className="truncate max-w-[5rem]">{m.team2}</span>
                      </span>
                    </td>
                    {predMaps.map((pMap, i) => {
                      const pred = pMap.get(m.matchId);
                      return (
                        <td key={participants[i].email} className="px-1.5 py-1 text-center font-mono">
                          {pred ? (
                            <span className="inline-block rounded bg-gray-100 px-1.5 py-0.5">
                              {pred}
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
