import { useAuth } from '../contexts/AuthContext';
import { Navigate } from 'react-router-dom';

export default function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-fifa-dark text-white text-lg">Loading...</div>;
  }

  if (isAuthenticated) {
    return <Navigate to="/brackets" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-fifa-navy via-fifa-teal to-fifa-dark">
      <div className="text-center">
        <div className="mb-4 text-5xl">⚽</div>
        <h1 className="mb-2 text-3xl font-black text-white">World Cup 2026</h1>
        <p className="mb-8 text-fifa-gold font-semibold uppercase tracking-widest text-sm">Bracket Predictions</p>
        <button
          onClick={login}
          className="rounded-lg bg-white px-8 py-3 text-fifa-navy font-bold shadow-lg hover:bg-gray-100 transition"
        >
          Sign in with Google
        </button>
      </div>
    </div>
  );
}
