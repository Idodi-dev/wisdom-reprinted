import type { Side, Totals } from '../opinion.ts';
import { call, type CommunityError } from './api.ts';
import { hasSession } from './session.ts';

/** Sides picked without an account stay in this browser until their reader signs in. */
const STORED = 'wisdom-sides';
type Sides = Record<string, Side>;

let mine: Sides = {};
let loading: Promise<void> | undefined;
const watchers = new Set<() => void>();
const tell = () => { for (const watcher of watchers) watcher(); };

function onDevice(): Sides {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORED) ?? '{}');
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([, side]) => [1, 2, 3].includes(side as number))) as Sides;
  } catch {
    return {};
  }
}
function keepOnDevice(story: string, side: Side | null) {
  const saved = onDevice();
  if (side) saved[story] = side;
  else delete saved[story];
  try {
    if (Object.keys(saved).length) localStorage.setItem(STORED, JSON.stringify(saved));
    else localStorage.removeItem(STORED);
  } catch {}
}
function set(story: string, side: Side | null) {
  if (side) mine[story] = side;
  else delete mine[story];
  tell();
}

export const mySides = (): Readonly<Sides> => mine;
/** Whether a vote is waiting on this device instead of being counted. */
export const isUncounted = (story: string) => !hasSession() || story in onDevice();
export const watchSides = (watcher: () => void) => void watchers.add(watcher);

/** Find out once which sides the reader has picked. */
export function loadSides(): Promise<void> {
  return (loading ??= (async () => {
    mine = onDevice();
    tell();
    if (!hasSession()) return;
    try {
      const saved = await call<{ story: string; side: Side }[]>('my_sides');
      mine = { ...Object.fromEntries(saved.map(({ story, side }) => [story, side])), ...mine };
      tell();
    } catch {
      // Picking a side says what went wrong.
    }
  })());
}

/** Save a side. Returns the new totals, or nothing when it's only kept on this device. */
export async function pickSide(story: string, side: Side | null): Promise<Totals | undefined> {
  if (hasSession()) {
    try {
      const [totals] = await call<Totals[]>('pick_side', { p_story: story, p_side: side });
      keepOnDevice(story, null);
      set(story, side);
      return totals;
    } catch (error) {
      if (!['not_signed_in', 'not_member'].includes((error as CommunityError).code)) throw error;
    }
  }
  keepOnDevice(story, side);
  set(story, side);
  return undefined;
}

/** A comment changed the reader's mind, and the service has already moved their vote. */
export const movedTo = (story: string, side: Side) => set(story, side);

/** Once a reader has an account, count what they picked before. */
export async function sendSides(): Promise<void> {
  for (const [story, side] of Object.entries(onDevice())) {
    try {
      await call('pick_side', { p_story: story, p_side: side });
    } catch (error) {
      // Keep it for next time, unless trying again can't help.
      if (['unavailable', 'votes_paused'].includes((error as CommunityError).code)) return;
    }
    keepOnDevice(story, null);
  }
}

export function forgetSides() {
  try {
    localStorage.removeItem(STORED);
  } catch {}
}
