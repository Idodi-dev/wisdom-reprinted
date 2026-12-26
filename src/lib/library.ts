import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'astro/zod';
import { parse } from 'yaml';
import { documentSchema, misattributedSchema, personSchema, quoteSchema, storySchema } from './schema.ts';
import type { Library } from './schema.ts';

function readFile<S extends z.ZodType>(path: string, schema: S): z.infer<S> {
  let result;
  try {
    result = schema.safeParse(parse(readFileSync(path, 'utf8')));
  } catch (error) {
    throw new Error(`${path}: ${(error as Error).message}`);
  }
  if (!result.success) throw new Error(`${path}:\n${z.prettifyError(result.error)}`);
  return result.data;
}

function readFolder<S extends z.ZodType<object>>(dir: string, schema: S) {
  const entries = new Map<string, z.infer<S> & { id: string }>();
  if (!existsSync(dir)) return entries;
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.yaml')).sort()) {
    const id = basename(file, '.yaml');
    entries.set(id, { ...readFile(join(dir, file), schema), id });
  }
  return entries;
}

/** Read every story, quote, person and document. File names are the ids. */
export function loadLibrary(dir: string): Library {
  const documents: Library['documents'] = readFolder(join(dir, 'documents'), documentSchema);
  for (const doc of documents.values()) {
    const path = join(dir, 'documents', 'text', `${doc.id}.txt`);
    if (existsSync(path)) doc.text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trim();
  }
  const misattributed = join(dir, 'misattributed.yaml');
  return {
    documents,
    people: readFolder(join(dir, 'people'), personSchema),
    quotes: readFolder(join(dir, 'quotes'), quoteSchema),
    stories: readFolder(join(dir, 'stories'), storySchema),
    misattributed: existsSync(misattributed) ? readFile(misattributed, misattributedSchema) : [],
  };
}
