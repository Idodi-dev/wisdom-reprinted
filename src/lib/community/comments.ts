import { href } from '../site.ts';
import { call, CommunityError } from './api.ts';
import { hasSession } from './session.ts';
import { rememberPlace } from './waiting.ts';

interface Comment {
  id: number;
  parent: number | null;
  name: string | null;
  body: string | null;
  posted: string;
  status: 'shown' | 'waiting' | 'hidden' | 'removed';
  mine: boolean;
}

const LIMIT = 1000;

/** Make an element. Text always goes in as text, so nothing a member writes can act as code. */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}
function button(text: string, action: () => unknown, attributes: Record<string, string> = {}) {
  const element = make('button', { type: 'button', ...attributes }, text);
  element.addEventListener('click', () => void action());
  return element;
}
const longDate = (posted: string) => new Date(posted).toLocaleDateString('en-US', { dateStyle: 'long' });

function connect(area: HTMLDetailsElement) {
  const { story, quote } = area.dataset;
  const place = { p_story: story, p_quote: quote ?? null };
  const count = area.querySelector<HTMLElement>('.count')!;
  const list = make('ol');
  const note = make('p', { class: 'note', role: 'status', tabindex: '-1' });
  const foot = make('div', { class: 'foot' });
  area.querySelector('.inside')!.append(list, note, foot);
  let loaded = false;

  const showCount = (total: number) => { count.textContent = total ? ` (${total})` : ''; };

  /** A link to the Account page that brings the reader back here. */
  function accountLink(text: string) {
    const link = make('a', { href: href('/account/') }, text);
    link.addEventListener('click', () => rememberPlace(area.id));
    return link;
  }

  async function load() {
    let comments: Comment[];
    try {
      comments = await call<Comment[]>('list_comments', place);
    } catch (error) {
      list.replaceChildren();
      foot.replaceChildren(make('p', {}, (error as Error).message), make('p', {}, button('Try again', load, { class: 'plain' })));
      return;
    }
    loaded = true;
    showCount(comments.filter((comment) => comment.status === 'shown').length);
    const items = new Map<number, HTMLLIElement>();
    list.replaceChildren();
    for (const comment of comments) {
      const item = draw(comment);
      items.set(comment.id, item);
      const above = comment.parent === null ? undefined : items.get(comment.parent);
      if (!above) list.append(item);
      else (above.querySelector('ol') ?? above.appendChild(make('ol'))).append(item);
    }
    foot.replaceChildren(hasSession() ? form() : make('p', {}, accountLink('Sign in to comment')));
    if (!comments.length) list.append(make('li', { class: 'gone' }, 'No comments yet.'));
  }

  function draw(comment: Comment): HTMLLIElement {
    const item = make('li', { tabindex: '-1', 'data-id': String(comment.id), 'data-mine': String(comment.mine) });
    if (comment.body === null) {
      item.append(make('p', { class: 'gone' }, comment.status === 'removed' ? 'Comment removed' : 'Comment hidden until we look at it'));
      return item;
    }
    const name = comment.name ?? '';
    item.append(
      make('p', { class: 'who' }, make('strong', {}, name), make('time', { datetime: comment.posted }, longDate(comment.posted))),
      make('p', { class: 'body' }, comment.body),
    );
    if (comment.status === 'waiting') item.append(make('p', { class: 'only-you' }, 'Only you can see this until we review it.'));
    if (comment.status === 'hidden') item.append(make('p', { class: 'only-you' }, 'Someone reported this. Only you can see it until we look at it.'));
    if (!hasSession()) return item;

    const tools = make('p', { class: 'tools' });
    /** Ask once more before doing something that can't be taken back. */
    const confirmed = (yes: string, no: string, action: () => Promise<string>, from: () => HTMLButtonElement) => {
      const before = [...tools.children];
      const agree = button(yes, async () => {
        agree.disabled = true;
        note.textContent = '';
        try {
          const done = await action();
          await load();
          note.textContent = done;
          note.focus();
        } catch (error) {
          note.textContent = (error as Error).message;
          tools.replaceChildren(...before);
        }
      });
      tools.replaceChildren(agree, button(no, () => {
        tools.replaceChildren(...before);
        from().focus();
      }));
      agree.focus();
    };

    if (comment.status === 'shown' && comment.parent === null) {
      tools.append(button('Reply', () => {
        list.querySelector('form')?.remove();
        tools.after(form(comment));
        item.querySelector('textarea')!.focus();
      }, { 'aria-label': `Reply to ${name}` }));
    }
    if (comment.mine) {
      const remove = button('Delete', () => confirmed('Yes, delete it', 'Keep it', async () => {
        await call('remove_my_comment', { p_id: comment.id });
        return 'Your comment is deleted.';
      }, () => remove));
      tools.append(remove);
    } else {
      const report = button('Report', () => confirmed('Yes, report it', 'Cancel', async () => {
        const result = await call<'hidden' | 'kept'>('report_comment', { p_id: comment.id });
        return result === 'kept' ? "Thanks. We've already checked this comment, so it stays up." : "Thanks. It's hidden until we look at it.";
      }, () => report), { 'aria-label': `Report ${name}'s comment` });
      tools.append(report);
    }
    item.append(tools);
    return item;
  }

  /** The box for a new comment, or for a reply. What is typed survives reloading or signing in. */
  function form(replyTo?: Comment) {
    const key = `wisdom-draft:${area.id}:${replyTo?.id ?? ''}:${story}`;
    const id = `${area.id}-${replyTo ? `reply-${replyTo.id}` : 'new'}`;
    const box = make('textarea', { id, maxlength: String(LIMIT), 'aria-describedby': `${id}-hint` });
    const problem = make('p', { class: 'problem', role: 'alert' });
    const send = make('button', { type: 'submit', class: 'main' }, replyTo ? 'Post reply' : 'Post');
    const element = make('form', { novalidate: '' },
      make('label', { for: id }, replyTo ? `Reply to ${replyTo.name}` : 'Add a comment'),
      box,
      make('p', { class: 'hint', id: `${id}-hint` }, 'Argue about the words, not each other. See the ', make('a', { href: href('/comment-rules/') }, 'comment rules'), '.'),
      problem,
      make('div', { class: 'send' }, send),
    );
    if (replyTo) send.after(button('Cancel', () => element.remove(), { class: 'plain' }));
    try {
      box.value = sessionStorage.getItem(key) ?? '';
    } catch {}
    box.addEventListener('input', () => {
      try {
        sessionStorage.setItem(key, box.value);
      } catch {}
    });

    element.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (send.disabled) return;
      problem.replaceChildren();
      note.textContent = '';
      if (!box.value.trim()) {
        problem.textContent = 'Write something first.';
        return box.focus();
      }
      send.disabled = true;
      try {
        const status = await call<'shown' | 'waiting'>('add_comment', { ...place, p_parent: replyTo?.id ?? null, p_body: box.value });
        try {
          sessionStorage.removeItem(key);
        } catch {}
        await load();
        note.textContent = status === 'waiting' ? "Thanks. We check each member's first comment before others can see it." : 'Your comment is posted.';
        const mine = [...list.querySelectorAll<HTMLElement>('li[data-id]')].filter((item) => item.dataset.mine === 'true');
        mine.sort((a, b) => Number(b.dataset.id) - Number(a.dataset.id))[0]?.focus();
      } catch (error) {
        const { code, message } = error as CommunityError;
        if (code === 'not_member') problem.replaceChildren('Almost there. ', accountLink('Choose a public name'), ' and your words will still be here.');
        else if (code === 'not_signed_in') problem.replaceChildren('Your sign-in ran out. ', accountLink('Sign in again'), ' and your words will still be here.');
        else problem.textContent = message;
        send.disabled = false;
      }
    });
    return element;
  }

  const open = () => { if (area.open && !loaded) void load(); };
  area.addEventListener('toggle', open);
  return { area, quote: quote ?? null, showCount };
}

export function startComments() {
  const sections = [...document.querySelectorAll<HTMLDetailsElement>('.comments')].map(connect);
  if (!sections.length) return;

  const openLinked = () => {
    const linked = sections.find(({ area }) => `#${area.id}` === location.hash);
    if (!linked) return;
    linked.area.open = true;
    linked.area.scrollIntoView();
  };
  addEventListener('hashchange', openLinked);
  openLinked();

  // Ask for all the counts once, when the reader gets near the first of them.
  const near = new IntersectionObserver(async (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    try {
      const counts = await call<{ quote: string | null; total: number }[]>('comment_counts', { p_story: sections[0]!.area.dataset.story });
      for (const { quote, showCount } of sections) showCount(counts.find((count) => count.quote === quote)?.total ?? 0);
    } catch {
      // Opening the comments says what went wrong.
    }
  }, { rootMargin: '800px' });
  for (const { area } of sections) near.observe(area);
}
