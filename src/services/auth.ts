import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

export const AUTH_REDIRECT = Linking.createURL('auth/callback');

export type AuthErrorCode =
  | 'invalid'
  | 'unconfirmed'
  | 'exists'
  | 'rateLimit'
  | 'network'
  | 'googleCancelled'
  | 'generic';

export class AuthFailure extends Error {
  constructor(public code: AuthErrorCode, message?: string) {
    super(message ?? code);
  }
}

function mapError(e: unknown): AuthFailure {
  const err = e as { message?: string; status?: number; code?: string; name?: string };
  const msg = (err?.message ?? '').toLowerCase();
  const code = err?.code ?? '';
  if (code === 'invalid_credentials' || msg.includes('invalid login')) return new AuthFailure('invalid');
  if (code === 'email_not_confirmed' || msg.includes('not confirmed')) return new AuthFailure('unconfirmed');
  if (code === 'user_already_exists' || msg.includes('already registered')) return new AuthFailure('exists');
  if (err?.status === 429 || code.includes('rate_limit') || msg.includes('rate limit')) return new AuthFailure('rateLimit');
  if (msg.includes('network') || msg.includes('fetch') || err?.name === 'AuthRetryableFetchError') return new AuthFailure('network');
  return new AuthFailure('generic', err?.message);
}

export type AuthSettings = { google: boolean; autoConfirm: boolean; signupDisabled: boolean };

/** Reads which sign-in providers are switched on for the project (public endpoint). */
export async function getAuthSettings(): Promise<AuthSettings> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
  if (!res.ok) throw new AuthFailure('network');
  const json = (await res.json()) as { external?: Record<string, boolean>; mailer_autoconfirm?: boolean; disable_signup?: boolean };
  return {
    google: !!json.external?.google,
    autoConfirm: !!json.mailer_autoconfirm,
    signupDisabled: !!json.disable_signup,
  };
}

export async function signUpWithEmail(fullName: string, email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { full_name: fullName.trim() }, emailRedirectTo: AUTH_REDIRECT },
  });
  if (error) throw mapError(error);
  // Supabase returns a user with no identities when the email is already registered.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new AuthFailure('exists');
  }
  return { needsConfirmation: !data.session };
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw mapError(error);
}

export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: AUTH_REDIRECT } });
  if (error) throw mapError(error);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: AUTH_REDIRECT });
  if (error) throw mapError(error);
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw mapError(error);
}

/**
 * Completes a sign-in from a deep link (Google OAuth, email confirmation, password reset).
 * Returns the link type so the caller can route (e.g. to the new-password screen).
 */
export async function completeAuthFromUrl(url: string): Promise<'recovery' | 'signin' | 'none'> {
  const parsed = new URL(url.replace('#', '?'));
  const params = parsed.searchParams;
  const errorDescription = params.get('error_description');
  if (errorDescription) throw new AuthFailure('generic', errorDescription);
  const type = params.get('type');
  const code = params.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw mapError(error);
    return type === 'recovery' ? 'recovery' : 'signin';
  }
  const access = params.get('access_token');
  const refresh = params.get('refresh_token');
  if (access && refresh) {
    const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
    if (error) throw mapError(error);
    return type === 'recovery' ? 'recovery' : 'signin';
  }
  return 'none';
}

/** Real Google OAuth through Supabase, in a secure in-app browser tab. */
export async function signInWithGoogle(): Promise<'recovery' | 'signin' | 'none'> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: AUTH_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data?.url) throw mapError(error ?? new Error('no url'));
  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT);
  if (result.type !== 'success') throw new AuthFailure('googleCancelled');
  return completeAuthFromUrl(result.url);
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut({ scope: 'local' });
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST', body: {} });
  if (error) throw new AuthFailure('generic', error.message);
  await supabase.auth.signOut({ scope: 'local' });
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function passwordProblem(password: string): 'short' | 'weak' | null {
  if (password.length < 8) return 'short';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'weak';
  return null;
}
