import { TOPICS, type Story, type Topic } from './schema.ts';

/** Where readers report errors. */
export const ISSUES = 'https://github.com/Idodi-dev/wisdom-reprinted/issues';

/** Turn a site path into one that includes the folder the site is hosted under. */
export function href(path: string, base: string = import.meta.env.BASE_URL): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

const DAY = 24 * 60 * 60 * 1000;

/** A developing story nobody has checked for more than 14 days may be out of date. */
export function isStale(status: string, checkedOn: string, now: Date): boolean {
  return status === 'developing' && now.getTime() - Date.parse(checkedOn) >= 15 * DAY;
}

/** '2026-06-29' becomes 'June 29, 2026'. */
export function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));
}

/** Plain-text marks from the archives, shown as proper typography. The words never change. */
export function showText(text: string): string {
  return text.replaceAll('--', '—').replaceAll('_', '');
}

/** A key line that starts mid-sentence gets a leading ellipsis. */
export function showKey(key: string): string {
  return (/^\p{Ll}/u.test(key) ? '...' : '') + showText(key);
}

/** The topics that have stories, in the site's order, so no tab leads to an empty page. */
export function activeTopics(stories: Story[]): { name: Topic; slug: string }[] {
  return TOPICS.filter((name) => stories.some((story) => story.topic === name)).map((name) => ({
    name,
    slug: name.toLowerCase().replaceAll(' ', '-'),
  }));
}
