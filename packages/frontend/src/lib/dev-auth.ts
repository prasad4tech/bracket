const STORAGE_KEY = 'dev-user-email';
const DEFAULT_USER = 'admin@local.dev';

/** Current dev user email — persisted in localStorage to survive page reloads */
let currentDevUser: string =
  (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY)) || DEFAULT_USER;

export function getDevUser(): string {
  return currentDevUser;
}

export function setDevUser(email: string): void {
  currentDevUser = email;
  localStorage.setItem(STORAGE_KEY, email);
}

export function getDevHeaders(): Record<string, string> {
  if (import.meta.env.VITE_DEV_AUTH !== 'true') return {};
  return { 'X-Dev-User': currentDevUser };
}
