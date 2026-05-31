import { useMemo } from 'react';
import { teamMetaMap } from '@worldcup/shared';

interface MatchPrediction {
  team1: string;
  team2: string;
  team1Score: number | '';
  team2Score: number | '';
}

interface GroupStandingsProps {
  groupName: string;
  matches: MatchPrediction[];
}

interface TeamStanding {
  team: string;
  flag: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  fifaRank: number;
}

function calcStandings(matches: MatchPrediction[]): TeamStanding[] {
  const map = new Map<string, TeamStanding>();

  function getOrCreate(team: string): TeamStanding {
    if (!map.has(team)) {
      const meta = teamMetaMap.get(team);
      map.set(team, {
        team,
        flag: meta?.flagIcon ?? '',
        played: 0, won: 0, drawn: 0, lost: 0,
        goalsFor: 0, goalsAgainst: 0, goalDiff: 0, points: 0,
        fifaRank: meta?.fifaRank ?? 999,
      });
    }
    return map.get(team)!;
  }

  for (const m of matches) {
    if (m.team1Score === '' || m.team2Score === '') continue;
    const s1 = m.team1Score as number;
    const s2 = m.team2Score as number;

    const t1 = getOrCreate(m.team1);
    const t2 = getOrCreate(m.team2);

    t1.played++;
    t2.played++;
    t1.goalsFor += s1;
    t1.goalsAgainst += s2;
    t2.goalsFor += s2;
    t2.goalsAgainst += s1;

    if (s1 > s2) {
      t1.won++; t1.points += 3;
      t2.lost++;
    } else if (s2 > s1) {
      t2.won++; t2.points += 3;
      t1.lost++;
    } else {
      t1.drawn++; t1.points += 1;
      t2.drawn++; t2.points += 1;
    }
  }

  // Ensure all 4 teams appear even if no predictions entered
  const groupLetter = matches[0]?.team1 ? undefined : undefined;
  for (const m of matches) {
    getOrCreate(m.team1);
    getOrCreate(m.team2);
  }

  // Update goal diff
  for (const t of map.values()) {
    t.goalDiff = t.goalsFor - t.goalsAgainst;
  }

  // Sort: points desc → goal diff desc → goals for desc → FIFA rank asc
  return [...map.values()].sort((a, b) =>
    b.points - a.points ||
    b.goalDiff - a.goalDiff ||
    b.goalsFor - a.goalsFor ||
    a.fifaRank - b.fifaRank
  );
}

export default function GroupStandings({ groupName, matches }: GroupStandingsProps) {
  const standings = useMemo(() => calcStandings(matches), [matches]);

  if (standings.length === 0) return null;

  const hasAnyPrediction = matches.some(m => m.team1Score !== '' && m.team2Score !== '');

  return (
    <div className="mb-2 mt-1 ml-4 mr-4">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-gray-400 uppercase">
            <th className="text-left py-1 px-1 font-medium">Team</th>
            <th className="text-center py-1 px-1 font-medium w-8">P</th>
            <th className="text-center py-1 px-1 font-medium w-8">W</th>
            <th className="text-center py-1 px-1 font-medium w-8">D</th>
            <th className="text-center py-1 px-1 font-medium w-8">L</th>
            <th className="text-center py-1 px-1 font-medium w-8">GF</th>
            <th className="text-center py-1 px-1 font-medium w-8">GA</th>
            <th className="text-center py-1 px-1 font-medium w-8">GD</th>
            <th className="text-center py-1 px-1 font-medium w-8">Pts</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((t, i) => (
            <tr
              key={t.team}
              className={`${i < 2 ? 'bg-green-50' : i === 2 ? 'bg-yellow-50' : ''} ${hasAnyPrediction ? '' : 'text-gray-400'}`}
            >
              <td className="py-0.5 px-1 flex items-center gap-1">
                <span>{t.flag}</span>
                <span className="truncate">{t.team}</span>
              </td>
              <td className="text-center py-0.5 px-1">{t.played}</td>
              <td className="text-center py-0.5 px-1">{t.won}</td>
              <td className="text-center py-0.5 px-1">{t.drawn}</td>
              <td className="text-center py-0.5 px-1">{t.lost}</td>
              <td className="text-center py-0.5 px-1">{t.goalsFor}</td>
              <td className="text-center py-0.5 px-1">{t.goalsAgainst}</td>
              <td className="text-center py-0.5 px-1">{t.goalDiff > 0 ? `+${t.goalDiff}` : t.goalDiff}</td>
              <td className="text-center py-0.5 px-1 font-semibold">{t.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
