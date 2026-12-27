import { ENOUGH_VOTES, type Side, type Totals } from '../opinion.ts';
import { href, listNames } from '../site.ts';
import { button, make } from './dom.ts';
import { drawBar, refreshPulse, startPulse } from './pulse.ts';
import { hasSession } from './session.ts';
import { loadSides, mySides, pickSide, watchSides } from './sides.ts';
import { rememberPlace } from './waiting.ts';

/** Connect one "What do you think?" box. */
function connect(area: HTMLElement) {
  const story = area.dataset.pulse!;
  const voices: Record<string, string[]> = JSON.parse(area.dataset.voices!);
  const groups: string[] = JSON.parse(area.dataset.groups!);
  const buttons = [...area.querySelectorAll<HTMLButtonElement>('.options button')];
  const after = area.querySelector<HTMLElement>('.after')!;
  const problem = area.querySelector<HTMLElement>('.problem')!;
  let wanted: Side | null = null;
  let sending = false;
  let kept = false;

  const press = (side: Side | null) => {
    for (const each of buttons) each.setAttribute('aria-pressed', String(Number(each.dataset.side) === side));
    area.classList.toggle('picked', side !== null);
  };

  /** What a vote gets you right away: whose quotes agree, and what to do next. */
  function explain() {
    const side = mySides()[story];
    if (!side) return after.replaceChildren();
    const lines: HTMLElement[] = [];
    const names = voices[side] ?? [];
    if (names.length) lines.push(make('p', {}, 'Quotes that match your vote: ', make('strong', {}, listNames(names)), ', under "',
      make('a', { href: `${href(`/stories/${story}/`)}#side-${side}` }, groups[side - 1]!), '".'));
    if (kept || !hasSession()) {
      const link = make('a', { href: href('/account/') }, 'Sign in');
      link.addEventListener('click', () => rememberPlace(area.id));
      lines.push(make('p', {}, 'Your vote is saved on this device. ', link, ' to add it to the count.'));
    }
    const next = make('p', { class: 'next' });
    const box = document.querySelector<HTMLElement>(`.discussion[data-story="${story}"]`);
    if (box) next.append(button('Add a comment', () => box.dispatchEvent(new CustomEvent('write')), { class: 'main-button' }));
    else next.append(make('a', { href: `${href(`/stories/${story}/`)}#discussion`, class: 'main-button' }, 'Add a comment'));
    if (!document.querySelector('.matches')) {
      const missing = ENOUGH_VOTES - Object.keys(mySides()).length;
      next.append(make('a', { href: href('/your-matches/') }, missing > 0 ? `Vote on ${missing} more to see your matches` : 'See your matches'));
    }
    lines.push(next);
    after.replaceChildren(...lines);
  }

  /** One request at a time, so quick presses can't arrive in the wrong order. */
  async function send() {
    if (sending) return;
    sending = true;
    let totals: Totals | undefined;
    try {
      while (wanted !== (mySides()[story] ?? null)) totals = await pickSide(story, wanted);
      kept = wanted !== null && !totals;
      if (totals) drawBar(area, totals);
    } catch (error) {
      wanted = mySides()[story] ?? null;
      problem.textContent = `Your vote wasn't saved. ${(error as Error).message}`;
    } finally {
      sending = false;
    }
    press(wanted);
    explain();
  }

  for (const each of buttons) {
    each.addEventListener('click', () => {
      const side = Number(each.dataset.side) as Side;
      wanted = wanted === side ? null : side;
      problem.textContent = '';
      press(wanted);
      void send();
    });
  }
  watchSides(() => {
    if (sending) return;
    wanted = mySides()[story] ?? null;
    press(wanted);
    explain();
  });
}

export function startStands() {
  const areas = document.querySelectorAll<HTMLElement>('.stand');
  areas.forEach(connect);
  void startPulse();
  if (areas.length) void loadSides();
}
export { refreshPulse };
