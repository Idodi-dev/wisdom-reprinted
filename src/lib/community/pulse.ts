import { shares, SHOW_RESULTS_AT, type Totals } from '../opinion.ts';
import { href } from '../site.ts';
import { call } from './api.ts';

interface Pulse extends Totals {
  story: string;
  comments: number;
  top_id: number | null;
  top_name: string | null;
  top_body: string | null;
  top_likes: number | null;
}
const NOTHING: Totals = { side1: 0, side2: 0, both: 0 };
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];

/** The line under the vote buttons while there are no results to show. */
const invite = (area: HTMLElement, text: string) => area.querySelector('.invite')?.replaceChildren(text);

/** Fill in one opinion bar and the percentages beside it, once there are enough votes to mean something. */
export function drawBar(area: HTMLElement, totals: Totals) {
  const total = totals.side1 + totals.side2 + totals.both;
  const enough = total >= SHOW_RESULTS_AT;
  shares(totals).forEach((share, i) => {
    const part = area.querySelector<HTMLElement>(`[data-part="${i + 1}"]`)!;
    part.style.flexGrow = String([totals.side1, totals.side2, totals.both][i]);
    part.hidden = !share;
    for (const label of area.querySelectorAll(`[data-share="${i + 1}"]`)) label.textContent = enough ? `${share}%` : '';
  });
  area.querySelector('.tally')!.textContent = `${total.toLocaleString('en-US')} votes`;
  area.querySelector<HTMLElement>('.results')!.hidden = !enough;
  invite(area, enough ? '' : 'Be one of the first to vote.');
}

const started: { load?: Promise<void> } = {};
/** Ask once for everything readers are doing on the stories this page shows. */
export function startPulse(): Promise<void> {
  return (started.load ??= refreshPulse());
}

export async function refreshPulse(): Promise<void> {
  const bars = all('[data-pulse]');
  const stories = new Set([...bars.map((bar) => bar.dataset.pulse), ...all('[data-comments]').map((place) => place.dataset.comments)]);
  if (!stories.size) return;
  let pulses: Pulse[];
  try {
    pulses = await call<Pulse[]>('story_pulse', stories.size === 1 ? { p_story: [...stories][0] } : {});
  } catch {
    for (const bar of bars) invite(bar, "We can't show votes right now");
    return;
  }
  const of = (story: string | undefined) => pulses.find((pulse) => pulse.story === story);
  for (const bar of bars) drawBar(bar, of(bar.dataset.pulse) ?? NOTHING);
  for (const place of all('[data-comments]')) {
    const count = of(place.dataset.comments)?.comments ?? 0;
    place.textContent = 'short' in place.dataset ? (count ? ` (${count})` : '') : count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Start the discussion';
  }
  for (const card of all('[data-top]')) {
    const pulse = of(card.dataset.top);
    card.hidden = !pulse?.top_id;
    if (!pulse?.top_id) continue;
    card.querySelector('a')!.href = `${href(`/stories/${pulse.story}/`)}#comment-${pulse.top_id}`;
    card.querySelector('.words')!.textContent = pulse.top_body;
    card.querySelector('.by')!.textContent = `${pulse.top_name}, liked by ${pulse.top_likes} readers`;
  }
}
