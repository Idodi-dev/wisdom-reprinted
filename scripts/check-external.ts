import { loadLibrary } from '../src/lib/library.ts';

// Prints a report and always succeeds, because news sites often turn away automated visits.
// Open anything it lists by hand before deciding that a link is broken.
const library = loadLibrary('content');
const urls = [
  ...new Set([
    ...[...library.stories.values()].flatMap((story) => story.sources.map((source) => source.url)),
    ...[...library.documents.values()].flatMap((doc) => [doc.archiveUrl, doc.secondSourceUrl ?? []].flat()),
    ...[...library.people.values()].flatMap((person) => [person.poll?.url ?? [], person.portrait?.sourceUrl ?? []].flat()),
    ...[...library.stories.values()].flatMap((story) => story.picture?.sourceUrl ?? []),
    ...library.misattributed.map((entry) => entry.sourceUrl),
  ]),
];

const visit = async (url: string): Promise<string> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    await response.body?.cancel();
    return response.ok ? 'ok' : String(response.status);
  } catch (error) {
    return (error as Error).name === 'TimeoutError' ? 'timed out' : 'no answer';
  }
};

const results = new Map<string, string>();
const queue = [...urls];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let url = queue.shift(); url; url = queue.shift()) results.set(url, await visit(url));
  }),
);
const open = urls.filter((url) => results.get(url) !== 'ok');
for (const url of open) console.log(`${results.get(url)}  ${url}`);
console.log(`\n${urls.length} outside links tried, ${open.length} to open by hand.`);
