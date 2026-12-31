import { findPassage, wordCount } from './match.ts';
import type { Library, Person, Quote, Story } from './schema.ts';
import { firstSentences } from './site.ts';

export interface Problem {
  level: 'error' | 'warning';
  rule: string;
  file: string;
  message: string;
}

const ESSENTIAL = new Set([
  'benjamin-franklin', 'george-washington', 'thomas-jefferson',
  'alexander-hamilton', 'james-madison', 'john-adams',
]);
const MAX_PASSAGE = 330;
const MAX_COPYRIGHTED = 60;
const MAX_NOTE = 60;
const MAX_HEADING = 5;
const MAX_CARD = 25;
const MAX_FIRST_QUOTE = 40;
const DAY = 24 * 60 * 60 * 1000;
const MONTH_AND_DAY = /\b(January|February|March|April|May|June|July|August|September|October|November|December) \d/;

/** Check the editorial rules. Any error stops the site from being published. */
export function validate(lib: Library, today: Date): Problem[] {
  const problems: Problem[] = [];
  const reporter =
    (file: string) =>
    (rule: string, message: string, level: Problem['level'] = 'error') =>
      void problems.push({ level, rule, file, message });

  for (const person of lib.people.values()) checkPerson(person, today, reporter(`people/${person.id}`));

  for (const doc of lib.documents.values()) {
    const report = reporter(`documents/${doc.id}`);
    if (!lib.people.has(doc.author)) report('missing-ref', `No person called "${doc.author}".`);
    if (doc.rights === 'public-domain' && !doc.text) report('no-text', 'Public-domain documents need their full text saved.');
    if (doc.rights === 'copyrighted' && doc.text) report('copyright', 'The text of a copyrighted document must not be saved.');
  }

  for (const quote of lib.quotes.values()) checkQuote(quote, lib, reporter(`quotes/${quote.id}`));
  for (const story of lib.stories.values()) checkStory(story, lib, today, reporter(`stories/${story.id}`));
  return problems;
}

type Report = (rule: string, message: string, level?: Problem['level']) => void;

function checkPerson(person: Person, today: Date, report: Report) {
  if (person.core) {
    if (!ESSENTIAL.has(person.id)) report('voice', 'Only the six essential founders can be marked core.');
    return;
  }
  const { poll } = person;
  if (!poll) report('voice', 'Needs a published national poll.');
  else if (poll.known < 60) report('voice', `Known by ${poll.known}%; needs at least 60%.`);
  else if (poll.positive * 100 < poll.known * 60) {
    report('voice', `Viewed positively by ${Math.round((poll.positive / poll.known) * 100)}% of those who know them; needs at least 60%.`);
  }
  if (today.getUTCFullYear() - person.died < 50) report('voice', 'Must have died at least 50 years ago.');
}

function checkQuote(quote: Quote, lib: Library, report: Report) {
  if (!lib.people.has(quote.person)) report('missing-ref', `No person called "${quote.person}".`);
  if (quote.proof === 'quoting' && !quote.originalAuthor) report('proof', 'Name the original author.');
  if (wordCount(quote.then) > MAX_NOTE) report('note-length', `"then" is over ${MAX_NOTE} words.`);

  const doc = lib.documents.get(quote.document);
  if (!doc) return report('missing-ref', `No document called "${quote.document}".`);
  if (quote.person !== doc.author && lib.people.has(quote.person) && lib.people.has(doc.author)) {
    report('speaker', `"${doc.title}" is by "${doc.author}", not "${quote.person}".`);
  }

  if (doc.rights === 'copyrighted') {
    if (quote.passage) report('copyright', 'Copyrighted works get a short excerpt only, with no passage.');
    if (wordCount(quote.key) > MAX_COPYRIGHTED) report('copyright', `Excerpt is over ${MAX_COPYRIGHTED} words.`);
    if (!quote.check) report('copyright', 'Record who compared this with an authorized copy, and when.');
    return;
  }
  if (quote.passage && wordCount(quote.passage) > MAX_PASSAGE) report('passage-length', `Passage is over ${MAX_PASSAGE} words.`);
  if (!doc.text) return;
  if (quote.passage && !findPassage(doc.text, quote.passage)) report('no-match', 'The passage is not in the document word for word.');
  else if (!findPassage(quote.passage ?? doc.text, quote.key)) {
    report('no-match', `The key sentence is not in the ${quote.passage ? 'passage' : 'document'} word for word.`);
  }
}

function checkStory(story: Story, lib: Library, today: Date, report: Report) {
  const replies = story.groups.flatMap((group) => group.replies);
  const seen = new Set<string>();
  for (const reply of replies) {
    if (!lib.quotes.has(reply.quote)) report('missing-ref', `No quote called "${reply.quote}".`);
    if (seen.has(reply.quote)) report('duplicate', `"${reply.quote}" appears twice.`);
    seen.add(reply.quote);
    if (wordCount(reply.link) > MAX_NOTE) report('note-length', `The link note for "${reply.quote}" is over ${MAX_NOTE} words.`);
  }

  if (replies.length < 2) report('few-replies', 'Needs at least 2 replies.');
  else if (replies.length < 4 || replies.length > 8) report('reply-count', `Has ${replies.length} replies; aim for 4 to 8.`, 'warning');
  if (story.groups.length < 2 && !story.oneSidedNote) report('balance', 'Needs two groups, or a note saying no opposing voice was found.');
  const speakers = replies.map((reply) => lib.people.get(lib.quotes.get(reply.quote)?.person ?? ''));
  if (!speakers.some((person) => person?.core)) report('no-founder', 'No essential founder replies.', 'warning');

  const newsSites = new Set(
    story.sources.filter((s) => s.kind === 'news').map((s) => new URL(s.url).hostname.replace(/^www\./, '')),
  );
  if (!story.sources.some((s) => s.kind === 'official') && newsSites.size < 2) {
    report('news-source', 'Needs an official source, or news from two different websites.');
  }

  if (!story.question.endsWith('?')) report('question', 'The headline must be a question.');
  if (wordCount(story.card) > MAX_CARD) report('card', `The front page sentence is over ${MAX_CARD} words.`);
  else if (!/[.?!]$/.test(story.card) || firstSentences(story.card, 1) !== story.card) report('card', 'The front page needs one full sentence.');
  else if (MONTH_AND_DAY.test(story.card)) report('card', 'Leave the date out of the front page sentence. It already stands beside it.');
  for (const { heading, replies: [first] } of story.groups) {
    if (wordCount(lib.quotes.get(first!.quote)?.key ?? '') > MAX_FIRST_QUOTE) {
      report('first-quote', `The first quote under "${heading}" is over ${MAX_FIRST_QUOTE} words. It's shown whole on the front page, so put a shorter one first.`);
    }
  }
  const length = wordCount(story.summary);
  if (length < 60 || length > 120) report('summary-length', `The summary is ${length} words; it must be 60 to 120.`);
  const background = story.background.reduce((total, part) => total + wordCount(part.text), 0);
  if (background < 150 || background > 450) report('background-length', `The background is ${background} words; it must be 150 to 450.`);
  for (const { heading } of [...story.background, ...story.groups]) {
    if (wordCount(heading) > MAX_HEADING) report('heading-length', `"${heading}" is over ${MAX_HEADING} words.`);
  }
  const [first, second] = story.vote.map((choice) => choice.toLowerCase());
  for (const choice of story.vote) {
    if (wordCount(choice) > MAX_HEADING) report('vote', `"${choice}" is over ${MAX_HEADING} words.`);
    if (story.groups.some(({ heading }) => heading.toLowerCase() === choice.toLowerCase())) report('vote', `"${choice}" is also the name over a group of quotes.`);
  }
  if (first === second) report('vote', 'Both choices are the same.');
  if (Math.abs(wordCount(first!) - wordCount(second!)) > 2) report('vote', 'One choice says much more than the other.');
  checkDates(story, today, report);
}

function checkDates(story: Story, today: Date, report: Report) {
  const dates = [story.eventDate, story.checkedOn, ...story.updates.map((update) => update.on)];
  const bad = dates.find((date) => !isRealDate(date));
  if (bad) return report('dates', `"${bad}" is not a real date written as YYYY-MM-DD.`);
  if (story.checkedOn < story.eventDate) return report('dates', 'Checked before the event happened.');
  // One day of slack, because "today" depends on the time zone.
  const latest = new Date(today.getTime() + DAY).toISOString().slice(0, 10);
  if (dates.some((date) => date > latest)) report('dates', 'A date is in the future.');
}

function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
