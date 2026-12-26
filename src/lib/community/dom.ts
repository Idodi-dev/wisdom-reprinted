/** Make an element. Text always goes in as text, so nothing a member writes can act as code. */
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

export function button(text: string, action: () => unknown, attributes: Record<string, string> = {}) {
  const element = make('button', { type: 'button', ...attributes }, text);
  element.addEventListener('click', () => void action());
  return element;
}

export const longDate = (posted: string) => new Date(posted).toLocaleDateString('en-US', { dateStyle: 'long' });
