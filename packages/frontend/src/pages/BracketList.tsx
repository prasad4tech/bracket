import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import CreateBracketForm from '../components/CreateBracketForm';

const API_URL = import.meta.env.VITE_API_URL;

interface Bracket {
  bracketId: string;
  name: string;
  locked: boolean;
}

export default function BracketListPage() {
  const { token, user } = useAuth();
  const [brackets, setBrackets] = useState<Bracket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = user?.role === 'super_admin';

  async function fetchBrackets() {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/brackets`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Failed to load brackets (${res.status})`);
      const data = await res.json();
      setBrackets(data.brackets ?? data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load brackets');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBrackets();
  }, [token]);

  async function handleDelete(bracketId: string, name: string) {
    if (!confirm(`Delete bracket "${name}" and all its data? This cannot be undone.`)) return;
    try {
      const res = await fetch(`${API_URL}/brackets/${bracketId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
      fetchBrackets();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete bracket');
    }
  }

  return (
    <div className="min-h-screen">
      <div className="bg-gradient-to-r from-fifa-navy to-fifa-teal px-4 py-8">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-3xl font-bold text-white">⚽ My Brackets</h1>
          <p className="mt-1 text-fifa-sky/70 text-sm">World Cup 2026 Prediction Brackets</p>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 py-6">
        {isSuperAdmin && token && (
          <CreateBracketForm token={token} userEmail={user?.email} onCreated={fetchBrackets} />
        )}

        {loading && <p className="text-gray-500">Loading brackets…</p>}

        {error && <p className="text-fifa-coral">{error}</p>}

        {!loading && !error && brackets.length === 0 && (
          <div className="rounded-lg border-2 border-dashed border-gray-300 p-8 text-center">
            {!token ? (
              <p className="text-gray-500">
                <Link to="/login" className="text-fifa-teal font-semibold hover:underline">Sign in</Link> to view your brackets.
              </p>
            ) : (
              <p className="text-gray-500">No brackets yet.</p>
            )}
          </div>
        )}

        {!loading && brackets.length > 0 && (
          <ul className="space-y-3">
            {brackets.map((b) => (
              <li key={b.bracketId} className="flex items-center gap-2">
                <Link
                  to={`/brackets/${b.bracketId}`}
                  className="flex flex-1 items-center justify-between rounded-lg border border-gray-200 bg-white px-5 py-4 shadow-sm transition hover:shadow-md hover:border-fifa-teal/30"
                >
                  <span className="font-semibold text-fifa-navy">{b.name}</span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wide ${
                      b.locked
                        ? 'bg-fifa-coral/10 text-fifa-coral'
                        : 'bg-green-50 text-green-600'
                    }`}
                  >
                    {b.locked ? '🔒 Locked' : '🟢 Open'}
                  </span>
                </Link>
                {isSuperAdmin && (
                  <button
                    onClick={() => handleDelete(b.bracketId, b.name)}
                    className="rounded-lg border border-red-200 bg-white px-3 py-4 text-fifa-coral hover:bg-red-50 transition"
                    title="Delete bracket"
                  >
                    🗑
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
