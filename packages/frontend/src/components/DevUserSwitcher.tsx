import { useAuth } from '../contexts/AuthContext';

export default function DevUserSwitcher() {
  const { user, switchDevUser, devUsers } = useAuth();

  if (!switchDevUser || !devUsers) return null;

  return (
    <div className="bg-yellow-100 border-b border-yellow-300 px-4 py-2 flex items-center gap-3 text-sm">
      <span className="font-medium text-yellow-800">Dev Mode</span>
      <select
        value={user?.email ?? ''}
        onChange={(e) => switchDevUser(e.target.value)}
        className="rounded border border-yellow-400 bg-white px-2 py-1 text-sm"
      >
        {devUsers.map((email) => (
          <option key={email} value={email}>{email}</option>
        ))}
      </select>
      {user && (
        <span className="text-yellow-700">
          Role: <span className="font-mono">{user.role}</span>
        </span>
      )}
    </div>
  );
}
