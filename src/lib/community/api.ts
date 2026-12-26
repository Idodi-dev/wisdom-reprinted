import { community } from './config.ts';
import { CommunityError } from './errors.ts';
import { token } from './session.ts';

export { CommunityError, message } from './errors.ts';

const PATIENCE = 8_000;

/** Run one of the database's named actions, as the signed-in person when there is one. */
export async function call<T = void>(name: string, args: object = {}): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE);
  // Renewing an expired sign-in can take the library much longer than the reader should wait.
  const tooLong = new Promise<never>((_, reject) => stop.signal.addEventListener('abort', reject));
  let status: number;
  let body;
  try {
    const signedInAs = await Promise.race([token(), tooLong]);
    const response = await fetch(`${community!.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: community!.key,
        'Content-Type': 'application/json',
        ...(signedInAs && { Authorization: `Bearer ${signedInAs}` }),
      },
      body: JSON.stringify(args),
      signal: stop.signal,
    });
    status = response.status;
    const text = await response.text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    throw new CommunityError('unavailable');
  } finally {
    clearTimeout(timer);
  }
  if (status === 401) throw new CommunityError('not_signed_in');
  if (status >= 400) throw new CommunityError(body?.message ?? 'unavailable');
  return body as T;
}
