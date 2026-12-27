import type { Side } from '../opinion.ts';
import { ago, href } from '../site.ts';
import { buildThread, type Branch, type Comment, type Order } from '../thread.ts';
import { call, type CommunityError } from './api.ts';
import { button, make } from './dom.ts';
import { refreshPulse } from './pulse.ts';
import { hasSession } from './session.ts';
import { loadSides, movedTo, mySides, watchSides } from './sides.ts';
import { rememberPlace } from './waiting.ts';

const LIMIT = 1000;
/** How many threads the service sends at a time, and how many replies show under each comment. */
const PAGE = 10;
const REPLIES = 3;
const DEEPEST = 4;

function read(key: string) {
  try {
    return sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}
function write(key: string, value: string) {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {}
}

function connect(area: HTMLElement) {
  const story = area.dataset.story!;
  const speakers: Record<string, string> = JSON.parse(area.dataset.speakers!);
  const sides: string[] = JSON.parse(area.dataset.sides!);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => area.querySelector<T>(selector)!;
  const list = find<HTMLOListElement>('.thread');
  const note = find('.note');
  const foot = find('.foot');
  const orders = [...area.querySelectorAll<HTMLButtonElement>('.order button')];

  let comments: Comment[] = [];
  let order: Order = 'top';
  let pages = 1;
  let total = 0;
  const opened = new Set<number>();
  /** Comments whose whole thread is wanted, wherever it ranks. */
  const whole = new Set<number>();

  const draftKey = (replyTo?: number) => `wisdom-draft:${story}:${replyTo ?? ''}`;
  const aboutKey = `wisdom-about:${story}`;

  /** Leave for the Account page, and come back to the same spot. */
  function leaveToSignIn(place: string) {
    rememberPlace(place);
    location.href = href('/account/');
  }

  const ask = (part: { p_order?: Order; p_skip?: number; p_around?: number }) => call<Comment[]>('story_thread', { p_story: story, ...part });

  async function load(): Promise<boolean> {
    try {
      const parts = await Promise.all([
        ...Array.from({ length: pages }, (_, i) => ask({ p_order: order, p_skip: i * PAGE })),
        ...[...whole].map((id) => ask({ p_around: id })),
      ]);
      comments = [...new Map(parts.flat().map((comment) => [comment.id, comment])).values()];
      total = comments[0]?.threads ?? 0;
    } catch (error) {
      list.replaceChildren();
      foot.replaceChildren(make('p', {}, `${(error as Error).message} `, button('Try again', load, { class: 'plain' })));
      return false;
    }
    draw();
    void countQuotes();
    return true;
  }

  /** How much each quote is talked about, beside its link to the discussion. */
  async function countQuotes() {
    const links = document.querySelectorAll<HTMLElement>('.discuss');
    if (!links.length) return;
    const talk = await call<{ quote: string; total: number }[]>('quote_talk', { p_story: story }).catch(() => []);
    for (const link of links) {
      const about = talk.find(({ quote }) => quote === link.dataset.quote)?.total;
      link.querySelector('.n')!.textContent = about ? ` (${about})` : '';
    }
  }

  /** Load the next threads, and move the reader to the first new one. */
  async function more() {
    const before = new Set(comments.map(({ id }) => `comment-${id}`));
    pages++;
    if (!(await load())) return void pages--;
    ([...list.children] as HTMLElement[]).find(({ id }) => !before.has(id))?.focus({ preventScroll: true });
  }

  function draw() {
    const thread = buildThread(comments, order);
    const left = total - thread.length;
    list.replaceChildren(...thread.map(item));
    find('.order').hidden = thread.length < 2;
    foot.replaceChildren();
    if (left > 0) foot.append(button(`Show more (${left} ${left === 1 ? 'thread' : 'threads'} left)`, more, { class: 'more' }));
    if (!thread.length) foot.append(make('p', { class: 'gone' }, 'Nobody has said anything yet. Yours would be the first comment.'));
  }

  function item(comment: Branch): HTMLLIElement {
    const line = make('li', { id: `comment-${comment.id}`, tabindex: '-1', 'data-mine': String(comment.mine) });
    if (comment.body === null) {
      line.append(make('p', { class: 'gone' }, comment.status === 'removed' ? 'Comment removed' : 'Comment hidden until we look at it'));
    } else {
      const who = make('p', { class: 'who' }, make('strong', {}, comment.name ?? ''), make('time', { datetime: comment.posted, title: new Date(comment.posted).toLocaleString('en-US') }, ago(comment.posted, new Date())));
      if (comment.quote && comment.parent === null && speakers[comment.quote]) who.append(make('a', { href: `#r-${comment.quote}` }, `About ${speakers[comment.quote]}'s quote`));
      line.append(who, make('p', { class: 'body' }, comment.body));
      if (comment.minds) line.append(make('p', { class: 'minds' }, comment.minds === 1 ? "Changed one reader's mind" : `Changed ${comment.minds} readers' minds`));
      if (comment.status === 'waiting') line.append(make('p', { class: 'only-you' }, 'Only you can see this until we review it.'));
      if (comment.status === 'hidden') line.append(make('p', { class: 'only-you' }, 'Someone reported this. Only you can see it until we look at it.'));
      line.append(tools(comment));
      if (read(draftKey(comment.id))) line.append(form(comment));
    }
    if (comment.replies.length) {
      const all = opened.has(comment.id) || comment.replies.length <= REPLIES + 1;
      const rest = comment.replies.length - REPLIES;
      line.append(make('ol', {}, ...(all ? comment.replies : comment.replies.slice(0, REPLIES)).map(item)));
      if (!all) line.append(button(`Show ${rest} more replies`, () => { opened.add(comment.id); draw(); }, { class: 'plain more-replies' }));
    }
    if (comment.parent === null && (comment.below ?? 0) > under(comment)) {
      line.append(button(`Show the whole thread (${comment.below} replies)`, () => { whole.add(comment.id); openAll(comment.id); return load(); }, { class: 'plain more-replies' }));
    }
    return line;
  }

  /** How many of a thread's readable replies are already here. */
  const under = (comment: Branch): number => comment.replies.reduce((sum, reply) => sum + Number(reply.body !== null) + under(reply), 0);
  /** Show every reply directly under a comment. */
  const openAll = (id: number) => void opened.add(id);

  function tools(comment: Branch) {
    const name = comment.name ?? '';
    const row = make('p', { class: 'choices' });
    const swap = (...next: Node[]) => {
      const before = [...row.childNodes];
      row.replaceChildren(...next);
      return () => row.replaceChildren(...before);
    };
    /** Do something, load the thread again and say what happened. */
    const act = async (action: () => Promise<string>, undo?: () => void) => {
      for (const each of row.querySelectorAll('button')) each.disabled = true;
      note.textContent = '';
      try {
        const done = await action();
        await load();
        note.textContent = done;
        note.focus();
      } catch (error) {
        note.textContent = (error as Error).message;
        undo?.();
        for (const each of row.querySelectorAll('button')) each.disabled = false;
      }
    };
    /** Ask once more before doing something that can't be taken back. */
    const confirmed = (yes: string, no: string, from: HTMLButtonElement, action: () => Promise<string>) => {
      const agree = button(yes, () => act(action, back));
      const back = swap(agree, button(no, () => { back(); from.focus(); }));
      agree.focus();
    };
    if (comment.status === 'shown' && !comment.mine) {
      const like = make('button', { type: 'button', class: 'like', 'aria-pressed': String(comment.liked) });
      const show = () => {
        like.setAttribute('aria-pressed', String(comment.liked));
        like.textContent = `${comment.liked ? 'Liked' : 'Like'}${comment.likes ? ` (${comment.likes})` : ''}`;
        like.setAttribute('aria-label', `${like.textContent}, ${name}'s comment`);
        const saved = comments.find(({ id }) => id === comment.id)!;
        Object.assign(saved, { likes: comment.likes, liked: comment.liked });
      };
      show();
      like.addEventListener('click', async () => {
        if (!hasSession()) return leaveToSignIn(`comment-${comment.id}`);
        if (like.getAttribute('aria-disabled') === 'true') return;
        like.setAttribute('aria-disabled', 'true');
        note.textContent = '';
        try {
          comment.likes = await call<number>('like_comment', { p_id: comment.id, p_like: !comment.liked });
          comment.liked = !comment.liked;
          show();
        } catch (error) {
          const { code, message } = error as CommunityError;
          if (code === 'not_signed_in' || code === 'not_member') return leaveToSignIn(`comment-${comment.id}`);
          note.textContent = message;
        } finally {
          like.removeAttribute('aria-disabled');
        }
      });
      row.append(like);
    } else if (comment.likes) row.append(make('span', { class: 'liked-by' }, `${comment.likes} ${comment.likes === 1 ? 'like' : 'likes'}`));

    if (comment.status === 'shown' && comment.depth < DEEPEST) {
      row.append(button('Reply', () => {
        for (const open of list.querySelectorAll('form')) open.remove();
        const reply = form(comment);
        row.after(reply);
        reply.querySelector('textarea')!.focus();
      }, { 'aria-label': `Reply to ${name}` }));
    }
    if (!hasSession()) return row;
    if (comment.mine) {
      const remove = button('Delete', () => confirmed('Yes, delete it', 'Keep it', remove, async () => {
        await call('remove_my_comment', { p_id: comment.id });
        void refreshPulse();
        return 'Your comment is deleted.';
      }));
      row.append(remove);
      return row;
    }
    const side = mySides()[story];
    if (comment.credited) row.append(make('span', { class: 'liked-by' }, 'Changed your mind'));
    else if (side && comment.status === 'shown') {
      const changed = button('Changed my mind', () => {
        const others = ([1, 2, 3] as Side[]).filter((other) => other !== side).map((other) => button(sides[other - 1]!, () => act(async () => {
          await call('credit_comment', { p_id: comment.id, p_side: other });
          movedTo(story, other);
          void refreshPulse();
          return `Your vote moved to "${sides[other - 1]}", and ${name} gets the credit.`;
        }, back)));
        const back = swap(make('span', { class: 'ask' }, 'Where do you stand now?'), ...others, button('Cancel', () => { back(); changed.focus(); }));
        others[0]!.focus();
      }, { 'aria-label': `${name}'s comment changed my mind` });
      row.append(changed);
    }
    if (comment.status === 'shown') {
      const report = button('Report', () => confirmed('Yes, report it', 'Cancel', report, async () => {
        const result = await call<'hidden' | 'kept'>('report_comment', { p_id: comment.id });
        return result === 'kept' ? "Thanks. We've already checked this comment, so it stays up." : "Thanks. It's hidden until we look at it.";
      }), { 'aria-label': `Report ${name}'s comment` });
      row.append(report);
    }
    return row;
  }

  /** The box for a new comment, or for a reply. What is typed survives reloading or signing in. */
  function form(replyTo?: Comment) {
    const key = draftKey(replyTo?.id);
    const id = replyTo ? `reply-${replyTo.id}` : 'new-comment';
    const label = make('label', { for: id }, replyTo ? `Reply to ${replyTo.name}` : 'What do you think?');
    const box = make('textarea', { id, maxlength: String(LIMIT), 'aria-describedby': `${id}-hint` });
    const problem = make('p', { class: 'problem', role: 'alert' });
    const send = make('button', { type: 'submit', class: 'main-button' }, replyTo ? 'Post reply' : 'Post comment');
    const about = make('p', { class: 'about' });
    const element = make('form', { novalidate: '' }, label, about, box,
      make('p', { class: 'hint', id: `${id}-hint` }, 'Argue with the idea, not the person. See the ', make('a', { href: href('/comment-rules/') }, 'comment rules'), '.'),
      problem, make('div', { class: 'send' }, send));
    if (replyTo) send.after(button('Cancel', () => {
      write(key, '');
      element.remove();
      document.getElementById(`comment-${replyTo.id}`)?.focus({ preventScroll: true });
    }, { class: 'plain' }));
    box.value = read(key);
    box.addEventListener('input', () => write(key, box.value));

    const showAbout = () => {
      const quote = replyTo ? '' : read(aboutKey);
      const speaker = speakers[quote];
      about.replaceChildren(...(speaker ? [`About ${speaker}'s quote. `, button('Make it about the story', () => { write(aboutKey, ''); showAbout(); box.focus(); }, { class: 'plain' })] : []));
    };
    const showLabel = () => {
      const side = mySides()[story];
      if (!replyTo) label.textContent = side ? `You voted "${sides[side - 1]}". Why?` : 'What do you think?';
    };
    showAbout();
    showLabel();
    if (!replyTo) {
      watchSides(showLabel);
      element.addEventListener('about', showAbout);
    }

    element.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (send.disabled) return;
      problem.textContent = '';
      note.textContent = '';
      if (!box.value.trim()) {
        problem.textContent = 'Write something first.';
        return box.focus();
      }
      const place = replyTo ? `comment-${replyTo.id}` : 'discussion';
      if (!hasSession()) return leaveToSignIn(place);
      send.disabled = true;
      try {
        const quote = replyTo ? null : read(aboutKey) || null;
        const status = await call<'shown' | 'waiting'>('add_comment', { p_story: story, p_quote: quote, p_parent: replyTo?.id ?? null, p_body: box.value });
        write(key, '');
        if (!replyTo) {
          write(aboutKey, '');
          box.value = '';
          showAbout();
        } else openAll(replyTo.id);
        // It may rank far below what is loaded, so find it and ask for its thread too.
        const latest = await ask(replyTo ? { p_around: replyTo.id } : { p_order: 'new' }).catch(() => []);
        const mine = latest.filter((comment) => comment.mine).sort((a, b) => b.id - a.id)[0];
        if (mine) whole.add(mine.id);
        await load();
        void refreshPulse();
        note.textContent = status === 'waiting' ? 'Thanks. We check this before others can see it.' : 'Your comment is posted.';
        const posted = mine && document.getElementById(`comment-${mine.id}`);
        posted?.scrollIntoView({ block: 'center' });
        posted?.focus({ preventScroll: true });
      } catch (error) {
        const { code, message } = error as CommunityError;
        if (code === 'not_member' || code === 'not_signed_in') return leaveToSignIn(place);
        problem.textContent = message;
      } finally {
        send.disabled = false;
      }
    });
    return element;
  }

  const main = form();
  find('.write').append(main);
  const startWriting = () => {
    main.dispatchEvent(new Event('about'));
    main.scrollIntoView({ block: 'center' });
    main.querySelector('textarea')!.focus({ preventScroll: true });
  };
  area.addEventListener('write', startWriting);
  for (const link of document.querySelectorAll<HTMLElement>('.discuss')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      write(aboutKey, link.dataset.quote!);
      startWriting();
    });
  }
  for (const each of orders) {
    each.addEventListener('click', () => {
      order = each.dataset.order as Order;
      for (const other of orders) other.setAttribute('aria-pressed', String(other === each));
      // With every thread here, sorting them again is enough.
      if (comments.filter(({ parent }) => parent === null).length >= total) return draw();
      pages = 1;
      void load();
    });
  }
  // What a reader can do with a comment depends on whether they have picked a side.
  let hadSide = false;
  watchSides(() => {
    const has = Boolean(mySides()[story]);
    if (has !== hadSide && comments.length && !list.contains(document.activeElement)) draw();
    hadSide = has;
  });

  /** A link to one comment opens the thread at that comment. */
  async function goToLinked() {
    const id = Number(/^#comment-(\d+)$/.exec(location.hash)?.[1]);
    if (!id) return;
    if (!comments.some((comment) => comment.id === id)) {
      whole.add(id);
      if (!(await load())) return;
    }
    for (let at = comments.find((comment) => comment.id === id); at; at = comments.find((comment) => comment.id === at!.parent)) opened.add(at.parent ?? 0);
    draw();
    const linked = document.getElementById(`comment-${id}`);
    linked?.scrollIntoView({ block: 'center' });
    linked?.focus({ preventScroll: true });
  }
  return { load, goToLinked };
}

export function startDiscussion() {
  const area = document.querySelector<HTMLElement>('.discussion');
  if (!area) return;
  const { load, goToLinked } = connect(area);
  let loaded: Promise<unknown> | undefined;
  const begin = () => (loaded ??= Promise.all([load(), loadSides()]));
  const linked = () => { if (/^#comment-\d+$/.test(location.hash)) void begin().then(goToLinked); };
  addEventListener('hashchange', linked);
  linked();
  // Otherwise, load the thread when the reader gets near it, or near a quote that says how much it's discussed.
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    void begin();
  }, { rootMargin: '1200px' });
  near.observe(area);
  for (const link of document.querySelectorAll('.discuss')) near.observe(link);
}
