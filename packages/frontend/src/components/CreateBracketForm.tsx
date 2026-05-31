import { useState, type FormEvent } from 'react';

const API_URL = import.meta.env.VITE_API_URL;

interface CreateBracketFormProps {
  token: string;
  userEmail?: string;
  onCreated: () => void;
}

export default function CreateBracketForm({ token, userEmail, onCreated }: CreateBracketFormProps) {
  const [name, setName] = useState('');
  const [adminEmail, setAdminEmail] = useState(userEmail ?? '');
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    setSubmitting(true);

    try {
      const res = await fetch(`${API_URL}/brackets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: name.trim(), adminEmail: adminEmail.trim() }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const msg = data?.error?.message ?? `Request failed (${res.status})`;
        setStatus({ type: 'error', message: msg });
        return;
      }

      setStatus({ type: 'success', message: 'Bracket created successfully.' });
      setName('');
      setAdminEmail('');
      onCreated();
    } catch {
      setStatus({ type: 'error', message: 'Network error. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mb-8 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold">Create New Bracket</h2>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="bracket-name" className="mb-1 block text-sm font-medium text-gray-700">
            Bracket Name
          </label>
          <input
            id="bracket-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="e.g. Office Pool 2026"
          />
        </div>
        <div className="flex-1">
          <label htmlFor="admin-email" className="mb-1 block text-sm font-medium text-gray-700">
            Admin Email
          </label>
          <input
            id="admin-email"
            type="email"
            required
            value={adminEmail}
            onChange={(e) => setAdminEmail(e.target.value)}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="admin@example.com"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="rounded bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {submitting ? 'Creating…' : 'Create'}
        </button>
      </div>
      {status && (
        <p className={`mt-3 text-sm ${status.type === 'error' ? 'text-red-600' : 'text-green-600'}`}>
          {status.message}
        </p>
      )}
    </form>
  );
}
