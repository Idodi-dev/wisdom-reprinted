import { call, CommunityError, message } from './api.ts';
import { finishSignIn, hasSession, signIn, signOut } from './session.ts';
import { forgetSides, sendSides } from './sides.ts';
import { forgetWaiting, pendingVote, whatWaits } from './waiting.ts';

type State = 'loading' | 'out' | 'join' | 'member' | 'down';
interface Account {
  name: string;
  can_review: boolean;
  blocked: boolean;
}

const page = () => document.querySelector<HTMLElement>('.account')!;
const find = <T extends HTMLElement = HTMLElement>(selector: string) => page().querySelector<T>(selector)!;
const say = (text = '') => { find('.news').textContent = text; };
const complain = (text = '') => { find('.problem').textContent = text; };

function show(state: State) {
  for (const section of page().querySelectorAll<HTMLElement>('[data-state]')) section.hidden = section.dataset.state !== state;
  document.documentElement.toggleAttribute('data-member', hasSession());
  document.title = document.title.replace(/^[^|]+/, hasSession() ? 'Account ' : 'Sign in ');
  find('.waiting').hidden = !pendingVote();
  // Move to the new part of the page, so people using a keyboard or a screen reader aren't left behind.
  if (state !== 'loading') (find(`[data-state="${state}"]`).querySelector('h2') ?? find('h1')).focus();
}

/** Count the vote the reader made before signing in, then take them back to where they were. */
async function goBack(): Promise<boolean> {
  const { vote, target } = whatWaits();
  try {
    if (target && vote) await call('cast_vote', { p_story: vote.story, p_quote: vote.quote, p_fits: vote.fits });
  } catch (error) {
    // Keep the vote for "Try again", unless trying again can't help.
    if ((error as CommunityError).code !== 'unavailable') forgetWaiting();
    throw error;
  }
  forgetWaiting();
  if (!target) return false;
  location.replace(target);
  return true;
}

/** Only the owner sees the way to the control panel, with how many comments and messages are waiting. */
async function offerReview() {
  const link = find('.to-review');
  link.hidden = false;
  try {
    const [now] = await call<{ waiting: number; reported: number; messages: number }[]>('overview');
    const left = now!.waiting + now!.reported + now!.messages;
    link.querySelector('a')!.textContent = left ? `Control panel (${left} waiting)` : 'Control panel';
  } catch {
    // The control panel says what went wrong.
  }
}

async function refresh() {
  if (!hasSession()) return show('out');
  try {
    const [account] = await call<Account[]>('my_account');
    if (!account) return show('join');
    if (account.blocked) complain(message('blocked'));
    else {
      await sendSides();
      if (await goBack()) return;
    }
    find('.name').textContent = account.name;
    show('member');
    if (account.can_review) void offerReview();
  } catch (error) {
    if ((error as CommunityError).code === 'not_signed_in') {
      // The saved sign-in has expired, or the account is gone.
      await signOut().catch(() => {});
      return show('out');
    }
    complain((error as Error).message);
    show('down');
  }
}

/** Run something from a button, once at a time, and say so if it fails. */
function on(selector: string, action: () => Promise<void> | void, event = 'click') {
  const element = find(selector);
  element.addEventListener(event, async (happened) => {
    happened.preventDefault();
    const button = element.matches('button') ? (element as HTMLButtonElement) : element.querySelector('button')!;
    if (button.disabled) return;
    button.disabled = true;
    complain();
    say();
    try {
      await action();
    } catch (error) {
      complain((error as Error).message);
    } finally {
      button.disabled = false;
    }
  });
}

async function leaveForGood(farewell: string) {
  await call('delete_my_account');
  await signOut().catch(() => {});
  forgetWaiting();
  forgetSides();
  show('out');
  say(farewell);
}

async function join() {
  const form = find<HTMLFormElement>('form');
  const name = form.elements.namedItem('name') as HTMLInputElement;
  const age = form.elements.namedItem('age') as HTMLInputElement;
  const problem = find('#form-problem');
  const point = (at: HTMLInputElement | undefined, text = '') => {
    problem.textContent = text;
    for (const input of [name, age]) input.toggleAttribute('aria-invalid', false);
    at?.setAttribute('aria-invalid', 'true');
    at?.focus();
  };
  point(undefined);
  if (!age.checked) return point(age, message('too_young'));
  try {
    await call('join_site', { p_name: name.value, p_is_13: true });
  } catch (error) {
    const { code } = error as CommunityError;
    if (code === 'bad_name' || code === 'name_taken') return point(name, (error as Error).message);
    if (code === 'not_signed_in') return refresh();
    throw error;
  }
  await refresh();
}

export async function startAccount() {
  on('.google', signIn);
  on('form', join, 'submit');
  on('.cancel', () => leaveForGood('Your sign-in is removed.'));
  on('.leave', async () => {
    await signOut().catch(() => {});
    show('out');
    say("You're signed out.");
  });
  const sure = find('.sure');
  on('.delete', () => { sure.hidden = false; find('.really').focus(); });
  on('.keep', () => { sure.hidden = true; find('.delete').focus(); });
  on('.really', () => leaveForGood('Your account, votes and comments are deleted.'));
  on('.again', refresh);

  try {
    await finishSignIn();
  } catch (error) {
    complain((error as Error).message);
  }
  await refresh();
}
