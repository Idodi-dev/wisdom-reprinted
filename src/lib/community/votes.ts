import { href } from '../site.ts';
import { call, CommunityError } from './api.ts';
import { hasSession } from './session.ts';

/** A vote waiting for its reader to sign in. The Account page sends it. */
export const PENDING = 'wisdom-pending-vote';
export interface PendingVote {
  story: string;
  quote: string;
  fits: boolean;
  returnTo: string;
}

interface Tally {
  fits: number;
  total: number;
}
type Choice = boolean | null;

const describe = ({ fits, total }: Tally) =>
  total === 0 ? 'No votes yet' : `${fits} of ${total} ${total === 1 ? 'reader says' : 'readers say'} it fits`;

/** Connect one quote's buttons. Returns a function that fills in what the service knows. */
function connect(area: HTMLElement, announce: (text: string) => void) {
  const { story, quote } = area.dataset as { story: string; quote: string };
  const buttons = [...area.querySelectorAll<HTMLButtonElement>('button')];
  const score = area.querySelector<HTMLElement>('.score')!;
  const problem = area.querySelector<HTMLElement>('.problem')!;

  // What the service last confirmed, and what the reader wants now.
  let saved: Tally = { fits: 0, total: 0 };
  let savedChoice: Choice = null;
  let wanted: Choice = null;
  let sending = false;
  let pressed = false;
  let ready = false;

  const show = () => {
    const add = (choice: Choice, sign: number) => ({ fits: choice === true ? sign : 0, total: choice === null ? 0 : sign });
    const [without, with_] = [add(savedChoice, -1), add(wanted, 1)];
    if (ready) {
      score.textContent = describe({
        fits: saved.fits + without.fits + with_.fits,
        total: saved.total + without.total + with_.total,
      });
    }
    for (const button of buttons) button.setAttribute('aria-pressed', String(wanted === (button.dataset.fits === 'true')));
  };
  const complain = (text = '') => {
    problem.textContent = text;
    problem.hidden = !text;
    if (text) announce(text);
  };

  /** One request at a time, so quick presses can't arrive in the wrong order. */
  async function send() {
    if (sending || !ready) return;
    sending = true;
    try {
      while (wanted !== savedChoice) {
        const choice = wanted;
        const [tally] = await call<Tally[]>('cast_vote', { p_story: story, p_quote: quote, p_fits: choice });
        saved = tally!;
        savedChoice = choice;
      }
      announce(`${wanted === null ? 'Vote removed' : 'Vote saved'}. ${describe(saved)}.`);
    } catch (error) {
      const { code, message } = error as CommunityError;
      if ((code === 'not_signed_in' || code === 'not_member') && wanted !== null) return signInFirst(wanted);
      wanted = savedChoice;
      complain(`Your vote wasn't saved. ${message}`);
    } finally {
      sending = false;
    }
    show();
  }

  function signInFirst(fits: boolean) {
    const waiting: PendingVote = { story, quote, fits, returnTo: `${location.pathname}#r-${quote}` };
    try {
      sessionStorage.setItem(PENDING, JSON.stringify(waiting));
    } catch {}
    location.href = href('/account/');
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const choice = button.dataset.fits === 'true';
      if (!hasSession()) return signInFirst(choice);
      pressed = true;
      wanted = wanted === choice ? null : choice;
      complain();
      show();
      void send();
    });
  }

  return (tally: Tally | undefined, choice: Choice) => {
    if (tally) saved = { fits: tally.fits, total: tally.total };
    savedChoice = choice;
    ready = true;
    // A press made while this was loading has been waiting for it.
    if (!pressed) wanted = choice;
    show();
    if (pressed) void send();
  };
}

export function startVoting() {
  const areas = [...document.querySelectorAll<HTMLElement>('.fit')];
  if (!areas.length) return;
  const status = document.createElement('p');
  status.className = 'vh';
  status.setAttribute('role', 'status');
  document.body.append(status);

  const quotes = areas.map((area) => ({
    area,
    quote: area.dataset.quote!,
    fill: connect(area, (text) => { status.textContent = text; }),
  }));

  async function load() {
    try {
      const story = { p_story: areas[0]!.dataset.story };
      const [scores, mine] = await Promise.all([
        call<(Tally & { quote: string })[]>('quote_scores', story),
        // An expired sign-in shouldn't hide the scores.
        hasSession() ? call<{ quote: string; fits: boolean }[]>('my_votes', story).catch(() => []) : [],
      ]);
      for (const { quote, fill } of quotes) {
        fill(scores.find((score) => score.quote === quote), mine.find((vote) => vote.quote === quote)?.fits ?? null);
      }
    } catch {
      for (const { area } of quotes) {
        area.classList.add('off');
        const problem = area.querySelector<HTMLElement>('.problem')!;
        problem.textContent = "Voting isn't available right now.";
        problem.hidden = false;
      }
    }
  }

  // Ask once, when the reader gets near the quotes.
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    void load();
  }, { rootMargin: '800px' });
  for (const area of areas) near.observe(area);
}
