import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { setDevUser, getDevUser } from '../lib/dev-auth';

interface User {
  email: string;
  name: string;
  picture: string;
  role: string;
}

interface AuthState {
  accessToken: string | null;
  idToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
}

interface AuthContextValue {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
  token: string | null;
  login: () => void;
  logout: () => void;
  handleOAuthCode: (code: string) => Promise<boolean>;
  switchDevUser?: (email: string) => void;
  devUsers?: string[];
}

const AuthContext = createContext<AuthContextValue | null>(null);

const COGNITO_DOMAIN = import.meta.env.VITE_COGNITO_DOMAIN;
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID;
const REDIRECT_URI = import.meta.env.VITE_COGNITO_REDIRECT_URI;
const API_URL = import.meta.env.VITE_API_URL;
const DEV_MODE = import.meta.env.VITE_DEV_AUTH === 'true';

function buildCognitoAuthorizeUrl(): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    identity_provider: 'Google',
    scope: 'openid email profile',
  });
  return `${COGNITO_DOMAIN}/oauth2/authorize?${params.toString()}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>({
    accessToken: null, idToken: null, refreshToken: null, expiresAt: null,
  });
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [devUserEmail, setDevUserEmail] = useState(() => getDevUser());
  const [devUserList, setDevUserList] = useState<string[]>([]);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch dev user list
  useEffect(() => {
    if (!DEV_MODE) return;
    fetch(`${API_URL}/dev/users`)
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data?.users) setDevUserList(data.users.map((u: { email: string }) => u.email)); })
      .catch(() => {});
  }, []);

  const clearAuth = useCallback(() => {
    setAuthState({ accessToken: null, idToken: null, refreshToken: null, expiresAt: null });
    setUser(null);
    if (refreshTimerRef.current) { clearTimeout(refreshTimerRef.current); refreshTimerRef.current = null; }
  }, []);

  // Dev mode auto-login
  useEffect(() => {
    if (!DEV_MODE) { setIsLoading(false); return; }
    const fakeToken = 'dev-token';
    setAuthState({ accessToken: fakeToken, idToken: fakeToken, refreshToken: null, expiresAt: Date.now() + 86400_000 });
    fetch(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${fakeToken}`, 'X-Dev-User': devUserEmail } })
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data) setUser(data.user ?? data); })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  // Exchange OAuth code for tokens — called by the callback page
  const handleOAuthCode = useCallback(async (code: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_URL}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, redirectUri: REDIRECT_URI }),
      });
      if (!res.ok) return false;

      const data = await res.json();
      const tokens = data.tokens ?? data;
      const apiToken = tokens.idToken ?? tokens.accessToken;
      const expiresAt = Date.now() + (tokens.expiresIn ?? 3600) * 1000;

      setAuthState({
        accessToken: apiToken,
        idToken: tokens.idToken,
        refreshToken: tokens.refreshToken,
        expiresAt,
      });

      // Fetch user profile
      const meRes = await fetch(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${apiToken}` },
      });
      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user ?? meData);
      }

      return true;
    } catch {
      return false;
    }
  }, []);

  const login = useCallback(() => {
    window.location.href = buildCognitoAuthorizeUrl();
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    const params = new URLSearchParams({ client_id: CLIENT_ID, logout_uri: REDIRECT_URI });
    window.location.href = `${COGNITO_DOMAIN}/logout?${params.toString()}`;
  }, [clearAuth]);

  const switchDevUser = useCallback(async (email: string) => {
    setDevUserEmail(email);
    setDevUser(email);
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/me`, {
        headers: { Authorization: 'Bearer dev-token', 'X-Dev-User': email },
      });
      if (res.ok) { const data = await res.json(); setUser(data.user ?? data); }
    } catch {}
    setIsLoading(false);
    window.location.href = '/brackets';
  }, []);

  const value: AuthContextValue = {
    isAuthenticated: !!authState.accessToken,
    isLoading,
    user,
    token: authState.accessToken,
    login,
    logout,
    handleOAuthCode,
    ...(DEV_MODE && { switchDevUser, devUsers: devUserList }),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
