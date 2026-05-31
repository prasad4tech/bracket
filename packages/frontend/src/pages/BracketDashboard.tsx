import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import type { PointsConfig } from '@worldcup/shared';
import { useAuth } from '../contexts/AuthContext';
import PredictionForm from '../components/PredictionForm';
import Leaderboard from '../components/Leaderboard';
import AdminPanel from '../components/AdminPanel';
import AllPredictions from '../components/AllPredictions';
import MatchSchedule from '../components/MatchSchedule';

const API_URL = import.meta.env.VITE_API_URL;

interface Bracket {
  bracketId: string;
  name: string;
  locked: boolean;
  lockedAt: string | null;
  groupStageLocked: boolean;
  groupStageLockedAt: string | null;
  adminEmail: string;
  pointsConfig: PointsConfig;
  createdAt: string;
}

type Tab = 'predictions' | 'all-predictions' | 'leaderboard' | 'matches' | 'admin';

export default function BracketDashboard() {
  const { bracketId } = useParams<{ bracketId: string }>();
  const { token, user } = useAuth();
  const [bracket, setBracket] = useState<Bracket | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('predictions');

  const isSuperAdmin = user?.role === 'super_admin';

  useEffect(() => {
    async function fetchBracket() {
      if (!token || !bracketId) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_URL}/brackets/${bracketId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Failed to load bracket (${res.status})`);
        const data = await res.json();
        setBracket(data.bracket ?? data);
        setIsAdmin(data.isAdmin ?? false);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load bracket');
      } finally {
        setLoading(false);
      }
    }
    fetchBracket();
  }, [token, bracketId]);

  const tabs: { key: Tab; label: string; adminOnly?: boolean }[] = [
    { key: 'predictions', label: 'My Predictions' },
    { key: 'all-predictions', label: 'All Predictions' },
    { key: 'leaderboard', label: 'Leaderboard' },
    { key: 'matches', label: 'Matches' },
    { key: 'admin', label: 'Admin', adminOnly: true },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdmin);

  if (loading) {
    return <div className="mx-auto max-w-4xl px-4 py-8 text-gray-500">Loading bracket…</div>;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-red-600">{error}</p>
        <Link to="/brackets" className="mt-2 inline-block text-blue-600 hover:underline">
          ← Back to brackets
        </Link>
      </div>
    );
  }

  if (!bracket) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-gray-500">Bracket not found.</p>
        <Link to="/brackets" className="mt-2 inline-block text-blue-600 hover:underline">
          ← Back to brackets
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="bg-gradient-to-r from-fifa-navy to-fifa-teal px-4 py-6">
        <div className="mx-auto max-w-4xl">
          <Link to="/brackets" className="mb-3 inline-block text-sm text-fifa-sky hover:text-white transition">
            ← Back to brackets
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-white">{bracket.name}</h1>
            {bracket.locked ? (
              <span className="rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wide bg-fifa-coral/20 text-fifa-coral border border-fifa-coral/40">
                🔒 Locked
              </span>
            ) : bracket.groupStageLocked ? (
              <span className="rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wide bg-amber-400/20 text-amber-300 border border-amber-400/40">
                🔒 Group Stage Locked
              </span>
            ) : (
              <span className="rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wide bg-green-400/20 text-green-300 border border-green-400/40">
                🟢 Open
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-10">
        <div className="mx-auto max-w-4xl">
          <nav className="flex gap-1 px-4 overflow-x-auto" aria-label="Bracket tabs">
            {visibleTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`whitespace-nowrap px-4 py-3 text-sm font-semibold transition border-b-2 ${
                  activeTab === tab.key
                    ? 'border-fifa-coral text-fifa-coral'
                    : 'border-transparent text-gray-500 hover:text-fifa-navy hover:border-gray-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/* Content */}
      <div className="mx-auto max-w-4xl px-4 py-6">
        {activeTab === 'predictions' && token && bracketId && (
          <PredictionForm bracketId={bracketId} token={token} locked={bracket.locked} groupStageLocked={bracket.groupStageLocked} />
        )}
        {activeTab === 'all-predictions' && token && bracketId && (
          <AllPredictions bracketId={bracketId} token={token} locked={bracket.locked} groupStageLocked={bracket.groupStageLocked} isAdmin={isAdmin} />
        )}
        {activeTab === 'leaderboard' && token && bracketId && (
          <Leaderboard bracketId={bracketId} token={token} />
        )}
        {activeTab === 'matches' && token && bracketId && (
          <MatchSchedule bracketId={bracketId} token={token} />
        )}
        {activeTab === 'admin' && isAdmin && token && bracketId && (
          <AdminPanel bracketId={bracketId} token={token} bracket={bracket} isSuperAdmin={isSuperAdmin}
            onBracketUpdate={(updates) => setBracket((prev) => prev ? { ...prev, ...updates } : prev)}
          />
        )}
      </div>
    </div>
  );
}
