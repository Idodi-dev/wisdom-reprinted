import { z } from 'astro/zod';
import { TOPICS } from './topics.ts';

const text = z.string().trim().min(1);

export const personSchema = z.strictObject({
  name: text,
  born: z.number().int(),
  died: z.number().int(),
  /** One of the six essential founders. Everyone else needs a poll. */
  core: z.boolean().default(false),
  bio: text,
  /** Percentages of all adults, not only of those who know the person. */
  poll: z
    .strictObject({ source: text, url: z.url(), date: text, known: z.number(), positive: z.number() })
    .optional(),
  /** The picture itself is public/portraits/<id>.jpg. Only add one that is free for anyone to use. */
  portrait: z.strictObject({ credit: text, rights: text, sourceName: text, sourceUrl: z.url() }).optional(),
});

export const documentSchema = z.strictObject({
  title: text,
  author: text,
  date: text,
  year: z.number().int(),
  rights: z.enum(['public-domain', 'copyrighted']),
  archiveName: text,
  archiveUrl: z.url(),
  secondSourceUrl: z.url().optional(),
  disputed: text.optional(),
  /** How the saved text was prepared, or what kind of record it is. */
  note: text.optional(),
});

export const quoteSchema = z.strictObject({
  person: text,
  document: text,
  key: text,
  passage: text.optional(),
  then: text,
  proof: z.enum(['own', 'quoting']),
  originalAuthor: text.optional(),
  check: z.strictObject({ url: z.url(), by: text, on: text }).optional(),
});

export const storySchema = z.strictObject({
  topic: z.enum(TOPICS),
  question: text,
  /** The news in one sentence, for the front page. The date stands beside it, so it isn't repeated here. */
  card: text,
  /** What readers choose between, in words as even as we can make them. The first goes with the first group of quotes
   *  below and the second with the second, so swapping them would swap everyone's votes. */
  vote: z.tuple([text, text]),
  eventDate: text,
  checkedOn: text,
  status: z.enum(['developing', 'settled']),
  summary: text,
  /** The picture itself is public/pictures/<id>.jpg, with a half-size <id>-small.jpg. Only use one that nobody owns.
   *  Without one, the story gets the drawing of a newspaper. */
  picture: z.strictObject({ alt: text, caption: text, credit: text, sourceName: text.optional(), sourceUrl: z.url().optional() }).optional(),
  /** Plain-language background, for readers who are new to the subject. */
  background: z.array(z.strictObject({ heading: text, text })).min(1),
  sources: z.array(z.strictObject({ name: text, url: z.url(), kind: z.enum(['official', 'news']) })).min(1),
  /** The first quote of each group is also the one shown on the front page and after a vote. */
  groups: z
    .array(z.strictObject({ heading: text, replies: z.array(z.strictObject({ quote: text, link: text })).min(1) }))
    .min(1),
  oneSidedNote: text.optional(),
  updates: z.array(z.strictObject({ on: text, text })).default([]),
});

/** Famous lines that fail the proof rule. The finding must come from a named source. */
export const misattributedSchema = z.array(
  z.strictObject({ quote: text, creditedTo: text, finding: text, sourceName: text, sourceUrl: z.url() }),
);

type WithId<T> = T & { id: string };
export type Person = WithId<z.infer<typeof personSchema>>;
export type Doc = WithId<z.infer<typeof documentSchema>> & { text?: string };
export type Quote = WithId<z.infer<typeof quoteSchema>>;
export type Story = WithId<z.infer<typeof storySchema>>;

export interface Library {
  people: Map<string, Person>;
  documents: Map<string, Doc>;
  quotes: Map<string, Quote>;
  stories: Map<string, Story>;
  misattributed: z.infer<typeof misattributedSchema>;
}
