import { BrowserRouter, Routes, Route, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import DevUserSwitcher from './components/DevUserSwitcher';
import LoginPage from './pages/Login';
import BracketListPage from './pages/BracketList';
import BracketDashboard from './pages/BracketDashboard';
import { useEffect, useState } from 'react';

function HomePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-fifa-navy via-fifa-teal to-fifa-dark">
      <div className="text-center px-4">
        <div className="mb-4 text-6xl">⚽</div>
        <h1 className="mb-2 text-5xl font-black text-white tracking-tight">
          World Cup 2026
        </h1>
        <p className="mb-1 text-lg font-semibold text-fifa-gold uppercase tracking-widest">
          USA · Mexico · Canada
        </p>
        <p className="mb-10 text-base text-fifa-sky/80">Bracket Prediction System</p>
        <div className="flex gap-4 justify-center">
          <a href="/login" className="rounded-lg bg-fifa-coral px-8 py-3 text-white font-bold shadow-lg hover:bg-red-500 transition">
            Sign In
          </a>
          <a href="/brackets" className="rounded-lg border-2 border-fifa-gold/60 bg-white/10 px-8 py-3 text-white font-bold hover:bg-white/20 transition">
            My Brackets
          </a>
        </div>
      </div>
    </div>
  );
}

function AuthCallback() {
  const { handleOAuthCode } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState(false);

  useEffect(() => {
    const code = searchParams.get('code');
    if (!code) { navigate('/', { replace: true }); return; }

    handleOAuthCode(code).then((success) => {
      if (success) {
        navigate('/brackets', { replace: true });
      } else {
        setError(true);
      }
    });
  }, []);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-fifa-dark text-white text-center px-4">
        <div>
          <p className="text-fifa-coral text-lg mb-4">Sign in failed</p>
          <a href="/login" className="text-fifa-sky underline">Try again</a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-fifa-dark text-white text-lg">
      Signing in...
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DevUserSwitcher />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/brackets" element={<BracketListPage />} />
          <Route path="/brackets/:bracketId" element={<BracketDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
