import { agrees, answerFor, bestMatches, ENOUGH_VOTES, matchVoices, type Match, type StoryVoices } from '../opinion.ts';
import { ago, href } from '../site.ts';
import { call } from './api.ts';
import { make } from './dom.ts';
import { hasSession } from './session.ts';
import { isUncounted, loadSides, mySides, watchSides } from './sides.ts';
import { rememberPlace } from './waiting.ts';

/** How many people show before "Show everyone". */
const FIRST = 5;
/** How long a vote stays in view before the next story takes its place. */
const PAUSE = 600;

export function startMatches() {
  const page = document.querySelector<HTMLElement>('.matches');
  if (!page) return;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => page.querySelector<T>(selector)!;
  const all = (selector: string) => [...page.querySelectorAll<HTMLElement>(selector)];
  const stories: (StoryVoices & { vote: string[] })[] = JSON.parse(page.dataset.stories!);
  const rows = new Map(all('.people [data-person]').map((row) => [row.dataset.person!, row]));
  const quotes = new Map(all('[data-quote]').map((quote) => [quote.dataset.quote!, quote]));
  const [faces, questions, votes] = [all('.faces li'), all('.question'), all('.votes li')];
  const [answer, place, result, more] = [find('.answer'), find('.place'), find('.result'), find('.show-all')];
  const [skip, keep, see] = [find('.pass'), find('.keep'), find('.see')];
  let everyone = false;
  let opened = '';
  /** The story being asked about. When there is none, the result shows. */
  let current: HTMLElement | undefined;
  /** Votes that arrive late from the service don't move a reader who has already started. */
  let started = false;
  let pressed = false;
  let changing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const sideOf = (row: HTMLElement) => mySides()[row.dataset.story!];
  const storyOf = (row: HTMLElement) => stories.find(({ id }) => id === row.dataset.story)!;
  // A vote on a story that has since been taken down doesn't count here.
  const count = () => stories.filter(({ id }) => mySides()[id]).length;
  /** The next story without a vote, starting after the one in view. */
  const next = () => {
    const from = current ? questions.indexOf(current) + 1 : 0;
    return [...questions.slice(from), ...questions.slice(0, from)].find((each) => each !== current && !sideOf(each));
  };

  function drawPlace() {
    const [following, enough] = [next(), count() >= ENOUGH_VOTES];
    place.textContent = current ? `Story ${questions.indexOf(current) + 1} of ${questions.length}` : `You voted on ${count()} of ${stories.length} stories`;
    for (const each of questions) each.hidden = each !== current;
    result.hidden = current !== undefined;
    skip.hidden = !current || !following;
    see.hidden = !current || !enough;
    keep.hidden = current !== undefined || !following;
    // The next picture is ready before it's needed.
    following?.querySelector('img')?.setAttribute('loading', 'eager');
  }
  /** Ask about one story, or show the result. The keyboard goes along. */
  function turnTo(question: HTMLElement | undefined) {
    started = true;
    current = question;
    drawPlace();
    const place = question?.querySelector<HTMLElement>('.stand') ?? answer;
    place.tabIndex = -1;
    place.focus();
  }
  function moveOn() {
    const [following, votes] = [next(), count()];
    const done = votes === ENOUGH_VOTES || (votes > ENOUGH_VOTES && (changing || !following));
    changing = false;
    turnTo(done ? undefined : following ?? current);
  }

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

  function showPeople(matches: Match[], best: Match[]) {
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
      find('.people').append(row);
    });
    // The best match shows its quotes at once. After that, it stays the way the reader leaves it.
    const top = best.length === 1 ? best[0]!.person : '';
    if (top !== opened) {
      for (const [person, row] of rows) if (person === top || person === opened) row.querySelector('details')!.open = person === top;
      opened = top;
    }
    more.hidden = everyone || matches.length <= FIRST;
  }

  function show() {
    const matches = matchVoices(stories, mySides());
    const best = count() >= ENOUGH_VOTES ? bestMatches(matches) : [];
    const lit = new Set(matches.filter(agrees).map(({ person }) => person));
    for (const face of faces) {
      const matching = lit.has(face.dataset.person!);
      face.classList.toggle('lit', matching);
      face.querySelector('.state')!.textContent = matching ? ' matches' : '';
    }
    answer.textContent = answerFor(count(), best.map(({ person }) => rows.get(person)!.dataset.name!));
    showPeople(count() >= ENOUGH_VOTES ? matches : [], best);

    const given = votes.filter(sideOf);
    for (const row of votes) row.hidden = !given.includes(row);
    for (const row of given) {
      const choice = row.querySelector('.choice')!;
      choice.className = `choice on${sideOf(row)}`;
      choice.textContent = storyOf(row).vote[sideOf(row)! - 1]!;
    }
    find('.votes').hidden = !given.length;
    find('.votes summary').textContent = `Your votes (${given.length})`;
    find('.device').hidden = !given.some((row) => isUncounted(row.dataset.story!));

    if (!started) current = count() >= ENOUGH_VOTES ? undefined : questions.find((each) => !sideOf(each)) ?? questions.at(-1);
    drawPlace();
    if (pressed && current && sideOf(current)) {
      pressed = false;
      timer = setTimeout(moveOn, PAUSE);
    }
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

  // This runs before the vote itself, which for a visitor is saved during the press.
  page.addEventListener('click', (event) => {
    if (!(event.target as Element).closest('.options button')) return;
    clearTimeout(timer);
    started = pressed = true;
  }, { capture: true });
  skip.addEventListener('click', () => turnTo(next()));
  keep.addEventListener('click', () => turnTo(next()));
  see.addEventListener('click', () => turnTo(undefined));
  for (const row of votes) {
    row.querySelector('button')!.addEventListener('click', () => {
      changing = true;
      turnTo(questions.find((each) => each.dataset.story === row.dataset.story));
    });
  }
  more.addEventListener('click', () => { everyone = true; show(); });
  find('.device a').addEventListener('click', () => rememberPlace('content'));
  watchSides(show);
  show();
  void loadSides();
  void showRecord();
}
