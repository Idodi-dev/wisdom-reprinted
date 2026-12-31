import type { Story } from './schema.ts';
import { TOPICS, type Topic } from './topics.ts';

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

/** A date the way people say it: 'yesterday', or the full date once it's more than a week ago. */
export function when(date: string, now: Date): string {
  const days = (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.parse(date)) / DAY;
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return days <= 7 ? `${days} days ago` : formatDate(date);
}

/** How new a story is: its latest update for a week, and otherwise the day it happened. */
export function freshness(eventDate: string, updatedOn: string | undefined, now: Date): string {
  const updated = updatedOn && updatedOn > eventDate ? when(updatedOn, now) : '';
  if (updated && updated !== formatDate(updatedOn!)) return `Updated ${updated}`;
  const happened = when(eventDate, now);
  return happened[0]!.toUpperCase() + happened.slice(1);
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

/** The first few sentences of a summary. A single letter and a period, as in "U.S.", does not end one. */
export function firstSentences(text: string, count: number): string {
  return text.split(/(?<=[.?!])(?<!\b[A-Z]\.)\s+/).slice(0, count).join(' ');
}

/** How many stories a page shows as cards before it turns to a plain list. */
const CARDS = 7;

/** Lay out stories that are sorted newest first. The newest one with a picture leads. */
export function arrange(stories: Story[]): { lead: Story; cards: Story[]; older: Story[] } {
  const newest = stories.slice(0, CARDS);
  const lead = newest.find((story) => story.picture) ?? newest[0]!;
  return { lead, cards: newest.filter((story) => story !== lead), older: stories.slice(CARDS) };
}

/** What to read next: the same topic first, then the newest. */
export function moreStories(current: Story, stories: Story[], count: number): Story[] {
  const others = stories.filter((story) => story.id !== current.id).sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  return [...others.filter((s) => s.topic === current.topic), ...others.filter((s) => s.topic !== current.topic)].slice(0, count);
}

/**
 * Which side each card on a page quotes. Cards take turns, so no side is always shown first, unless that repeats a speaker.
 * When the record leans one way, the card shows the fuller side instead of the exception.
 */
export function previewSides(stories: Story[], start: number, speakerOf: (quote: string) => string): number[] {
  const seen = new Set<string>();
  return stories.map((story, i) => {
    const sides = story.groups.slice(0, 2);
    const sizes = sides.map((group) => group.replies.length);
    const speakers = sides.map((group) => speakerOf(group.replies[0]!.quote));
    const turn = (start + i) % sides.length;
    const fresh = speakers.findIndex((speaker) => !seen.has(speaker));
    const side = story.oneSidedNote ? sizes.indexOf(Math.max(...sizes)) : seen.has(speakers[turn]!) && fresh >= 0 ? fresh : turn;
    seen.add(speakers[side]!);
    return side;
  });
}

/** The day a story last changed, if it has. */
export const lastUpdate = (story: Story) => story.updates.map(({ on }) => on).sort().at(-1);

/** Both sides' quotes in turns: one from the first side, one from the second, and so on. */
export function takeTurns<T>(sides: T[][]): { side: number; item: T }[] {
  const rounds = Math.max(...sides.map((items) => items.length));
  return Array.from({ length: rounds }, (_, i) => sides.flatMap((items, side) => (i < items.length ? [{ side: side + 1, item: items[i]! }] : []))).flat();
}

/** The name people know someone by: "Madison", but "Franklin D. Roosevelt", since two Roosevelts are quoted. */
export function shortName(name: string): string {
  return name.endsWith('Roosevelt') ? name : name.split(' ').at(-1)!;
}

/** ['A', 'B', 'C'] becomes 'A, B and C'. */
export function listNames(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** How long ago something was posted, or its date once that is more than a week. */
export function ago(posted: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(posted)) / 60_000));
  const say = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return say(minutes, 'minute');
  if (minutes < 24 * 60) return say(Math.floor(minutes / 60), 'hour');
  if (minutes < 8 * 24 * 60) return say(Math.floor(minutes / (24 * 60)), 'day');
  return new Date(posted).toLocaleDateString('en-US', { dateStyle: 'long' });
}
