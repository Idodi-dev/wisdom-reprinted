import type { SupabaseClient } from '@supabase/supabase-js';
import { href } from '../site.ts';
import { community } from './config.ts';
import { CommunityError } from './errors.ts';

const STORED = 'wisdom-session';
let client: Promise<SupabaseClient> | undefined;

/** The sign-in library is large, so only people who are signing in or signed in ever load it. */
function getClient(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(community!.url, community!.key, {
      auth: { flowType: 'pkce', storageKey: STORED, detectSessionInUrl: false },
    })).catch(() => {
      // Forget the failure, so the next press tries again.
      client = undefined;
      throw new CommunityError('unavailable');
    });
  return client;
}

/** Whether this browser holds a sign-in. It may have expired. */
export function hasSession(): boolean {
  try {
    return localStorage.getItem(STORED) !== null;
  } catch {
    return false;
  }
}

/** Send the reader to Google. They come back to the Account page. */
export async function signIn(): Promise<void> {
  const { auth } = await getClient();
  const { error } = await auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: new URL(href('/account/'), location.origin).href },
  });
  if (error) throw new CommunityError('unavailable');
}

/** Complete a sign-in when Google has just sent the reader back. */
export async function finishSignIn(): Promise<void> {
  const answer = new URLSearchParams(location.search);
  const [code, refused] = [answer.get('code'), answer.get('error')];
  if (!code && !refused) return;
  // The code works once, so take it out of the address before anyone reloads or shares it.
  history.replaceState(null, '', location.pathname);
  if (!code) throw new CommunityError(refused === 'access_denied' ? 'cancelled' : 'unavailable');
  const { auth } = await getClient();
  const { error } = await auth.exchangeCodeForSession(code);
  if (error) throw new CommunityError('unavailable');
}

export async function signOut(): Promise<void> {
  try {
    await (await getClient()).auth.signOut({ scope: 'local' });
  } finally {
    // Even if the service can't be reached, this browser forgets the sign-in.
    localStorage.removeItem(STORED);
  }
}

export async function token(): Promise<string | undefined> {
  if (!hasSession()) return undefined;
  const { data, error } = await (await getClient()).auth.getSession();
  // When the service can't be reached to renew a sign-in, the reader is still signed in.
  if (error?.name === 'AuthRetryableFetchError') throw new CommunityError('unavailable');
  return data.session?.access_token;
}
