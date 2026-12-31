import { make } from './community/dom.ts';
import { realResults, realWords, searchWords } from './search.ts';
import { href } from './site.ts';

/** A place inside a page that has some of the words, as the search tool describes it. */
interface Part {
  title: string;
  url: string;
  /** Plain text with <mark> around each found word. */
  excerpt: string;
  /** Where the found words are, counted in words from the start of the page. */
  locations: number[];
}
interface Page extends Omit<Part, 'title'> {
  content: string;
  meta: { title: string };
  sub_results: Part[];
}
interface Tool {
  options(options: { baseUrl: string; excerptLength: number }): Promise<void>;
  /** This site has no filters. Asking for them is how to learn whether the search index loaded. */
  filters(): Promise<unknown>;
  /** Nothing comes back when the reader has typed something newer. */
  debouncedSearch(query: string, options: object, wait: number): Promise<{ results: { data(): Promise<Page> }[] } | null>;
}

/** How many results show at first, and how many more each time. */
const SCREENFUL = 8;
/** How many pages to look through before saying nothing was found. The best matches come first. */
const FAR = 24;
/** How many places inside a page one result can show. */
const PARTS = 3;

const wordsIn = (page: Page) => {
  const all = page.content.split(/\s+/);
  return (part: Pick<Part, 'locations'>) => part.locations.map((place) => all[place] ?? '');
};

/** The text around a match, with only the real matches highlighted. */
function around(part: Pick<Part, 'excerpt'>, real: string[]) {
  const box = document.createElement('template');
  // The search tool escapes the page's text and adds nothing but the marks.
  box.innerHTML = part.excerpt;
  for (const mark of box.content.querySelectorAll('mark')) if (!real.includes(mark.textContent!)) mark.replaceWith(mark.textContent!);
  return make('p', {}, box.content);
}

function result(page: Page, typed: string[]) {
  const find = wordsIn(page);
  const real = realWords(find(page), typed);
  const parts = page.sub_results.filter((part) => find(part).some((word) => real.includes(word))).slice(0, PARTS);
  return make('li', { class: 'result' }, make('h2', {}, make('a', { href: page.url }, page.meta.title)),
    parts.length
      ? make('ul', {}, ...parts.map((part) => make('li', {}, ...(part.url === page.url ? [] : [make('a', { href: part.url }, part.title)]), around(part, real))))
      : around(page, real));
}

export async function startSearch() {
  const area = document.querySelector<HTMLElement>('.search');
  if (!area) return;
  const box = area.querySelector('input')!;
  const [status, list, more] = [area.querySelector<HTMLElement>('.status')!, area.querySelector<HTMLElement>('.results')!, area.querySelector('button')!];

  const fail = () => { document.documentElement.dataset.searchFailed = ''; };
  let tool: Tool;
  try {
    tool = (await import(/* @vite-ignore */ href('/pagefind/pagefind.js'))) as Tool;
    await tool.options({ baseUrl: href('/'), excerptLength: 24 });
    await tool.filters();
  } catch {
    return fail();
  }

  let typed: string[] = [];
  let rest: { data(): Promise<Page> }[] = [];
  let loaded: (Page & { found: string[]; title: string })[] = [];

  /** Load until there are enough real results. */
  async function show(wanted: number) {
    const asked = typed;
    let real = realResults(loaded, typed);
    while (real.length < wanted && rest.length && (real.length || loaded.length < FAR)) {
      const next = await Promise.all(rest.splice(0, SCREENFUL).map((each) => each.data()));
      if (asked !== typed) return;
      loaded.push(...next.map((page) => ({ ...page, found: wordsIn(page)(page), title: page.meta.title })));
      real = realResults(loaded, typed);
    }
    const count = Math.min(real.length, wanted);
    list.replaceChildren(...real.slice(0, count).map((page) => result(page, typed)));
    more.hidden = !count || (real.length <= wanted && !rest.length);
    if (count) status.textContent = more.hidden ? `${count} ${count === 1 ? 'result' : 'results'}` : `The first ${count} results`;
    else status.replaceChildren('Nothing on that yet. Try another word, or ', make('a', { href: href('/stories/') }, 'see all stories'), '.');
  }

  async function search() {
    const words = searchWords(box.value);
    typed = words;
    // Kept with this page in the browser's history, for a reader who opens a result and comes back.
    history.replaceState({ ...history.state, search: box.value }, '');
    if (!words.length) {
      status.textContent = '';
      more.hidden = true;
      return list.replaceChildren();
    }
    const found = await tool.debouncedSearch(words.join(' '), {}, 150);
    if (!found || typed !== words) return;
    [rest, loaded] = [found.results, []];
    await show(SCREENFUL);
  }

  async function showMore() {
    const before = list.children.length;
    await show(before + SCREENFUL);
    list.children[before]?.querySelector('a')!.focus();
  }

  box.addEventListener('input', () => void search().catch(fail));
  more.addEventListener('click', () => void showMore().catch(fail));
  area.addEventListener('submit', (event) => event.preventDefault());
  // Something may have been typed while this was loading.
  box.value ||= history.state?.search ?? '';
  if (box.value) void search().catch(fail);
}
