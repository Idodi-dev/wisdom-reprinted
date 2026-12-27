import { href } from '../site.ts';
import { call, message } from './api.ts';
import { button, longDate, make } from './dom.ts';
import { hasSession } from './session.ts';

interface Item {
  id: number;
  story: string;
  quote: string | null;
  name: string;
  body: string;
  posted: string;
  reason: 'new' | 'reported' | 'blocked';
}
/** What the page knows about the site's stories and quotes, from when it was built. */
interface Places {
  stories: Record<string, string>;
  speakers: Record<string, string>;
}
type Decision = 'approve' | 'remove' | 'block';

const REASONS = { new: 'First comment from this member', reported: 'Reported by a member', blocked: 'Hidden because you blocked this member' };
const DONE = { approve: 'Approved. Everyone can see it now.', remove: 'Removed.', block: "Removed, and the member is blocked. Anything else they posted is hidden, except what you've approved." };

export async function startReview() {
  const page = document.querySelector<HTMLElement>('.review')!;
  const places: Places = JSON.parse(page.dataset.places!);
  const list = page.querySelector('ol')!;
  const note = page.querySelector<HTMLElement>('.note')!;
  const say = (...text: (Node | string)[]) => note.replaceChildren(...text);

  function where({ story, quote }: Item) {
    const title = places.stories[story];
    const place = title ? make('a', { href: `${href(`/stories/${story}/`)}#${quote ? `r-${quote}` : 'discussion'}` }, title) : story;
    if (!quote) return make('p', { class: 'where' }, 'On the story ', place);
    const speaker = places.speakers[quote];
    return make('p', { class: 'where' }, speaker ? `On a quote by ${speaker} in ` : 'On a quote in ', place);
  }

  function draw(item: Item) {
    const already = item.reason === 'blocked';
    const who = `who-${item.id}`;
    const about = { 'aria-describedby': who };
    const tools = make('p', { class: 'choices' });
    const decide = async (decision: Decision) => {
      const buttons = [...tools.querySelectorAll('button')];
      for (const each of buttons) each.disabled = true;
      say();
      try {
        await call('review_comment', { p_id: item.id, p_decision: decision });
      } catch (error) {
        say((error as Error).message);
        for (const each of buttons) each.disabled = false;
        return;
      }
      await load(already && decision === 'block' ? DONE.remove : DONE[decision]);
      note.focus();
    };
    const choices = [
      button('Approve', () => decide('approve'), { class: 'main', ...about }),
      button('Remove', () => decide('remove'), about),
      button(already ? 'Remove all from this member' : 'Remove and block', () => {
        const sure = button(already ? `Yes, remove all from ${item.name}` : `Yes, block ${item.name}`, () => decide('block'));
        tools.replaceChildren(sure, button('Cancel', () => {
          tools.replaceChildren(...choices);
          choices[2]!.focus();
        }));
        sure.focus();
      }, about),
    ];
    tools.append(...choices);
    return make('li', { class: 'item' },
      make('p', { class: 'reason' }, REASONS[item.reason]),
      make('p', { class: 'who', id: who }, make('strong', {}, item.name), make('time', { datetime: item.posted }, longDate(item.posted))),
      make('p', { class: 'body' }, item.body),
      where(item),
      tools,
    );
  }

  /** Get the list again after every decision, because blocking someone clears all they had waiting. */
  async function load(done = '') {
    try {
      const items = await call<Item[]>('review_queue');
      list.replaceChildren(...items.map(draw));
      say([done, items.length ? '' : 'Nothing to review.'].filter(Boolean).join(' '));
    } catch (error) {
      list.replaceChildren();
      say(`${done} ${(error as Error).message} `.trimStart(), button('Try again', () => load()));
    }
  }

  const refuse = () => say(`${message('not_reviewer')} `, make('a', { href: href('/account/') }, 'Go to your account'));
  if (!hasSession()) return refuse();
  async function start() {
    try {
      const [account] = await call<{ can_review: boolean }[]>('my_account');
      if (!account?.can_review) return refuse();
    } catch (error) {
      return say(`${(error as Error).message} `, button('Try again', start));
    }
    await load();
  }
  await start();
}
