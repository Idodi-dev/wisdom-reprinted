import { answerFor, bestMatches, ENOUGH_VOTES, matchVoices, type Match, type StoryVoices } from '../opinion.ts';
import { ago, href } from '../site.ts';
import { call } from './api.ts';
import { make } from './dom.ts';
import { hasSession } from './session.ts';
import { loadSides, mySides, watchSides } from './sides.ts';

/** How many people show before "Show everyone". */
const FIRST = 5;

export function startMatches() {
  const page = document.querySelector<HTMLElement>('.matches');
  if (!page) return;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => page.querySelector<T>(selector)!;
  const stories: (StoryVoices & { vote: string[] })[] = JSON.parse(page.dataset.stories!);
  const rows = new Map([...page.querySelectorAll<HTMLElement>('[data-person]')].map((row) => [row.dataset.person!, row]));
  const [answer, steps, fine, list, more] = [find('.answer'), find('.steps'), find('.fine'), find('.people'), find('.show-all')];
  const quotes = new Map([...page.querySelectorAll<HTMLElement>('[data-quote]')].map((quote) => [quote.dataset.quote!, quote]));
  let everyone = false;
  let opened = '';

  /** Sort one person's quotes into those that match and those that don't, and say what the reader voted. */
  function showQuotes(row: HTMLElement, match: Match) {
    for (const [list, keys] of [['.matching', match.matching], ['.others', match.others]] as const) {
      const place = row.querySelector<HTMLElement>(list)!;
      place.hidden = !keys.length;
      place.querySelector('ul')!.replaceChildren(...keys.map((key) => {
        const quote = quotes.get(key)!;
        const story = stories.find(({ id }) => key.startsWith(`${id}/`))!;
        quote.querySelector('.voted')!.textContent = `You voted "${story.vote[mySides()[story.id]! - 1]}".`;
        return quote;
      }));
    }
  }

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
    matches.forEach((match, i) => {
      const row = rows.get(match.person)!;
      const [agree, total] = [match.matching.length, match.matching.length + match.others.length];
      row.hidden = !everyone && i >= FIRST;
      row.classList.toggle('best', best.length === 1 && i === 0);
      row.querySelector<HTMLElement>('.meter span')!.style.width = `${(agree / total) * 100}%`;
      row.querySelector('.count')!.textContent = `${agree} of ${total} ${total === 1 ? 'quote matches' : 'quotes match'} your votes`;
      showQuotes(row, match);
      list.append(row);
    });
    // The best match shows its quotes at once. After that, it stays the way the reader leaves it.
    const top = best.length === 1 ? best[0]!.person : '';
    if (top !== opened) {
      for (const [person, row] of rows) if (person === top || person === opened) row.querySelector('details')!.open = person === top;
      opened = top;
    }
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
