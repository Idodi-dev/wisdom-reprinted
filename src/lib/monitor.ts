import { needsRecheck, type Score } from './ranking.ts';

/** Where to look, and how. */
export interface Place {
  site: string;
  url: string;
  key: string;
  get?: typeof fetch;
  /** How long to wait before trying again, in milliseconds. */
  pause?: number;
}
export type Check = 'site' | 'service' | 'needs';

const TRIES = 3;
const DOWN = 'Votes and comments are not working.';

/** What the service can say it needs. The urgent ones are mentioned every hour, the rest once a day. */
const NEEDS: Record<string, { text: string; urgent?: boolean }> = {
  reports: { text: 'At least 5 reported comments need you.', urgent: true },
  comment_rush: { text: 'More than 60 comments came in within an hour.', urgent: true },
  account_rush: { text: 'More than 100 people joined within an hour.', urgent: true },
  nearly_full: { text: 'The free database is over 80% full.' },
  waiting: { text: 'Something has waited for you for more than a day.' },
  switched_off: { text: 'Something is still switched off in the control panel.' },
};

/** Try a few times, so that one lost connection is not an alarm. */
async function persist<T>(place: Place, action: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((done) => setTimeout(done, place.pause ?? 20_000));
    }
  }
}

/** Ask the service for a list, the way any visitor's browser does. */
export async function ask<T>({ url, key, get = fetch }: Place, name: string): Promise<T[]> {
  const response = await get(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw Object.assign(new Error(`the service answered ${response.status}`), { status: response.status });
  const answer: unknown = await response.json();
  if (!Array.isArray(answer)) throw new Error('the service gave a strange answer');
  return answer;
}

/** One look at one part of the site. Returns what is wrong, in plain words. */
export async function look(check: Check, place: Place, daily: boolean): Promise<string[]> {
  if (check === 'site') {
    const read = async () => {
      const response = await (place.get ?? fetch)(place.site, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok || !(await response.text()).includes('Wisdom Reprinted')) throw new Error('not our page');
    };
    return persist(place, read).then(() => [], () => ['The site is down.']);
  }
  if (check === 'service') return persist(place, () => ask(place, 'story_pulse')).then(() => [], () => [DOWN]);
  try {
    const needs = await persist(place, () => ask<string | { site_needs?: string }>(place, 'site_needs'));
    return needs.flatMap((need) => {
      // Depending on its version, the service sends each word plain or with its name.
      const word = typeof need === 'object' ? String(need?.site_needs) : String(need);
      const known = Object.hasOwn(NEEDS, word) ? NEEDS[word] : undefined;
      return known && (daily || known.urgent) ? known.text : [];
    });
  } catch (error) {
    // When nothing works, the check of the service says so. When only this is missing, nobody else would.
    return (error as { status?: number }).status === 404 ? ['This check is not set up. Run 0004_running_the_site.sql in Supabase.'] : [];
  }
}

interface Pulse {
  story: string;
  side1: number;
  side2: number;
  both: number;
  comments: number;
}
interface StoryNow {
  id: string;
  question: string;
  status: string;
  checkedOn: string;
}

const count = (total: number, thing: string) => `${total} ${thing}${total === 1 ? '' : 's'}`;

/** The day in a few lines, for the owner. */
export function summarize({ problems, pulses, scores, stories, now }: { problems: string[]; pulses: Pulse[]; scores: Score[]; stories: StoryNow[]; now: Date }): string {
  const votes = (pulse: Pulse) => pulse.side1 + pulse.side2 + pulse.both;
  const sum = (numbers: number[]) => numbers.reduce((total, each) => total + each, 0);
  const top = [...pulses].sort((a, b) => votes(b) + b.comments - votes(a) - a.comments)[0];
  const age = ({ checkedOn }: StoryNow) => Math.floor((now.getTime() - Date.parse(checkedOn)) / 86_400_000);
  const moving = stories.filter(({ status }) => status === 'developing').sort((a, b) => a.checkedOn.localeCompare(b.checkedOn));
  return [
    ...(problems.length ? problems.map((problem) => `Needs you: ${problem}`) : ['Nothing needs you.']),
    `${count(sum(pulses.map(votes)), 'story vote')} and ${count(sum(pulses.map(({ comments }) => comments)), 'comment')} so far.`,
    ...(top ? [`Most talked about: ${stories.find(({ id }) => id === top.story)?.question ?? top.story} (${count(votes(top), 'vote')}, ${count(top.comments, 'comment')})`] : []),
    ...needsRecheck(scores).map(({ story, quote, fits, total }) => `Check this quote again: ${quote} in ${story}. Only ${fits} of ${total} readers say it's relevant.`),
    '',
    'Stories still developing, the longest unchecked first:',
    ...moving.map((story) => `- ${story.id}, last checked ${count(age(story), 'day')} ago`),
  ].join('\n');
}

/** Where the live site and its service are. */
export function livePlace(env: Record<string, string | undefined>): Place {
  return {
    site: 'https://idodi-dev.github.io/wisdom-reprinted/',
    url: env.PUBLIC_COMMUNITY_URL?.trim().replace(/\/+$/, '') ?? '',
    key: env.PUBLIC_COMMUNITY_KEY?.trim() ?? '',
  };
}
