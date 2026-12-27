import { answerFor, bestMatches, ENOUGH_VOTES, matchVoices, type StoryVoices } from '../opinion.ts';
import { ago, href } from '../site.ts';
import { call } from './api.ts';
import { make } from './dom.ts';
import { hasSession } from './session.ts';
import { loadSides, mySides, watchSides } from './sides.ts';

/** How many people show before "Show everyone". */
const FIRST = 5;

export function startYourSide() {
  const page = document.querySelector<HTMLElement>('.your-side');
  if (!page) return;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => page.querySelector<T>(selector)!;
  const stories: (StoryVoices & { question: string })[] = JSON.parse(page.dataset.stories!);
  const rows = new Map([...page.querySelectorAll<HTMLElement>('[data-person]')].map((row) => [row.dataset.person!, row]));
  const [answer, steps, fine, list, more] = [find('.answer'), find('.steps'), find('.fine'), find('.people'), find('.show-all')];
  let everyone = false;

  function show() {
    // A vote on a story that has since been taken down doesn't count here.
    const votes = stories.filter(({ id }) => mySides()[id]).length;
    const ready = votes >= ENOUGH_VOTES;
    const matches = ready ? matchVoices(stories, mySides()) : [];
    const best = bestMatches(matches);
    for (const row of rows.values()) {
      row.hidden = true;
      row.classList.remove('best');
    }
    matches.forEach(({ person, agree, total }, i) => {
      const row = rows.get(person)!;
      row.hidden = !everyone && i >= FIRST;
      row.classList.toggle('best', best.length === 1 && i === 0);
      row.querySelector<HTMLElement>('.meter span')!.style.width = `${(agree / total) * 100}%`;
      row.querySelector('.count')!.textContent = `${agree} of ${total} ${total === 1 ? 'quote is' : 'quotes are'} on your side`;
      list.append(row);
    });
    more.hidden = everyone || matches.length <= FIRST;
    fine.hidden = !ready;
    steps.hidden = ready;
    [...steps.children].forEach((step, i) => step.classList.toggle('done', i < votes));
    answer.textContent = answerFor(votes, best.map(({ person }) => rows.get(person)!.dataset.name!));
  }

  async function showRecord() {
    if (!hasSession()) return;
    try {
      const [[record], replies] = await Promise.all([
        call<{ comments: number; likes: number; minds: number }[]>('my_record'),
        call<{ id: number; story: string; name: string; body: string; posted: string }[]>('my_replies'),
      ]);
      for (const [name, count] of Object.entries(record!)) find(`[data-count="${name}"]`).textContent = count.toLocaleString('en-US');
      find('.answers').hidden = !replies.length;
      find('.answers ul').replaceChildren(...replies.map(({ id, story, name, body, posted }) => make('li', {},
        make('a', { href: `${href(`/stories/${story}/`)}#comment-${id}` }, make('strong', {}, name), `: ${body}`), ` ${ago(posted, new Date())}`)));
      find('.record').hidden = false;
    } catch {
      // The votes still work without it.
    }
  }

  more.addEventListener('click', () => { everyone = true; show(); });
  watchSides(show);
  show();
  void loadSides();
  void showRecord();
}
