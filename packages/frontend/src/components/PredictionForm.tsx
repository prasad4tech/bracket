import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  matches as tournamentMatches,
  teamMetaMap,
  type TournamentMatch,
  type TournamentPhase,
} from '@worldcup/shared';
import GroupStandings from './GroupStandings';
import { resolveKnockoutTeams, type KnockoutScore } from '../lib/knockoutResolver';

const API_URL = import.meta.env.VITE_API_URL;

interface PredictionFormProps {
  bracketId: string;
  token: string;
  locked: boolean;
  groupStageLocked: boolean;
}

interface PredictionRow {
  matchId: number;
  phase: TournamentPhase;
  groupLabel: string;
  team1: string;
  team2: string;
  team1Flag: string;
  team2Flag: string;
  team1Score: number | '';
  team2Score: number | '';
  team1PenaltyScore: number | '';
  team2PenaltyScore: number | '';
}

type ScoreField =
  | 'team1Score'
  | 'team2Score'
  | 'team1PenaltyScore'
  | 'team2PenaltyScore';

interface Section {
  label: string;
  isGroup: boolean;
  rows: PredictionRow[];
}

function getTeamFlag(teamRef: string): string {
  return teamMetaMap.get(teamRef)?.flagIcon ?? '';
}

interface StoredPrediction {
  team1Score: number;
  team2Score: number;
  team1PenaltyScore?: number;
  team2PenaltyScore?: number;
}

function buildRows(predictions: Map<number, StoredPrediction>): PredictionRow[] {
  return tournamentMatches.map((m: TournamentMatch) => {
    const pred = predictions.get(m.matchId);
    return {
      matchId: m.matchId,
      phase: m.phase,
      groupLabel: m.group ?? m.phase,
      team1: m.team1,
      team2: m.team2,
      team1Flag: getTeamFlag(m.team1),
      team2Flag: getTeamFlag(m.team2),
      team1Score: pred ? pred.team1Score : '',
      team2Score: pred ? pred.team2Score : '',
      team1PenaltyScore: pred?.team1PenaltyScore ?? '',
      team2PenaltyScore: pred?.team2PenaltyScore ?? '',
    };
  });
}

function groupIntoSections(rows: PredictionRow[]): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  for (const r of rows) {
    if (!current || current.label !== r.groupLabel) {
      current = { label: r.groupLabel, isGroup: r.phase === 'Group Stage', rows: [] };
      sections.push(current);
    }
    current.rows.push(r);
  }
  return sections;
}

function MatchRow({
  row,
  locked,
  incomplete,
  onScoreChange,
  team1Display,
  team2Display,
}: {
  row: PredictionRow;
  locked: boolean;
  incomplete: boolean;
  onScoreChange: (matchId: number, field: ScoreField, value: string) => void;
  team1Display?: string;
  team2Display?: string;
}) {
  const team1Empty = incomplete && row.team1Score === '';
  const team2Empty = incomplete && row.team2Score === '';
  const isKnockout = row.matchId > 72;
  const predictedDraw =
    row.team1Score !== '' &&
    row.team2Score !== '' &&
    row.team1Score === row.team2Score;
  const showPenaltyInputs = isKnockout && predictedDraw;
  const pen1Empty =
    incomplete && showPenaltyInputs && row.team1PenaltyScore === '';
  const pen2Empty =
    incomplete && showPenaltyInputs && row.team2PenaltyScore === '';

  // For knockout rows, use resolved display names; fall back to raw ref
  const name1 = team1Display !== undefined ? team1Display : row.team1;
  const name2 = team2Display !== undefined ? team2Display : row.team2;
  const flag1 = team1Display !== undefined ? getTeamFlag(team1Display) : row.team1Flag;
  const flag2 = team2Display !== undefined ? getTeamFlag(team2Display) : row.team2Flag;
  const isTbd1 = team1Display !== undefined && team1Display === '';
  const isTbd2 = team2Display !== undefined && team2Display === '';

  return (
    <div
      data-match-id={row.matchId}
      className={`border-b border-gray-100 transition px-3 py-3 ${
        incomplete ? 'bg-red-50' : 'hover:bg-fifa-sky/5'
      }`}
    >
      <div className="flex items-center gap-2">
        {/* Match number */}
        <span className="text-gray-400 text-xs w-6 shrink-0 hidden sm:block">{row.matchId}</span>

        {/* Home team */}
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          {!isTbd1 && <span className="text-xl sm:text-2xl leading-none shrink-0">{flag1}</span>}
          <span className={`text-sm sm:text-base font-medium truncate ${isTbd1 ? 'text-gray-400 italic' : 'text-fifa-navy'}`}>
            {isTbd1 ? 'TBD' : name1}
          </span>
        </div>

        {/* Score inputs */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <input
            type="number"
            min={0}
            value={row.team1Score}
            onChange={(e) => onScoreChange(row.matchId, 'team1Score', e.target.value)}
            disabled={locked}
            className={`w-11 sm:w-14 h-9 sm:h-10 rounded-lg border-2 text-center text-base sm:text-lg font-bold focus:outline-none disabled:bg-gray-100 disabled:text-gray-400 ${
              team1Empty
                ? 'border-red-400 bg-red-50 text-fifa-navy focus:border-red-500'
                : 'border-gray-300 text-fifa-navy focus:border-fifa-teal'
            }`}
            aria-label={`${name1 || row.team1} score`}
          />
          <span className="text-gray-400 font-bold">–</span>
          <input
            type="number"
            min={0}
            value={row.team2Score}
            onChange={(e) => onScoreChange(row.matchId, 'team2Score', e.target.value)}
            disabled={locked}
            className={`w-11 sm:w-14 h-9 sm:h-10 rounded-lg border-2 text-center text-base sm:text-lg font-bold focus:outline-none disabled:bg-gray-100 disabled:text-gray-400 ${
              team2Empty
                ? 'border-red-400 bg-red-50 text-fifa-navy focus:border-red-500'
                : 'border-gray-300 text-fifa-navy focus:border-fifa-teal'
            }`}
            aria-label={`${name2 || row.team2} score`}
          />
        </div>

        {/* Away team */}
        <div className="flex items-center gap-1.5 flex-1 min-w-0 justify-end">
          <span className={`text-sm sm:text-base font-medium truncate text-right ${isTbd2 ? 'text-gray-400 italic' : 'text-fifa-navy'}`}>
            {isTbd2 ? 'TBD' : name2}
          </span>
          {!isTbd2 && <span className="text-xl sm:text-2xl leading-none shrink-0">{flag2}</span>}
        </div>
      </div>

      {/* Penalty shootout — shown when knockout match is predicted as a draw */}
      {showPenaltyInputs && (
        <div className="mt-2 flex items-center justify-center gap-2 text-xs text-amber-700">
          <span className="font-semibold uppercase tracking-wide">Penalties</span>
          <input
            type="number"
            min={0}
            value={row.team1PenaltyScore}
            onChange={(e) => onScoreChange(row.matchId, 'team1PenaltyScore', e.target.value)}
            disabled={locked}
            className={`w-10 sm:w-12 h-7 sm:h-8 rounded border-2 text-center text-sm font-bold focus:outline-none disabled:bg-gray-100 disabled:text-gray-400 ${
              pen1Empty
                ? 'border-red-400 bg-red-50 text-fifa-navy focus:border-red-500'
                : 'border-amber-300 text-fifa-navy focus:border-amber-500'
            }`}
            aria-label={`${name1 || row.team1} penalty score`}
          />
          <span className="text-amber-500 font-bold">–</span>
          <input
            type="number"
            min={0}
            value={row.team2PenaltyScore}
            onChange={(e) => onScoreChange(row.matchId, 'team2PenaltyScore', e.target.value)}
            disabled={locked}
            className={`w-10 sm:w-12 h-7 sm:h-8 rounded border-2 text-center text-sm font-bold focus:outline-none disabled:bg-gray-100 disabled:text-gray-400 ${
              pen2Empty
                ? 'border-red-400 bg-red-50 text-fifa-navy focus:border-red-500'
                : 'border-amber-300 text-fifa-navy focus:border-amber-500'
            }`}
            aria-label={`${name2 || row.team2} penalty score`}
          />
        </div>
      )}
    </div>
  );
}

type StageTab = 'group' | 'knockout';

export default function PredictionForm({ bracketId, token, locked, groupStageLocked }: PredictionFormProps) {
  const [rows, setRows] = useState<PredictionRow[]>(() => buildRows(new Map()));
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorItems, setErrorItems] = useState<string[] | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [stageTab, setStageTab] = useState<StageTab>('group');
  const [actualScores, setActualScores] = useState<Map<number, KnockoutScore>>(new Map());

  // Tracks matches flagged as incomplete on the last submit attempt
  const [incompleteMatchIds, setIncompleteMatchIds] = useState<Set<number>>(new Set());
  // After flagging, scroll to the first problematic row
  const scrollTargetRef = useRef<number | null>(null);

  // Of the flagged matches, only those that are still actually incomplete:
  // either a regulation score is missing, or the row is a knockout draw with
  // missing / tied penalty scores.
  const activeIncomplete = useMemo(
    () =>
      new Set(
        [...incompleteMatchIds].filter((id) => {
          const row = rows.find((r) => r.matchId === id);
          if (!row) return false;
          if (row.team1Score === '' || row.team2Score === '') return true;
          const isKnockoutDraw =
            row.matchId > 72 && row.team1Score === row.team2Score;
          if (!isKnockoutDraw) return false;
          if (row.team1PenaltyScore === '' || row.team2PenaltyScore === '') return true;
          if (row.team1PenaltyScore === row.team2PenaltyScore) return true;
          return false;
        }),
      ),
    [rows, incompleteMatchIds],
  );


  // Scroll to the first incomplete row whenever new ones are flagged
  useEffect(() => {
    if (scrollTargetRef.current == null) return;
    const matchId = scrollTargetRef.current;
    scrollTargetRef.current = null;
    requestAnimationFrame(() => {
      document.querySelector(`[data-match-id="${matchId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [incompleteMatchIds]);

  useEffect(() => {
    async function fetchPredictions() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_URL}/brackets/${bracketId}/predictions`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Failed to load predictions (${res.status})`);
        const data = await res.json();
        const predictions: {
          matchId: number;
          team1Score: number;
          team2Score: number;
          team1PenaltyScore?: number;
          team2PenaltyScore?: number;
        }[] = data.predictions ?? data;
        const predMap = new Map<number, StoredPrediction>(
          predictions.map((p) => [
            p.matchId,
            {
              team1Score: p.team1Score,
              team2Score: p.team2Score,
              team1PenaltyScore: p.team1PenaltyScore,
              team2PenaltyScore: p.team2PenaltyScore,
            },
          ]),
        );
        setRows(buildRows(predMap));
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load predictions');
      } finally {
        setLoading(false);
      }
    }
    fetchPredictions();
  }, [bracketId, token]);

  useEffect(() => {
    async function fetchActualResults() {
      try {
        const res = await fetch(`${API_URL}/brackets/${bracketId}/matches`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        const matchList: {
          matchId: number;
          result:
            | {
                team1Score: number;
                team2Score: number;
                team1PenaltyScore?: number;
                team2PenaltyScore?: number;
              }
            | null;
        }[] = data.matches ?? [];
        const map = new Map<number, KnockoutScore>();
        for (const m of matchList) {
          if (!m.result) continue;
          const entry: KnockoutScore = {
            t1: m.result.team1Score,
            t2: m.result.team2Score,
          };
          if (m.result.team1PenaltyScore !== undefined && m.result.team2PenaltyScore !== undefined) {
            entry.pen1 = m.result.team1PenaltyScore;
            entry.pen2 = m.result.team2PenaltyScore;
          }
          map.set(m.matchId, entry);
        }
        setActualScores(map);
      } catch {
        // non-fatal — fall back to predictions only
      }
    }
    fetchActualResults();
  }, [bracketId, token]);

  const handleScoreChange = useCallback(
    (matchId: number, field: ScoreField, value: string) => {
      if (locked) return;
      if (groupStageLocked && matchId <= 72) return;
      const parsed = value === '' ? '' : Math.max(0, parseInt(value, 10));
      const numValue = Number.isNaN(parsed) ? '' : parsed;
      setRows((prev) =>
        prev.map((r) => {
          if (r.matchId !== matchId) return r;
          const next = { ...r, [field]: numValue };
          // If the user changes regulation scores and they are no longer a
          // draw, clear any stale penalty prediction so it doesn't leak into
          // the next submit (the resolver and backend ignore it, but we'd
          // rather not show stale values in the UI either).
          if (field === 'team1Score' || field === 'team2Score') {
            const isDraw =
              next.team1Score !== '' &&
              next.team2Score !== '' &&
              next.team1Score === next.team2Score;
            if (!isDraw) {
              next.team1PenaltyScore = '';
              next.team2PenaltyScore = '';
            }
          }
          return next;
        }),
      );
    },
    [locked, groupStageLocked],
  );

  const handleSubmit = useCallback(async () => {
    if (locked) return;

    // Detect rows where:
    //  - exactly one of the two regulation scores is filled, OR
    //  - a knockout draw is predicted but penalty inputs are partially filled,
    //    have an unbroken tie, or are missing entirely.
    const editableRows = groupStageLocked ? rows.filter((r) => r.matchId > 72) : rows;
    const incompleteRows = editableRows.filter((r) => {
      const regIncomplete = (r.team1Score === '') !== (r.team2Score === '');
      if (regIncomplete) return true;

      const isKnockoutDraw =
        r.matchId > 72 &&
        r.team1Score !== '' &&
        r.team2Score !== '' &&
        r.team1Score === r.team2Score;
      if (!isKnockoutDraw) return false;

      // Knockout draw requires a complete, non-tied penalty shootout
      if (r.team1PenaltyScore === '' || r.team2PenaltyScore === '') return true;
      if (r.team1PenaltyScore === r.team2PenaltyScore) return true;
      return false;
    });

    if (incompleteRows.length > 0) {
      setIncompleteMatchIds(new Set(incompleteRows.map((r) => r.matchId)));
      const firstRow = incompleteRows[0];
      setStageTab(firstRow.phase === 'Group Stage' ? 'group' : 'knockout');
      scrollTargetRef.current = firstRow.matchId;
      const names = incompleteRows.map((r) => `${r.team1} vs ${r.team2}`);
      if (names.length === 1) {
        setError(`Please enter both scores for: ${names[0]}.`);
        setErrorItems(null);
      } else {
        setError(`Please enter both scores for these ${names.length} matches:`);
        setErrorItems(names);
      }
      return;
    }

    setIncompleteMatchIds(new Set());
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const predictions = (groupStageLocked ? rows.filter((r) => r.matchId > 72) : rows)
        .filter((r) => r.team1Score !== '' && r.team2Score !== '')
        .map((r) => {
          const entry: {
            matchId: number;
            team1Score: number;
            team2Score: number;
            team1PenaltyScore?: number;
            team2PenaltyScore?: number;
          } = {
            matchId: r.matchId,
            team1Score: r.team1Score as number,
            team2Score: r.team2Score as number,
          };
          // Attach penalty prediction only for knockout draws with both fields filled
          if (
            r.matchId > 72 &&
            r.team1Score === r.team2Score &&
            r.team1PenaltyScore !== '' &&
            r.team2PenaltyScore !== ''
          ) {
            entry.team1PenaltyScore = r.team1PenaltyScore as number;
            entry.team2PenaltyScore = r.team2PenaltyScore as number;
          }
          return entry;
        });
      const res = await fetch(`${API_URL}/brackets/${bracketId}/predictions`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ predictions }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `Submit failed (${res.status})`);
      }
      setSuccess('Predictions saved!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save predictions');
    } finally {
      setSubmitting(false);
    }
  }, [rows, bracketId, token, locked, groupStageLocked]);

  const sections = useMemo(() => groupIntoSections(rows), [rows]);
  const visibleSections = useMemo(
    () => sections.filter((s) => (stageTab === 'group' ? s.isGroup : !s.isGroup)),
    [sections, stageTab],
  );

  // Resolved knockout team names:
  // - Round of 32 slots: derived from actual match results (falls back to user predictions)
  // - Round of 16 and beyond: derived from user's predicted knockout winners
  const resolvedKnockoutTeams = useMemo(
    () => resolveKnockoutTeams(rows, actualScores),
    [rows, actualScores],
  );

  if (loading) {
    return <p className="text-gray-500">Loading predictions…</p>;
  }

  return (
    <div>
      {locked && (
        <div className="mb-4 rounded bg-amber-50 border border-amber-200 px-4 py-2 text-amber-800 text-sm">
          🔒 Predictions are locked. You can no longer edit your predictions.
        </div>
      )}
      {!locked && groupStageLocked && stageTab === 'group' && (
        <div className="mb-4 rounded bg-amber-50 border border-amber-200 px-4 py-2 text-amber-800 text-sm">
          🔒 Group stage predictions are locked. Switch to Knockout Stage to continue editing.
        </div>
      )}
      {/* Save result popup */}
      {(success || error) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => { setSuccess(null); setError(null); setErrorItems(null); }}>
          <div
            className={`mx-4 w-full max-w-sm rounded-xl shadow-xl p-6 bg-white border-t-4 ${success ? 'border-green-500' : 'border-red-500'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="text-2xl">{success ? '✅' : '❌'}</span>
              <div className="flex-1">
                <p className={`font-semibold text-base ${success ? 'text-green-700' : 'text-red-700'}`}>
                  {success ? 'Saved!' : 'Error'}
                </p>
                <p className="text-sm text-gray-600 mt-0.5">{success ?? error}</p>
                {errorItems && (
                  <ul className="mt-2 list-disc list-inside text-sm text-gray-600 space-y-0.5">
                    {errorItems.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
              </div>
            </div>
            <button
              onClick={() => { setSuccess(null); setError(null); setErrorItems(null); }}
              className="mt-5 w-full rounded-lg bg-fifa-navy px-4 py-2 text-sm font-bold text-white hover:bg-fifa-teal transition"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Stage sub-tabs */}
      <div className="flex gap-1 mb-5 border-b border-gray-200">
        {(['group', 'knockout'] as StageTab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setStageTab(tab)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition ${
              stageTab === tab
                ? 'border-fifa-teal text-fifa-teal'
                : 'border-transparent text-gray-500 hover:text-fifa-navy hover:border-gray-300'
            }`}
          >
            {tab === 'group' ? 'Group Stage' : 'Knockout Stage'}
          </button>
        ))}
      </div>

      {visibleSections.map((section) => (
        <div key={section.label} className="mb-6">
          <div className="bg-gradient-to-r from-fifa-navy to-fifa-teal px-3 py-2 text-sm font-bold text-white rounded-t">
            {section.label}
            <span className="ml-2 text-xs font-normal text-fifa-sky/70">
              ({section.rows.length} matches)
            </span>
          </div>
          <div className="border-x border-b border-gray-200 rounded-b bg-white">
            {/* Header - hidden on mobile */}
            <div className="hidden sm:flex border-b border-gray-200 bg-gray-50/50 px-3 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider">
              <span className="w-6 shrink-0">#</span>
              <span className="flex-1">Home</span>
              <span className="w-[130px] text-center shrink-0">Score</span>
              <span className="flex-1 text-right">Away</span>
            </div>
            {section.rows.map((row) => {
              const resolved = row.matchId > 72 ? resolvedKnockoutTeams.get(row.matchId) : undefined;
              return (
                <MatchRow
                  key={row.matchId}
                  row={row}
                  locked={locked || (groupStageLocked && row.matchId <= 72)}
                  incomplete={activeIncomplete.has(row.matchId)}
                  onScoreChange={handleScoreChange}
                  team1Display={resolved?.team1}
                  team2Display={resolved?.team2}
                />
              );
            })}
          </div>
          {section.isGroup && (
            <GroupStandings groupName={section.label} matches={section.rows} />
          )}
        </div>
      ))}

      {!locked && (
        <div className="mt-4">
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="w-full sm:w-auto rounded-lg bg-fifa-coral px-6 py-3 text-sm font-bold text-white shadow hover:bg-red-500 transition disabled:opacity-50"
          >
            {submitting ? 'Saving…' : 'Save Predictions'}
          </button>
        </div>
      )}
    </div>
  );
}
