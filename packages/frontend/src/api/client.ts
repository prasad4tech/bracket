import type {
  Bracket,
  BracketMember,
  Prediction,
  MatchResult,
  LeaderboardEntry,
  PointsConfig,
  User,
} from '@worldcup/shared';

import { getDevHeaders } from '../lib/dev-auth';

const BASE_URL = import.meta.env.VITE_API_URL;

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...getDevHeaders() };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try { const body = await res.json(); if (body?.error?.message) message = body.error.message; } catch {}
    throw new ApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export function authGoogle(code: string) {
  return request<{ tokens: { idToken: string; accessToken: string; refreshToken?: string; expiresIn: number }; user: User }>('/auth/google', { method: 'POST', body: JSON.stringify({ code }) });
}

export function getMe(token: string) {
  return request<{ user: User }>('/auth/me', {}, token);
}

export function createBracket(token: string, data: { name: string; adminEmail: string }) {
  return request<{ bracket: Bracket }>('/brackets', { method: 'POST', body: JSON.stringify(data) }, token);
}

export function listBrackets(token: string) {
  return request<{ brackets: Bracket[] }>('/brackets', {}, token);
}

export function getBracket(token: string, bracketId: string) {
  return request<{ bracket: Bracket }>(`/brackets/${bracketId}`, {}, token);
}

export function updateBracketConfig(token: string, bracketId: string, pointsConfig: PointsConfig) {
  return request<{ bracket: Bracket }>(`/brackets/${bracketId}/config`, { method: 'PUT', body: JSON.stringify({ pointsConfig }) }, token);
}

export function updateBracketLock(token: string, bracketId: string, locked: boolean) {
  return request<{ bracket: Bracket }>(`/brackets/${bracketId}/lock`, { method: 'PUT', body: JSON.stringify({ locked }) }, token);
}

export function addParticipant(token: string, bracketId: string, email: string) {
  return request<{ email: string; status: string }>(`/brackets/${bracketId}/invites`, { method: 'POST', body: JSON.stringify({ email }) }, token);
}

export function listParticipants(token: string, bracketId: string) {
  return request<{ participants: BracketMember[] }>(`/brackets/${bracketId}/participants`, {}, token);
}

export function updatePaymentStatus(token: string, bracketId: string, userId: string, paymentStatus: 'paid' | 'unpaid') {
  return request<{ paymentStatus: string }>(`/brackets/${bracketId}/participants/${encodeURIComponent(userId)}/payment`, { method: 'PUT', body: JSON.stringify({ paymentStatus }) }, token);
}

export function getPredictions(token: string, bracketId: string) {
  return request<{ predictions: Prediction[] }>(`/brackets/${bracketId}/predictions`, {}, token);
}

export function submitPredictions(token: string, bracketId: string, predictions: Array<{ matchId: number; team1Score: number; team2Score: number }>) {
  return request<{ predictions: Prediction[] }>(`/brackets/${bracketId}/predictions`, { method: 'PUT', body: JSON.stringify({ predictions }) }, token);
}

export function submitMatchResult(token: string, bracketId: string, matchId: number, team1Score: number, team2Score: number) {
  return request<{ result: MatchResult }>(`/brackets/${bracketId}/results/${matchId}`, { method: 'POST', body: JSON.stringify({ team1Score, team2Score }) }, token);
}

export function getLeaderboard(token: string, bracketId: string) {
  return request<{ leaderboard: LeaderboardEntry[] }>(`/brackets/${bracketId}/leaderboard`, {}, token);
}

export function getMatches(token: string, bracketId: string) {
  return request<{ matches: Array<{ matchId: number; team1: string; team2: string; phase: string; result: MatchResult | null }> }>(`/brackets/${bracketId}/matches`, {}, token);
}
