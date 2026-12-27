import { href } from '../site.ts';

/** A vote waiting for its reader to sign in. The Account page sends it. */
export const PENDING = 'wisdom-pending-vote';
/** Where to take the reader once they have signed in, when there is no vote to send. */
const RETURN_TO = 'wisdom-return-to';

export interface PendingVote {
  story: string;
  quote: string;
  fits: boolean;
  returnTo: string;
}

/** Remember where the reader was, before they leave for the Account page. */
export function rememberPlace(hash: string, vote?: Omit<PendingVote, 'returnTo'>) {
  const returnTo = `${location.pathname}#${hash}`;
  try {
    if (vote) sessionStorage.setItem(PENDING, JSON.stringify({ ...vote, returnTo }));
    if (vote) sessionStorage.removeItem(RETURN_TO);
    else sessionStorage.setItem(RETURN_TO, returnTo);
  } catch {}
}

export function pendingVote(): PendingVote | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

/** What to do once the reader has signed in. Call forgetWaiting when it's done, so it never happens twice. */
export function whatWaits(): { vote?: PendingVote; target?: URL } {
  const vote = pendingVote();
  let returnTo: string | null = null;
  try {
    returnTo = sessionStorage.getItem(RETURN_TO);
  } catch {}
  const place = returnTo ?? vote?.returnTo;
  if (!place || !URL.canParse(place, location.origin)) return {};
  // Only ever return to a story, or to the reader's own matches.
  const target = new URL(place, location.origin);
  if (target.origin !== location.origin || !(target.pathname.startsWith(href('/stories/')) || target.pathname === href('/your-matches/'))) return {};
  return { vote, target };
}

export function forgetWaiting() {
  try {
    sessionStorage.removeItem(PENDING);
    sessionStorage.removeItem(RETURN_TO);
  } catch {}
}
