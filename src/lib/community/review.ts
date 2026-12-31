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
interface Mail {
  id: number;
  body: string;
  reply_to: string | null;
  sent: string;
}
interface Overview {
  comments: boolean;
  votes: boolean;
  joining: boolean;
  hold: boolean;
  waiting: number;
  reported: number;
  messages: number;
  members: number;
  new_members: number;
  new_comments: number;
  space: number;
}
/** What the page knows about the site's stories and quotes, from when it was built. */
interface Places {
  stories: Record<string, string>;
  speakers: Record<string, string>;
}
type Decision = 'approve' | 'remove' | 'block';
type Switch = 'comments' | 'votes' | 'joining' | 'hold';

/** What the free plan allows, in MB. */
const SPACE = 500;
const REASONS = { new: 'Waiting for you', reported: 'Reported by a member', blocked: 'Hidden because you blocked this member' };
const DONE = { approve: 'Approved. Everyone can see it now.', remove: 'Removed.', block: "Removed, and the member is blocked. Anything else they posted is hidden, except what you've approved." };
/** What each switch has just done: when turned on, and when turned off. */
const SWITCHED: Record<Switch, [string, string]> = {
  comments: ['Comments are open again.', 'Comments are paused for everyone but you.'],
  votes: ['Voting is open again.', 'Voting is paused. People can still take a vote back.'],
  joining: ['New people can join again.', 'Nobody new can join. Members can still take part.'],
  hold: ['Every new comment now waits for you.', "Only a member's first comment waits for you."],
};
const number = (count: number) => count.toLocaleString('en-US');

export async function startReview() {
  const page = document.querySelector<HTMLElement>('.review')!;
  const places: Places = JSON.parse(page.dataset.places!);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => page.querySelector<T>(selector)!;
  const list = find('.queue');
  const note = find('.note');
  const all = find<HTMLInputElement>('.all');
  const switches = [...page.querySelectorAll<HTMLButtonElement>('[data-switch]')];
  const say = (...text: (Node | string)[]) => note.replaceChildren(...text);

  let items: Item[] = [];
  const chosen = new Set<number>();

  function where({ story, quote }: Item) {
    const title = places.stories[story];
    const place = title ? make('a', { href: `${href(`/stories/${story}/`)}#${quote ? `r-${quote}` : 'discussion'}` }, title) : story;
    if (!quote) return make('p', { class: 'where' }, 'On the story ', place);
    const speaker = places.speakers[quote];
    return make('p', { class: 'where' }, speaker ? `On a quote by ${speaker} in ` : 'On a quote in ', place);
  }

  /** Do something from a row of buttons, then get everything again and say what happened. */
  async function act(row: HTMLElement, done: string, action: () => Promise<unknown>) {
    const buttons = [...row.querySelectorAll('button')].filter(({ disabled }) => !disabled);
    for (const each of buttons) each.disabled = true;
    say();
    try {
      await action();
    } catch (error) {
      say((error as Error).message);
      for (const each of buttons) each.disabled = false;
      return;
    }
    await load(done);
    note.focus();
  }

  /** Ask once more before doing something that can't be taken back. */
  function confirm(row: HTMLElement, yes: string, action: () => void) {
    const before = [...row.childNodes];
    const from = document.activeElement as HTMLElement | null;
    const sure = button(yes, action);
    row.replaceChildren(sure, button('Cancel', () => {
      row.replaceChildren(...before);
      from?.focus();
    }));
    sure.focus();
  }

  function draw(item: Item) {
    const already = item.reason === 'blocked';
    const who = `who-${item.id}`;
    const about = { 'aria-describedby': who };
    const tools = make('p', { class: 'choices' });
    const decide = (decision: Decision) => act(tools, already && decision === 'block' ? DONE.remove : DONE[decision], () => call('review_comment', { p_id: item.id, p_decision: decision }));
    tools.append(
      button('Approve', () => decide('approve'), { class: 'main', ...about }),
      button('Remove', () => decide('remove'), about),
      button(already ? 'Remove all from this member' : 'Remove and block', () =>
        confirm(tools, already ? `Yes, remove all from ${item.name}` : `Yes, block ${item.name}`, () => decide('block')), about),
    );
    const box = make('input', { type: 'checkbox', 'aria-label': `Select ${item.name}'s comment` });
    box.checked = chosen.has(item.id);
    box.addEventListener('change', () => {
      if (box.checked) chosen.add(item.id);
      else chosen.delete(item.id);
      drawMany();
    });
    return make('li', { class: 'item' },
      make('p', { class: 'reason' }, REASONS[item.reason]),
      make('p', { class: 'who', id: who }, make('label', {}, box, make('strong', {}, item.name)), make('time', { datetime: item.posted }, longDate(item.posted))),
      make('p', { class: 'body' }, item.body),
      where(item),
      tools,
    );
  }

  /** The buttons that work on every selected comment. */
  function drawMany() {
    const row = find('.many .choices');
    const count = chosen.size;
    const label = (text: string) => (count ? `${text} selected (${count})` : `${text} selected`);
    const decide = (decision: 'approve' | 'remove') => act(row, decision === 'approve' ? 'Approved. Everyone can see them now.' : 'Removed.', () =>
      call('review_comments', { p_ids: [...chosen], p_decision: decision }));
    const approve = button(label('Approve'), () => decide('approve'), { class: 'main' });
    const remove = button(label('Remove'), () => confirm(row, `Yes, remove ${count}`, () => decide('remove')));
    approve.disabled = remove.disabled = !count;
    row.replaceChildren(approve, remove);
    all.checked = count > 0 && count === items.length;
    all.indeterminate = count > 0 && count < items.length;
  }
  all.addEventListener('change', () => {
    chosen.clear();
    if (all.checked) for (const { id } of items) chosen.add(id);
    list.replaceChildren(...items.map(draw));
    drawMany();
  });

  function drawMail(mail: Mail) {
    const tools = make('p', { class: 'choices' });
    tools.append(button('Delete', () => confirm(tools, 'Yes, delete it', () => act(tools, 'Deleted.', () => call('clear_message', { p_id: mail.id })))));
    const who = make('p', { class: 'who' }, make('time', { datetime: mail.sent }, longDate(mail.sent)));
    if (mail.reply_to) who.prepend(make('a', { class: 'tap', href: `mailto:${mail.reply_to}` }, mail.reply_to));
    return make('li', { class: 'message' }, who, make('p', { class: 'body' }, mail.body), tools);
  }

  function drawNumbers(now: Overview) {
    const toReview = now.waiting + now.reported;
    find('.numbers').replaceChildren(...[
      `${number(now.members)} ${now.members === 1 ? 'member' : 'members'}, ${number(now.new_members)} new today`,
      `${number(now.new_comments)} ${now.new_comments === 1 ? 'comment' : 'comments'} today`,
      toReview > items.length ? `${number(toReview)} comments to review. The first ${items.length} are below.` : `${number(toReview)} to review`,
      `${now.space} of ${SPACE} MB used`,
    ].map((line) => make('li', {}, line)));
    for (const each of switches) each.setAttribute('aria-checked', String(now[each.dataset.switch as Switch]));
  }

  /** Get everything again after every decision, because blocking someone clears all they had waiting. */
  async function load(done = '') {
    try {
      const [[now], queue, mail] = await Promise.all([call<Overview[]>('overview'), call<Item[]>('review_queue'), call<Mail[]>('read_messages')]);
      items = queue;
      chosen.clear();
      list.replaceChildren(...items.map(draw));
      find('.mail').replaceChildren(...mail.map(drawMail));
      find('.many').hidden = !items.length;
      find('.empty').hidden = items.length > 0;
      find('.no-mail').hidden = mail.length > 0;
      drawMany();
      drawNumbers(now!);
      find('.panel').hidden = false;
      say(done);
    } catch (error) {
      find('.panel').hidden = true;
      say(`${done} ${(error as Error).message} `.trimStart(), button('Try again', () => load()));
    }
  }

  for (const each of switches) {
    each.addEventListener('click', async () => {
      if (each.disabled) return;
      const [name, on] = [each.dataset.switch as Switch, each.getAttribute('aria-checked') !== 'true'];
      each.disabled = true;
      say();
      try {
        await call('set_switch', { p_name: name, p_on: on });
        each.setAttribute('aria-checked', String(on));
        say(SWITCHED[name][on ? 0 : 1]);
      } catch (error) {
        say((error as Error).message);
      } finally {
        each.disabled = false;
        each.focus();
      }
    });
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
