import { ENOUGH_VOTES, SHOW_RESULTS_AT, type Side, type Totals } from '../opinion.ts';
import { href } from '../site.ts';
import { make } from './dom.ts';
import { drawBar, startPulse } from './pulse.ts';
import { isUncounted, loadSides, mySides, pickSide, watchSides } from './sides.ts';
import { rememberPlace } from './waiting.ts';

/** Connect one "What do you think?" box. */
function connect(area: HTMLElement) {
  const story = area.dataset.pulse!;
  const buttons = [...area.querySelectorAll<HTMLButtonElement>('.options button')];
  const quotes = area.querySelector<HTMLElement>('.quotes')!;
  const next = area.querySelector<HTMLElement>('.next')!;
  const problem = area.querySelector<HTMLElement>('.problem')!;
  let wanted: Side | null = null;
  let sending = false;
  /** The vote whose quotes are showing. */
  let answered: Side | null = null;

  const press = (side: Side | null) => {
    for (const each of buttons) each.setAttribute('aria-pressed', String(Number(each.dataset.side) === side));
    area.classList.toggle('picked', side !== null);
  };

  /** Answer a vote with a quote that agrees and one that doesn't, then say what happens to the vote. */
  function answer() {
    const side = mySides()[story] ?? null;
    if (side !== answered) {
      const reply = area.querySelector<HTMLTemplateElement>(`template[data-answer="${side}"]`);
      quotes.replaceChildren(...(reply ? [reply.content.cloneNode(true)] : []));
      answered = side;
    }
    // "Your matches" says all this once for the whole page.
    if (!side || document.querySelector('.matches')) return next.replaceChildren();
    const signIn = make('a', { href: href('/account/') }, 'Sign in');
    signIn.addEventListener('click', () => rememberPlace(area.id));
    const missing = ENOUGH_VOTES - Object.keys(mySides()).length;
    next.replaceChildren(
      ...(isUncounted(story) ? [signIn, ' to add your vote to the count. '] : [make('span', { class: 'few' }, `Results show after ${SHOW_RESULTS_AT} votes. `)]),
      make('a', { href: href('/your-matches/') }, missing > 0 ? `Vote on ${missing} more ${missing === 1 ? 'story' : 'stories'} to see your matches` : 'See your matches'), '.');
  }

  /** One request at a time, so quick presses can't arrive in the wrong order. */
  async function send() {
    if (sending) return;
    sending = true;
    let totals: Totals | undefined;
    try {
      while (wanted !== (mySides()[story] ?? null)) totals = await pickSide(story, wanted);
      if (totals) for (const each of document.querySelectorAll<HTMLElement>(`[data-pulse="${story}"]`)) drawBar(each, totals);
    } catch (error) {
      wanted = mySides()[story] ?? null;
      problem.textContent = `Your vote wasn't saved. ${(error as Error).message}`;
    } finally {
      sending = false;
    }
    press(wanted);
    answer();
  }

  for (const each of buttons) {
    each.addEventListener('click', () => {
      const side = Number(each.dataset.side) as Side;
      wanted = wanted === side ? null : side;
      problem.textContent = '';
      quotes.classList.add('fresh');
      press(wanted);
      void send();
    });
  }
  watchSides(() => {
    if (sending) return;
    wanted = mySides()[story] ?? null;
    press(wanted);
    answer();
  });
}

export function startStands() {
  const areas = document.querySelectorAll<HTMLElement>('.stand');
  areas.forEach(connect);
  void startPulse();
  if (areas.length) void loadSides();
}
