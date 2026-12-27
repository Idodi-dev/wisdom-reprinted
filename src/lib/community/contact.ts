import { call, type CommunityError } from './api.ts';

export function startContact() {
  const page = document.querySelector<HTMLElement>('.contact')!;
  const form = page.querySelector('form')!;
  const note = page.querySelector<HTMLElement>('.note')!;
  const problem = page.querySelector<HTMLElement>('.problem')!;
  const send = page.querySelector<HTMLButtonElement>('button')!;
  const message = page.querySelector('textarea')!;
  const reply = page.querySelector('input')!;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    const complain = (text: string, at?: HTMLElement) => { problem.textContent = text; at?.focus(); };
    complain('');
    if (!message.value.trim()) return complain('Write something first.', message);
    send.disabled = true;
    try {
      await call('send_message', { p_body: message.value, p_reply_to: reply.value.trim() || null });
      form.hidden = true;
      note.textContent = 'Thanks. We got your message.';
      note.focus();
    } catch (error) {
      complain((error as Error).message, (error as CommunityError).code === 'bad_email' ? reply : undefined);
    } finally {
      send.disabled = false;
    }
  });
}
