import { useEffect, useState, useCallback } from 'react';
import {
  DEFAULT_POINTS_CONFIG,
  KNOCKOUT_PHASES,
  isKnockoutMatch,
  normalizePointsConfig,
  type KnockoutPhase,
  type PhasePoints,
  type PointsConfig,
} from '@worldcup/shared';

const API_URL = import.meta.env.VITE_API_URL;

interface AdminPanelProps {
  bracketId: string;
  token: string;
  bracket: {
    locked: boolean;
    groupStageLocked: boolean;
    pointsConfig: PointsConfig;
  };
  isSuperAdmin?: boolean;
  onBracketUpdate?: (updates: { locked?: boolean; groupStageLocked?: boolean }) => void;
}

type MemberStatus = 'unpaid' | 'paid';

interface Participant {
  email: string;
  name: string;
  status: MemberStatus;
  role: string;
}

function Feedback({ error, success }: { error: string | null; success: string | null }) {
  return (
    <>
      {error && (
        <p className="mt-1 text-sm text-red-600">{error}</p>
      )}
      {success && (
        <p className="mt-1 text-sm text-green-600">{success}</p>
      )}
    </>
  );
}

function PhasePointsRow({
  label,
  values,
  onChange,
  labelClass,
  inputClass,
}: {
  label: string;
  values: PhasePoints;
  onChange: (field: keyof PhasePoints, value: number) => void;
  labelClass: string;
  inputClass: string;
}) {
  return (
    <div className="mb-3">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className={labelClass}>Correct Result</label>
          <input
            type="number"
            min={0}
            value={values.correctResult}
            onChange={(e) => onChange('correctResult', parseInt(e.target.value, 10) || 0)}
            className={inputClass}
            aria-label={`${label} correct result points`}
          />
        </div>
        <div>
          <label className={labelClass}>Correct Goal Diff</label>
          <input
            type="number"
            min={0}
            value={values.correctGoalDiff}
            onChange={(e) => onChange('correctGoalDiff', parseInt(e.target.value, 10) || 0)}
            className={inputClass}
            aria-label={`${label} correct goal difference points`}
          />
        </div>
        <div>
          <label className={labelClass}>Correct Score Line</label>
          <input
            type="number"
            min={0}
            value={values.correctScoreLine}
            onChange={(e) => onChange('correctScoreLine', parseInt(e.target.value, 10) || 0)}
            className={inputClass}
            aria-label={`${label} correct score line points`}
          />
        </div>
      </div>
    </div>
  );
}

export default function AdminPanel({ bracketId, token, bracket, isSuperAdmin, onBracketUpdate }: AdminPanelProps) {
  // Invite state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  // Participants state
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [participantsLoading, setParticipantsLoading] = useState(true);
  const [participantsError, setParticipantsError] = useState<string | null>(null);

  // Lock state
  const [locked, setLocked] = useState(bracket?.locked ?? false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockSuccess, setLockSuccess] = useState<string | null>(null);
  const [locking, setLocking] = useState(false);

  // Group stage lock state
  const [groupStageLocked, setGroupStageLocked] = useState(bracket?.groupStageLocked ?? false);
  const [groupStageLockError, setGroupStageLockError] = useState<string | null>(null);
  const [groupStageLockSuccess, setGroupStageLockSuccess] = useState<string | null>(null);
  const [groupStageLocking, setGroupStageLocking] = useState(false);

  // Points config state — normalize so legacy/partial configs always have every field
  const [pointsConfig, setPointsConfig] = useState<PointsConfig>(() =>
    normalizePointsConfig(bracket?.pointsConfig ?? DEFAULT_POINTS_CONFIG),
  );
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Match result state
  const [matchId, setMatchId] = useState<number | ''>('');
  const [team1Score, setTeam1Score] = useState<number | ''>('');
  const [team2Score, setTeam2Score] = useState<number | ''>('');
  const [team1PenaltyScore, setTeam1PenaltyScore] = useState<number | ''>('');
  const [team2PenaltyScore, setTeam2PenaltyScore] = useState<number | ''>('');
  const [resultError, setResultError] = useState<string | null>(null);
  const [resultSuccess, setResultSuccess] = useState<string | null>(null);
  const [submittingResult, setSubmittingResult] = useState(false);

  // Penalties only apply when entering a knockout match that ended level
  const showPenaltyInputs =
    typeof matchId === 'number' &&
    isKnockoutMatch(matchId) &&
    team1Score !== '' &&
    team2Score !== '' &&
    team1Score === team2Score;

  // Fetch participants
  const fetchParticipants = useCallback(async () => {
    setParticipantsLoading(true);
    setParticipantsError(null);
    try {
      const res = await fetch(`${API_URL}/brackets/${bracketId}/participants`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Failed to load participants (${res.status})`);
      const data = await res.json();
      setParticipants(data.participants ?? data);
    } catch (err: unknown) {
      setParticipantsError(err instanceof Error ? err.message : 'Failed to load participants');
    } finally {
      setParticipantsLoading(false);
    }
  }, [bracketId, token]);

  useEffect(() => {
    fetchParticipants();
  }, [fetchParticipants]);

  // Invite handler
  const handleInvite = async () => {
    setInviteError(null);
    setInviteSuccess(null);
    if (!inviteEmail.trim()) {
      setInviteError('Email is required');
      return;
    }
    setInviting(true);
    try {
      const res = await fetch(`${API_URL}/brackets/${bracketId}/invites`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: inviteEmail.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `Invite failed (${res.status})`);
      }
      setInviteSuccess(`${inviteEmail.trim()} added to bracket`);
      setInviteEmail('');
      fetchParticipants();
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setInviting(false);
    }
  };

  // Status cycle handler
  const handleStatusCycle = async (email: string, currentStatus: MemberStatus) => {
    const nextStatus: MemberStatus = currentStatus === 'unpaid' ? 'paid' : 'unpaid';
    try {
      const res = await fetch(
        `${API_URL}/brackets/${bracketId}/participants/${encodeURIComponent(email)}/status`,
        {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      if (!res.ok) throw new Error(`Failed to update status (${res.status})`);
      setParticipants((prev) =>
        prev.map((p) => (p.email === email ? { ...p, status: nextStatus } : p)),
      );
    } catch (err: unknown) {
      setParticipantsError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  // Lock/unlock handler
  const handleLockToggle = async () => {
    setLockError(null);
    setLockSuccess(null);
    setLocking(true);
    try {
      const res = await fetch(`${API_URL}/brackets/${bracketId}/lock`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ locked: !locked }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `Lock toggle failed (${res.status})`);
      }
      setLocked(!locked);
      setLockSuccess(`Bracket ${!locked ? 'locked' : 'unlocked'} successfully`);
      onBracketUpdate?.({ locked: !locked });
    } catch (err: unknown) {
      setLockError(err instanceof Error ? err.message : 'Failed to toggle lock');
    } finally {
      setLocking(false);
    }
  };

  // Group stage lock/unlock handler
  const handleGroupStageLockToggle = async () => {
    setGroupStageLockError(null);
    setGroupStageLockSuccess(null);
    setGroupStageLocking(true);
    try {
      const res = await fetch(`${API_URL}/brackets/${bracketId}/group-stage-lock`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ groupStageLocked: !groupStageLocked }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `Group stage lock toggle failed (${res.status})`);
      }
      setGroupStageLocked(!groupStageLocked);
      setGroupStageLockSuccess(`Group stage ${!groupStageLocked ? 'locked' : 'unlocked'} successfully`);
      onBracketUpdate?.({ groupStageLocked: !groupStageLocked });
    } catch (err: unknown) {
      setGroupStageLockError(err instanceof Error ? err.message : 'Failed to toggle group stage lock');
    } finally {
      setGroupStageLocking(false);
    }
  };

  // Points config handler
  const handleSaveConfig = async () => {
    setConfigError(null);
    setConfigSuccess(null);
    setSavingConfig(true);
    try {
      const res = await fetch(`${API_URL}/brackets/${bracketId}/config`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ pointsConfig }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `Config update failed (${res.status})`);
      }
      setConfigSuccess('Points configuration saved');
    } catch (err: unknown) {
      setConfigError(err instanceof Error ? err.message : 'Failed to save config');
    } finally {
      setSavingConfig(false);
    }
  };

  // Match result handler
  const handleSubmitResult = async () => {
    setResultError(null);
    setResultSuccess(null);
    if (matchId === '' || team1Score === '' || team2Score === '') {
      setResultError('All fields are required');
      return;
    }
    if (showPenaltyInputs && (team1PenaltyScore === '' || team2PenaltyScore === '')) {
      setResultError('Penalty scores are required for a drawn knockout match');
      return;
    }
    if (showPenaltyInputs && team1PenaltyScore === team2PenaltyScore) {
      setResultError('Penalty shootout cannot end in a tie');
      return;
    }
    setSubmittingResult(true);
    try {
      const payload: Record<string, number> = { team1Score, team2Score };
      if (showPenaltyInputs) {
        payload.team1PenaltyScore = team1PenaltyScore as number;
        payload.team2PenaltyScore = team2PenaltyScore as number;
      }
      const res = await fetch(`${API_URL}/brackets/${bracketId}/results/${matchId}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `Result submission failed (${res.status})`);
      }
      setResultSuccess(`Result saved for match ${matchId}`);
      setMatchId('');
      setTeam1Score('');
      setTeam2Score('');
      setTeam1PenaltyScore('');
      setTeam2PenaltyScore('');
    } catch (err: unknown) {
      setResultError(err instanceof Error ? err.message : 'Failed to submit result');
    } finally {
      setSubmittingResult(false);
    }
  };

  const sectionClass = 'rounded border border-gray-200 bg-white p-4';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';
  const inputClass = 'w-full rounded border border-gray-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none';
  const btnPrimary = 'rounded bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';

  return (
    <div className="space-y-6">
      {/* Add Participant Form */}
      <section className={sectionClass}>
        <h3 className="mb-3 text-lg font-semibold text-gray-900">Add Participant</h3>
        <div className="flex gap-2">
          <input
            type="email"
            placeholder="participant@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className={`${inputClass} flex-1`}
            aria-label="Participant email"
          />
          <button onClick={handleInvite} disabled={inviting} className={btnPrimary}>
            {inviting ? 'Adding…' : 'Add'}
          </button>
        </div>
        <Feedback error={inviteError} success={inviteSuccess} />
      </section>

      {/* Participant List */}
      <section className={sectionClass}>
        <h3 className="mb-3 text-lg font-semibold text-gray-900">Participants</h3>
        {participantsLoading ? (
          <p className="text-sm text-gray-500">Loading participants…</p>
        ) : participantsError ? (
          <p className="text-sm text-red-600">{participantsError}</p>
        ) : participants.length === 0 ? (
          <p className="text-sm text-gray-500">No participants yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {participants.map((p) => {
              const statusConfig = {
                unpaid: { label: '✓ Unpaid', bg: 'bg-blue-100 text-blue-700 hover:bg-blue-200' },
                paid: { label: '✓ Paid', bg: 'bg-green-100 text-green-700 hover:bg-green-200' },
              }[p.status] ?? { label: p.status, bg: 'bg-gray-100 text-gray-700' };

              return (
                <li key={p.email} className="flex items-center justify-between py-2">
                  <div>
                    <span className="text-sm font-medium text-gray-900">{p.name || p.email}</span>
                    {p.name && p.name !== p.email && (
                      <span className="ml-2 text-xs text-gray-500">{p.email}</span>
                    )}
                    {p.role === 'bracket_admin' && (
                      <span className="ml-2 text-xs text-fifa-teal font-medium">Admin</span>
                    )}
                  </div>
                  <button
                    onClick={() => handleStatusCycle(p.email, p.status)}
                    className={`rounded px-3 py-1 text-xs font-medium ${statusConfig.bg}`}
                    title="Click to cycle status"
                  >
                    {statusConfig.label}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Lock/Unlock */}
      <section className={sectionClass}>
        <h3 className="mb-3 text-lg font-semibold text-gray-900">Bracket Lock</h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded border border-gray-100 bg-gray-50 px-3 py-2">
            <div>
              <p className="text-sm font-medium text-gray-700">Group Stage</p>
              <p className="text-xs text-gray-500">Locks prediction entry for group stage matches only</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={groupStageLocked ? 'text-xs font-medium text-red-600' : 'text-xs font-medium text-green-600'}>
                {groupStageLocked ? 'Locked' : 'Open'}
              </span>
              <button
                onClick={handleGroupStageLockToggle}
                disabled={groupStageLocking || locked}
                className={`rounded px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 ${groupStageLocked ? 'bg-green-600 hover:bg-green-700' : 'bg-amber-600 hover:bg-amber-700'}`}
              >
                {groupStageLocking ? 'Updating…' : groupStageLocked ? 'Unlock Group Stage' : 'Lock Group Stage'}
              </button>
            </div>
          </div>
          <Feedback error={groupStageLockError} success={groupStageLockSuccess} />

          <div className="flex items-center justify-between rounded border border-gray-100 bg-gray-50 px-3 py-2">
            <div>
              <p className="text-sm font-medium text-gray-700">Entire Bracket</p>
              <p className="text-xs text-gray-500">Locks all prediction entry including knockout stage</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={locked ? 'text-xs font-medium text-red-600' : 'text-xs font-medium text-green-600'}>
                {locked ? 'Locked' : 'Open'}
              </span>
              <button
                onClick={handleLockToggle}
                disabled={locking}
                className={`rounded px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 ${locked ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}
              >
                {locking ? 'Updating…' : locked ? 'Unlock Bracket' : 'Lock Bracket'}
              </button>
            </div>
          </div>
          <Feedback error={lockError} success={lockSuccess} />
        </div>
      </section>

      {/* Points Configuration */}
      <section className={sectionClass}>
        <h3 className="mb-3 text-lg font-semibold text-gray-900">Points Configuration</h3>

        {/* Group Stage */}
        <PhasePointsRow
          label="Group Stage"
          values={{
            correctResult: pointsConfig.correctResult,
            correctGoalDiff: pointsConfig.correctGoalDiff,
            correctScoreLine: pointsConfig.correctScoreLine,
          }}
          onChange={(field, value) =>
            setPointsConfig((c) => ({ ...c, [field]: value }))
          }
          labelClass={labelClass}
          inputClass={inputClass}
        />

        {/* Per-knockout-phase */}
        {KNOCKOUT_PHASES.map((phase) => (
          <PhasePointsRow
            key={phase}
            label={phase}
            values={pointsConfig.knockoutPoints[phase]}
            onChange={(field, value) =>
              setPointsConfig((c) => ({
                ...c,
                knockoutPoints: {
                  ...c.knockoutPoints,
                  [phase]: { ...c.knockoutPoints[phase], [field]: value },
                },
              }))
            }
            labelClass={labelClass}
            inputClass={inputClass}
          />
        ))}

        {/* Penalty bonus — applies across all knockout stages */}
        <div className="mt-5 mb-2">
          <p className="text-sm font-semibold text-gray-700">Penalty Shootout Bonus</p>
          <p className="text-xs text-gray-500">Applied in addition to the regulation points when a knockout match goes to a penalty shootout and the user predicted a regulation draw.</p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Correct Winner</label>
            <input
              type="number"
              min={0}
              value={pointsConfig.correctPenaltyWinner}
              onChange={(e) =>
                setPointsConfig((c) => ({ ...c, correctPenaltyWinner: parseInt(e.target.value, 10) || 0 }))
              }
              className={inputClass}
              aria-label="Correct penalty winner points"
            />
          </div>
          <div>
            <label className={labelClass}>Correct Pen Diff</label>
            <input
              type="number"
              min={0}
              value={pointsConfig.correctPenaltyGoalDiff}
              onChange={(e) =>
                setPointsConfig((c) => ({ ...c, correctPenaltyGoalDiff: parseInt(e.target.value, 10) || 0 }))
              }
              className={inputClass}
              aria-label="Correct penalty goal diff points"
            />
          </div>
          <div>
            <label className={labelClass}>Correct Pen Score</label>
            <input
              type="number"
              min={0}
              value={pointsConfig.correctPenaltyScoreLine}
              onChange={(e) =>
                setPointsConfig((c) => ({ ...c, correctPenaltyScoreLine: parseInt(e.target.value, 10) || 0 }))
              }
              className={inputClass}
              aria-label="Exact penalty score points"
            />
          </div>
        </div>

        <button onClick={handleSaveConfig} disabled={savingConfig} className={`mt-3 ${btnPrimary}`}>
          {savingConfig ? 'Saving…' : 'Save Configuration'}
        </button>
        <Feedback error={configError} success={configSuccess} />
      </section>

      {/* Match Result Entry (Super Admin only — results are global) */}
      {isSuperAdmin && (
      <section className={sectionClass}>
        <h3 className="mb-3 text-lg font-semibold text-gray-900">Enter Match Result</h3>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Match ID (1–104)</label>
            <input
              type="number"
              min={1}
              max={104}
              value={matchId}
              onChange={(e) => setMatchId(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
              className={inputClass}
              aria-label="Match ID"
            />
          </div>
          <div>
            <label className={labelClass}>Team 1 Score</label>
            <input
              type="number"
              min={0}
              value={team1Score}
              onChange={(e) => setTeam1Score(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
              className={inputClass}
              aria-label="Team 1 score"
            />
          </div>
          <div>
            <label className={labelClass}>Team 2 Score</label>
            <input
              type="number"
              min={0}
              value={team2Score}
              onChange={(e) => setTeam2Score(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
              className={inputClass}
              aria-label="Team 2 score"
            />
          </div>
        </div>
        {showPenaltyInputs && (
          <div className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-3">
            <p className="mb-2 text-sm font-semibold text-amber-800">
              Knockout match drawn — enter penalty shootout score
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Team 1 Penalties</label>
                <input
                  type="number"
                  min={0}
                  value={team1PenaltyScore}
                  onChange={(e) =>
                    setTeam1PenaltyScore(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                  }
                  className={inputClass}
                  aria-label="Team 1 penalty score"
                />
              </div>
              <div>
                <label className={labelClass}>Team 2 Penalties</label>
                <input
                  type="number"
                  min={0}
                  value={team2PenaltyScore}
                  onChange={(e) =>
                    setTeam2PenaltyScore(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                  }
                  className={inputClass}
                  aria-label="Team 2 penalty score"
                />
              </div>
            </div>
          </div>
        )}
        <button onClick={handleSubmitResult} disabled={submittingResult} className={`mt-3 ${btnPrimary}`}>
          {submittingResult ? 'Submitting…' : 'Submit Result'}
        </button>
        <Feedback error={resultError} success={resultSuccess} />
      </section>
      )}
    </div>
  );
}
